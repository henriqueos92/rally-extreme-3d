import RAPIER from '@dimforge/rapier3d-compat';
import { type Client, Room, ServerError } from '@colyseus/core';
import { performance } from 'node:perf_hooks';
import { DEFAULT_SNAPSHOT_RATE, MAX_PLAYERS, PROTOCOL_VERSION, REOPEN_SECONDS, TICK_RATE } from '../../shared/config';
import { CAR_BYTES, CODE_CHARS, decodeInputs, encodeCar, encodeSnapshot, MSG, sanitizeName } from '../../shared/protocol';
import { type Car, RaceSim } from '../../shared/race';
import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';
import { STATE_FLOATS } from '../../shared/vehicle';
import { InputBuffer } from './inputBuffer';
import { PlayerState, RaceState } from './state';
import { RateLimiter, validColor, validLaps, validTrack, validVehicle, validWeather } from './validation';

const env = (k: string, d: number, a: number, b: number) => { const v = Number(process.env[k]); return Number.isFinite(v) && v > 0 ? Math.min(b, Math.max(a, v)) : d; };
export const SNAPSHOT_RATE = env('SNAPSHOT_RATE', DEFAULT_SNAPSHOT_RATE, 10, 30);
const RECONNECT_SECONDS = env('RECONNECT_SECONDS', 25, 5, 120);
const NEAR = 160, FAR_EVERY = 4;

/** Pistas são imutáveis: uma única instância por processo serve a todas as salas. */
const trackCache = new Map<string, Track>();
export const getTrack = (id: string) => { let t = trackCache.get(id); if (!t) trackCache.set(id, (t = new Track(getTrackDef(id)))); return t; };

/** `car` é nulo para quem entrou com a prova em andamento e só assiste. */
interface Session { client: Client; id: number; car: Car | null; buf: InputBuffer; limit: RateLimiter; ctl: RateLimiter; bad: number }

export const roomMetrics = new Map<string, () => Record<string, unknown>>();

export class RaceRoom extends Room<{ state: RaceState }> {
  maxClients = MAX_PLAYERS;
  patchRate = 100;
  state = new RaceState();
  private sim!: RaceSim; private sessions = new Map<string, Session>(); /** Quem saiu no meio da prova. */ private absent = new Map<string, Car>(); private acc = 0; private lastT = 0; private sinceSnap = 0; private snapN = 0;
  private self = new Float32Array(STATE_FLOATS);
  private stats = { ticks: 0, busy: 0, max: 0, bytes: 0, snaps: 0, overruns: 0, since: performance.now() };

  onCreate(o: any) {
    let code = ''; do { code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); } while (roomMetrics.has(code));
    this.roomId = code;
    this.state.isPrivate = o?.private === true; if (this.state.isPrivate) void this.setPrivate(true);
    if (validTrack(o?.track)) this.state.track = o.track;
    if (validWeather(o?.weather)) this.state.weather = o.weather;
    this.state.laps = validLaps(o?.laps) ? o.laps : getTrackDef(this.state.track).defaultLaps;
    this.buildSim(); this.publish(sanitizeName(o?.name));
    this.onMessageBytes(MSG.INPUT, (c, b: Uint8Array) => this.onInput(c, b));
    this.onMessageBytes(MSG.PING, (c, b: Uint8Array) => { const s = this.sessions.get(c.sessionId); if (s && b?.length === 6 && s.ctl.take()) this.onPing(s, b); });
    this.onMessage('ready', (c, v) => this.ctl(c, (p) => { p.ready = v === true; }));
    this.onMessage('color', (c, v) => this.ctl(c, (p, s) => { if (validColor(v)) { p.color = v; if (s.car) s.car.color = v; } }));
    this.onMessage('vehicle', (c, v) => this.ctl(c, (p, s) => { if (validVehicle(v) && this.sim.phase === 'grid') { p.vehicle = v; if (s.car) this.sim.setVehicle(s.car, v); } }));
    this.onMessage('settings', (c, v) => this.host(c, () => {
      if (this.sim.phase !== 'grid' || !v || typeof v !== 'object') return;
      if (validLaps(v.laps)) { this.state.laps = v.laps; this.sim.laps = v.laps; }
      if (validWeather(v.weather)) this.state.weather = v.weather;
      if (validTrack(v.track) && v.track !== this.state.track) { this.state.track = v.track; this.state.laps = getTrackDef(v.track).defaultLaps; this.rebuild(); }
      this.publish();
    }));
    this.onMessage('start', (c) => this.host(c, () => { if (this.sim.phase === 'grid') this.launch(); }));
    // o anfitrião encerra a prova para todos ou recomeça do grid, a qualquer momento
    this.onMessage('lobby', (c) => this.host(c, () => { if (this.sim.phase === 'racing' || this.sim.phase === 'countdown') this.broadcast('info', { k: 'end', name: '' }); if (this.sim.phase !== 'grid') this.backToLobby(); }));
    this.onMessage('restart', (c) => this.host(c, () => { if (this.sim.phase !== 'grid') { this.backToLobby(); this.launch(); this.broadcast('info', { k: 'again', name: '' }); } }));
    this.onMessage('*', () => { /* tipos desconhecidos são ignorados */ });
    this.lastT = performance.now();
    this.setSimulationInterval(() => this.loop(), 1000 / TICK_RATE);
    roomMetrics.set(this.roomId, () => this.metrics());
  }

  private buildSim() { this.sim = new RaceSim(RAPIER, getTrack(this.state.track), this.state.laps); }
  private rebuild() {
    const old = this.sim; this.buildSim();
    for (const s of this.sessions.values()) { if (!s.car) continue; const c = this.sim.addCar(s.car.id, s.car.name, s.car.vehicle.spec.id, s.car.color); c.points = s.car.points; s.car = c; }
    old.dispose();
  }
  private launch() { this.state.race++; this.sim.startCountdown(); this.publish(); }
  private publish(hostName?: string) {
    const m: any = this.metadata ?? {};
    void this.setMetadata({ host: hostName ?? m.host ?? '', track: this.state.track, weather: this.state.weather, laps: this.state.laps, phase: this.sim.phase });
  }
  private ctl(c: Client, f: (p: PlayerState, s: Session) => void) { const s = this.sessions.get(c.sessionId), p = this.state.players.get(c.sessionId); if (s && p && s.ctl.take()) f(p, s); }
  private host(c: Client, f: () => void) { this.ctl(c, () => { if (this.state.host === c.sessionId) f(); }); }

  onJoin(client: Client, o: any) {
    if (o?.v !== PROTOCOL_VERSION) throw new ServerError(4001, 'Versão do jogo incompatível. Recarregue a página.');
    const used = new Set([...[...this.sessions.values()].map((s) => s.id), ...this.sim.cars.keys()]); let id = 0; while (used.has(id)) id++;
    let name = sanitizeName(o?.name);
    // quem saiu e voltou reassume a própria linha na classificação
    let points = 0; this.state.players.forEach((q, k) => { if (q.gone && q.name === name) { points = q.points; this.state.players.delete(k); } }); const names = new Set([...this.state.players.values()].map((p) => p.name));
    if (names.has(name)) { const b = name.slice(0, 13); let k = 2; while (names.has(`${b} ${k}`)) k++; name = `${b} ${k}`; }
    const p = new PlayerState(); p.id = id; p.name = name; p.vehicle = validVehicle(o?.vehicle) ? o.vehicle : 'uno-mille'; p.color = validColor(o?.color) ? o.color : id % 8;
    p.points = points;
    // com a prova em andamento não dá para alcançar ninguém: assiste e larga na próxima
    p.spectator = this.sim.phase !== 'grid'; const car = p.spectator ? null : this.sim.addCar(id, name, p.vehicle, p.color);
    this.sessions.set(client.sessionId, { client, id, car, buf: new InputBuffer(), limit: new RateLimiter(90, 60), ctl: new RateLimiter(8, 20), bad: 0 });
    this.state.players.set(client.sessionId, p);
    if (!this.state.host) { this.state.host = client.sessionId; this.publish(name); }
    client.send('welcome', { id, tick: this.sim.tick, snapshotRate: SNAPSHOT_RATE, tickRate: TICK_RATE });
    this.broadcast('info', { k: 'join', name }, { except: client });
  }

  /** Queda sem intenção: o carro fica no mundo, freado, à espera do retorno. */
  onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId), s = this.sessions.get(client.sessionId); if (!p || !s) return;
    p.connected = false; s.buf.reset(); this.pickHost(); this.broadcast('info', { k: 'drop', name: p.name });
    void this.allowReconnection(client, RECONNECT_SECONDS);
  }
  onReconnect(client: Client) {
    const p = this.state.players.get(client.sessionId), s = this.sessions.get(client.sessionId); if (!p || !s) return;
    p.connected = true; s.client = client; s.buf.reset(); this.pickHost();
    client.send('welcome', { id: s.id, tick: this.sim.tick, snapshotRate: SNAPSHOT_RATE, tickRate: TICK_RATE, resumed: true });
    this.broadcast('info', { k: 'back', name: p.name }, { except: client });
  }
  onLeave(client: Client) {
    const p = this.state.players.get(client.sessionId), s = this.sessions.get(client.sessionId);
    this.sessions.delete(client.sessionId);
    if (s?.car && p && this.sim.phase !== 'grid') { this.sim.abandon(s.car.id); this.absent.set(client.sessionId, s.car); p.gone = true; p.connected = false; p.ready = false; }
    else { if (s?.car) this.sim.removeCar(s.car.id); this.state.players.delete(client.sessionId); }
    this.pickHost(); this.syncState();
    if (p) this.broadcast('info', { k: 'leave', name: p.name });
  }
  onDispose() { roomMetrics.delete(this.roomId); this.sim.dispose(); }

  private pickHost() {
    const h = this.state.players.get(this.state.host); if (h?.connected) return;
    let next = ''; this.state.players.forEach((p, k) => { if (!next && p.connected) next = k; });
    if (next && next !== this.state.host) { this.state.host = next; this.publish(this.state.players.get(next)!.name); }
  }
  private backToLobby() {
    this.sim.resetToGrid(); for (const k of this.absent.keys()) this.state.players.delete(k); this.absent.clear();
    for (const [k, s] of this.sessions) { const p = this.state.players.get(k); if (!s.car && p) { s.car = this.sim.addCar(s.id, p.name, p.vehicle, p.color); s.car.points = p.points; p.spectator = false; s.buf.reset(); } }
    this.sim.rankCars(); this.state.players.forEach((p) => { p.ready = false; p.finish = -1; p.best = 0; p.lap = 0; p.cp = 0; }); this.sim.events.length = 0; this.syncState(); this.publish();
  }

  private onInput(c: Client, b: Uint8Array) {
    const s = this.sessions.get(c.sessionId); if (!s) return;
    if (!s.limit.take()) return;
    const m = decodeInputs(b);
    if (!m) { if (++s.bad > 20) c.leave(4002, 'Pacotes inválidos'); return; }
    s.buf.push(m.seq, m.list);
  }
  private onPing(s: Session, b: Uint8Array) {
    const p = this.state.players.get(s.client.sessionId); if (p) p.ping = Math.min(999, b[4] | (b[5] << 8));
    const r = new Uint8Array(8); r.set(b.subarray(0, 4)); new DataView(r.buffer).setUint32(4, this.sim.tick, true); s.client.sendBytes(MSG.PONG, r);
  }

  private loop() {
    const now = performance.now(); this.acc += now - this.lastT; this.lastT = now;
    const step = 1000 / TICK_RATE; let n = 0;
    while (this.acc >= step && n < 6) { this.acc -= step; n++; this.tick(); }
    if (this.acc > step * 6) { this.stats.overruns++; this.acc = 0; }
    if (n) { const dt = performance.now() - now; this.stats.busy += dt; this.stats.max = Math.max(this.stats.max, dt); }
  }
  private tick() {
    for (const s of this.sessions.values()) { const i = s.buf.next(); if (s.car) s.car.input = i; }
    this.sim.step(); this.stats.ticks++;
    // ninguém reabriu a sala: evita que ela fique presa no resultado
    if (this.sim.phase === 'finished' && this.sim.tick - this.sim.phaseTick > REOPEN_SECONDS * TICK_RATE) this.backToLobby();
    if (this.sim.events.length) {
      for (const e of this.sim.events) {
        if (e.type === 'phase') { this.syncState(); if (e.phase !== 'grid') this.publish(); }
        else if (e.type === 'finish' || e.type === 'lap') this.broadcast('race', e);
      }
      this.sim.events.length = 0;
    }
    if (this.sim.tick % 12 === 0) this.syncState();
    this.sinceSnap += SNAPSHOT_RATE / TICK_RATE;
    if (this.sinceSnap >= 1 - 1e-9) { this.sinceSnap -= 1; this.sendSnapshots(); }
  }
  private syncState() {
    const st = this.state; st.phase = this.sim.phase; st.phaseTick = this.sim.phaseTick; st.tick = this.sim.tick;
    st.left = Math.ceil(this.sim.phase === 'finished' ? Math.max(0, REOPEN_SECONDS - (this.sim.tick - this.sim.phaseTick) / TICK_RATE) : this.sim.graceLeft());
    for (const [k, c] of this.absent) { const p = st.players.get(k); if (p) { p.rank = c.rank; p.finish = c.finishTick; p.best = c.bestLap; } }
    for (const [k, s] of this.sessions) {
      const p = st.players.get(k), c = s.car; if (!p || !c) continue;
      p.lap = c.lap; p.cp = c.nextCp; p.rank = c.rank; p.finish = c.finishTick; p.best = c.bestLap; p.points = c.points;
    }
  }

  /** Atualização seletiva: carros próximos em toda transmissão, distantes a cada quatro. */
  private sendSnapshots() {
    this.snapN++;
    const blocks = new Map<number, Uint8Array>();
    for (const s of this.sessions.values()) { if (!s.car) continue; const b = new Uint8Array(CAR_BYTES); encodeCar(s.car.id, s.car.vehicle, new DataView(b.buffer), 0); blocks.set(s.car.id, b); }
    for (const [k, s] of this.sessions) {
      if (!this.state.players.get(k)?.connected) continue;
      if (!s.car) { const b = encodeSnapshot(this.sim.tick, 0, 0, null, [...blocks.values()]); s.client.sendBytes(MSG.SNAPSHOT, b); this.stats.bytes += b.length; this.stats.snaps++; continue; }
      const me = s.car.vehicle.p, list: Uint8Array[] = [];
      for (const o of this.sessions.values()) {
        if (o === s || !o.car) continue; const p = o.car.vehicle.p, dx = p.x - me.x, dz = p.z - me.z;
        if (dx * dx + dz * dz < NEAR * NEAR || (this.snapN + o.car.id) % FAR_EVERY === 0) list.push(blocks.get(o.car.id)!);
      }
      const b = encodeSnapshot(this.sim.tick, s.buf.ack, s.buf.length - s.buf.starved, s.car.vehicle.save(this.self), list);
      s.client.sendBytes(MSG.SNAPSHOT, b); this.stats.bytes += b.length; this.stats.snaps++;
    }
  }

  metrics() {
    const s = this.stats, dt = (performance.now() - s.since) / 1000;
    const r = {
      room: this.roomId, players: this.sessions.size, phase: this.sim.phase, tickRate: +(s.ticks / dt).toFixed(1), msPerTick: +(s.busy / Math.max(1, s.ticks)).toFixed(3),
      maxLoopMs: +s.max.toFixed(1), snapshotKBps: +(s.bytes / 1024 / dt).toFixed(1), overruns: s.overruns,
      starved: [...this.sessions.values()].filter((x) => x.car && x.buf.starved > 6).length, dropped: [...this.sessions.values()].reduce((a, x) => a + x.buf.dropped, 0),
    };
    this.stats = { ticks: 0, busy: 0, max: 0, bytes: 0, snaps: 0, overruns: 0, since: performance.now() };
    return r;
  }
}
