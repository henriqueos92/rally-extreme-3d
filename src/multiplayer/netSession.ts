import type { Stage } from '../../shared/lifecycle';
import type { Room } from '@colyseus/sdk';
import { COUNTDOWN_SECONDS, DT, TICK_RATE } from '../../shared/config';
import { decodeSnapshot, encodeInputs, MSG, quantizeInput } from '../../shared/protocol';
import type { Phase, RaceEvent } from '../../shared/race';
import type { Track } from '../../shared/track';
import { getVehicleSpec, neutralInput, type CarInput, type Rapier } from '../../shared/vehicle';
import { CarView, copyVehicle, deriveWheels, PoseLerp, type Absent, type RaceSession } from '../gameplay/session';
import { RemoteTrack, type Pose } from './interpolation';
import { LinkSim, type LinkConditions } from './linkSim';
import { Predictor } from './reconciliation';

export type NetInfo = { k: 'join' | 'leave' | 'drop' | 'back' | 'end' | 'again' | 'host'; name: string };

/** Sessão online: prediz o próprio carro, interpola os demais e segue a autoridade do servidor. */
export class NetSession implements RaceSession {
  readonly online = true; spectator = false; focus = -1; absent: Absent[] = []; left = 0; stage: Stage | '' = 'WAITING'; cars = new Map<number, CarView>(); localId = -1; events: RaceEvent[] = [];
  phase: Phase = 'grid'; laps = 2; weather = 'limpo'; rtt = 0; connected = true; lastSnapshot = performance.now();
  pred!: Predictor; remotes = new Map<number, RemoteTrack>(); bytesIn = 0; bytesOut = 0; buffered = 0;
  onInfo?: (i: NetInfo) => void; onStatus?: (s: 'online' | 'reconectando' | 'desconectado', code?: number) => void; onLobby?: () => void; onTrack?: (t: Track) => void;
  private R: Rapier; private acc = 0; private lerp!: PoseLerp; private pending: CarInput[] = []; private pendSeq = 0;
  private offset = 0; private haveOffset = false; private srvTick = 0; private phaseTick = 0; private inL: LinkSim; private outL: LinkSim; private pingT = 0; private pings = new Map<number, number>(); private pingId = 0;
  private scale = 1; private neigh = new Map<number, Pose>(); private closed = false; private done = false;

  /** Credencial para retomar a vaga depois de recarregar a página. */
  get token() { return this.room.reconnectionToken; }
  constructor(R: Rapier, public track: Track, public room: Room<any, any>, link: LinkConditions | null = null, private resolve?: (id: string) => Track | Promise<Track>) {
    this.R = R; const rc = room.reconnection; if (rc) { rc.minUptime = 800; rc.maxRetries = 18; } this.inL = new LinkSim(link); this.outL = new LinkSim(link);
    room.onMessage('welcome', (m: { id: number; tick: number; resumed?: boolean }) => this.welcome(m));
    room.onMessage('info', (m: NetInfo) => this.onInfo?.(m));
    room.onMessage('race', (e: RaceEvent) => this.events.push(e));
    room.onMessage(MSG.SNAPSHOT as any, (b: Uint8Array) => { this.bytesIn += b.length; this.inL.pass(() => this.snapshot(b)); });
    room.onMessage(MSG.PONG as any, (b: Uint8Array) => { this.bytesIn += b.length; this.inL.pass(() => { const id = new DataView(b.buffer, b.byteOffset).getUint32(0, true), t = this.pings.get(id); if (t !== undefined) { this.pings.delete(id); const r = performance.now() - t; this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r; } }); });
    room.onStateChange((s: any) => this.onState(s));
    room.onDrop(() => { this.connected = false; this.onStatus?.('reconectando'); });
    room.onReconnect(() => { this.connected = true; this.onStatus?.('online'); });
    room.onLeave((code: number) => { this.connected = false; if (!this.closed) this.onStatus?.('desconectado', code); });
  }
  private welcome(m: { id: number }) {
    if (this.closed) return;
    this.localId = m.id;
    if (this.pred) { this.pred.resync(); this.pred.seq = 0; this.latest = null; this.pending.length = 0; } // retomada: o servidor zerou a fila
    this.haveOffset = false;
  }
  private onState(s: any) {
    if (this.closed) return;
    this.laps = s.laps; this.weather = s.weather; this.left = s.left ?? 0; this.stage = s.stage;
    this.wanted = s.track || this.track.def.id;
    if (this.resolve && this.wanted !== this.track.def.id && this.fetching !== this.wanted) {
      const id = this.wanted, t = this.resolve(id); if (t instanceof Promise) { this.fetching = id; void t.then((x) => { if (this.fetching === id) this.fetching = ''; if (this.closed || this.wanted !== id || this.track.def.id === id) return; this.setTrack(x); this.ensurePredictor(); this.onLobby?.(); }); } else this.setTrack(t);
    }
    if (s.phase !== this.phase) { this.phase = s.phase; this.events.push({ type: 'phase', phase: s.phase }); }
    this.phaseTick = s.phaseTick; const seen = new Set<number>(); this.absent = []; this.spectator = !!s.players?.get(this.room.sessionId)?.spectator;
    s.players?.forEach((p: any) => {
      if (p.gone) { this.absent.push({ name: p.name, color: p.color, finish: p.finish, best: p.best, points: p.points }); return; }
      if (p.spectator) return;
      seen.add(p.id); let c = this.cars.get(p.id);
      if (!c || c.spec.id !== p.vehicle) { const n = new CarView(p.id, p.name, p.color, getVehicleSpec(p.vehicle)); if (c) Object.assign(n, { ...c, spec: n.spec }); else { const q = this.track.gridSlot(p.id); n.x = q.x; n.y = q.y; n.z = q.z; } this.cars.set(p.id, n); c = n; }
      c.name = p.name; c.color = p.color; c.connected = p.connected; c.parked = p.parked; if (c.parked) this.remotes.delete(p.id); c.lap = p.lap; c.cp = p.cp; c.rank = p.rank; c.finish = p.finish; c.best = p.best; c.points = p.points;
      if (p.id === this.localId) { this.done = p.finish >= 0 || s.phase === 'finished'; this.lapStart = p.lapStart; }
    });
    for (const id of this.cars.keys()) if (!seen.has(id)) { this.cars.delete(id); this.remotes.delete(id); }
    this.ensurePredictor(); this.onLobby?.();
  }
  /** O anfitrião trocou de pista: recria a predição sobre o novo terreno. */
  private setTrack(t: Track) {
    this.track = t; const q = this.pred?.seq ?? 0; this.pred?.dispose(); this.latest = null; (this.pred as any) = undefined; this.remotes.clear(); this.shown.clear(); this.neigh.clear();
    for (const c of this.cars.values()) { const g = t.gridSlot(c.id); c.x = g.x; c.y = g.y; c.z = g.z; } this.keepSeq = q; this.onTrack?.(t);
  }
  private keepSeq = 0; private wanted = ''; private fetching = '';
  /** A pista da sala ainda está sendo gerada neste navegador. */
  get waitingTrack() { return !!this.wanted && this.wanted !== this.track.def.id; }
  private ensurePredictor() {
    const me = this.cars.get(this.localId); if (!me) { if (this.pred && this.spectator) { this.keepSeq = 0; this.pred.dispose(); (this.pred as any) = undefined; } return; }
    if (this.pred && this.pred.car.spec.id === me.spec.id) return;
    const seq = this.pred?.seq ?? this.keepSeq; this.pred?.dispose(); this.pred = new Predictor(this.R, this.track, me.spec.id); this.pred.seq = seq;
    const g = this.track.gridSlot(me.id); this.pred.car.place(g.x, g.y + 0.05, g.z, g.yaw); this.lerp = new PoseLerp(this.pred.car);
  }
  private snapshot(b: Uint8Array) {
    if (this.closed) return;
    const s = decodeSnapshot(b); if (s.tick <= this.srvTick) return;
    this.srvTick = s.tick; this.lastSnapshot = performance.now(); this.buffered = s.buffered;
    if (s.self) this.latest = { ack: s.ack, self: s.self }; // aplicado uma vez por quadro em update()
    if (this.pred && s.ack > 0) {
      // tick em que o servidor aplicará cada seq: tick = seq + offset
      const o = s.tick - s.ack; if (!this.haveOffset) { this.offset = o; this.haveOffset = true; } else this.offset += (o - this.offset) * 0.2;
    }
    // ajusta o ritmo local para manter ~2 a 3 entradas na fila do servidor
    const e = s.buffered - 2.5; this.scale = e < -3 ? 1.12 : e > 4 ? 0.94 : 1 - Math.max(-0.03, Math.min(0.03, e * 0.012));
    for (const c of s.cars) {
      let r = this.remotes.get(c.id); if (!r) this.remotes.set(c.id, (r = new RemoteTrack(this.track)));
      r.push(s.tick, c, this.shown.get(c.id) ?? s.tick - r.delayTicks());
    }
  }
  /** Início da volta atual, em ticks de prova. */
  lapStart = 0;
  private latest: { ack: number; self: Float32Array } | null = null;
  private shown = new Map<number, number>();
  /** Tick do servidor correspondente ao carro previsto localmente. */
  get presentTick() { return this.pred ? this.pred.seq + this.offset : this.srvTick; }
  get raceStart() { return this.phase === 'countdown' ? this.phaseTick + COUNTDOWN_SECONDS * TICK_RATE : this.phaseTick; }
  get countdown() { return this.phase === 'countdown' ? Math.max(0, (this.raceStart - this.presentTick) * DT) : 0; }
  get raceTime() { const me = this.cars.get(this.localId); if (me && me.finish >= 0) return me.finish * DT; return this.phase === 'racing' ? Math.max(0, (this.presentTick - this.phaseTick) * DT) : 0; }
  private frozen() { return this.phase === 'grid' || (this.phase === 'countdown' && this.presentTick + 1 < this.raceStart); }

  private ping() {
    const now = performance.now(); if (now - this.pingT <= 1000 || !this.connected) return;
    this.pingT = now; const b = new Uint8Array(6), d = new DataView(b.buffer); d.setUint32(0, ++this.pingId, true); d.setUint16(4, Math.round(this.rtt), true); this.pings.set(this.pingId, now); if (this.pings.size > 20) this.pings.clear();
      this.outL.pass(() => this.connected && this.room.sendBytes(MSG.PING, b));
  }
  update(dt: number, read: () => CarInput) {
    if (this.closed) return; // a página pode pedir mais um quadro depois de encerrar
    if (!this.pred) { if (this.spectator) { this.ping(); this.render(dt); } return; }
    if (this.latest) { this.pred.reconcile(this.latest.ack, this.latest.self); this.latest = null; }
    this.ping();
    this.acc = Math.min(this.acc + dt * this.scale, DT * 8);
    while (this.acc >= DT) {
      this.acc -= DT; let i = quantizeInput(read()); const sent = i;
      if (this.done) { const v = this.pred.car.speed; i = { throttle: 0, brake: v > 1 ? 0.5 : 0, steer: i.steer, handbrake: v <= 1, reset: false }; }
      this.pred.setNeighbors(this.neigh); if (this.connected) this.pred.predict(i, this.frozen());
      this.lerp.push(this.pred.car);
      if (!this.connected) continue;
      if (!this.pending.length) this.pendSeq = this.pred.seq; this.pending.push(sent);
      if (this.pending.length >= 2) { const b = encodeInputs(this.pendSeq, this.pending); this.pending = []; this.bytesOut += b.length; this.outL.pass(() => this.connected && this.room.sendBytes(MSG.INPUT, b)); }
    }
    this.pred.decay(dt); this.render(dt);
  }
  /** Desloca o vizinho para onde a batida prevista o jogou, até o servidor confirmar. */
  private off = new Map<number, [number, number, number]>();
  private nudge(id: number, c: CarView, dt: number) {
    const x = this.pred?.proxies.get(id), t = x?.to; let o = this.off.get(id); if (!o && !(x && x.free > 0.05)) return; if (!o) this.off.set(id, (o = [0, 0, 0]));
    let wx = 0, wz = 0, wa = 0; if (x && t && x.free > 0.02) { wx = x.p.x - t.x; wz = x.p.z - t.z; wa = 2 * (x.q.y * t.qw - x.q.w * t.qy + x.q.x * t.qz - x.q.z * t.qx) * (x.q.x * t.qx + x.q.y * t.qy + x.q.z * t.qz + x.q.w * t.qw < 0 ? -1 : 1); }
    const k = 1 - Math.exp(-dt * (x && x.free > 0.02 ? 24 : 9)); o[0] += (wx - o[0]) * k; o[1] += (wz - o[1]) * k; o[2] += (wa - o[2]) * k;
    if (Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) < 0.002 && !(x && x.free > 0.05)) { this.off.delete(id); return; }
    c.x += o[0]; c.z += o[1]; const s = Math.sin(o[2] / 2), w = Math.cos(o[2] / 2), { qx, qy, qz, qw } = c; c.qx = w * qx + s * qz; c.qy = w * qy + s * qw; c.qz = w * qz - s * qx; c.qw = w * qw - s * qy;
  }
  private render(dt: number) {
    const me = this.pred ? this.cars.get(this.localId) : undefined, eye = this.cars.get(this.focus) ?? me; if (!me && !this.spectator) return;
    if (me) { this.lerp.apply(me, this.acc / DT); me.x += this.pred.ex; me.y += this.pred.ey; me.z += this.pred.ez; copyVehicle(me, this.pred.car, dt); }
    // Remotos: longe -> passado interpolado; perto -> projetados para o presente (contato justo)
    const since = Math.min(0.3, (performance.now() - this.lastSnapshot) / 1000) * TICK_RATE, est = this.srvTick + since, present = Math.min(this.presentTick, est + 21);
    const neigh = new Map<number, Pose>();
    for (const [id, r] of this.remotes) {
      const c = this.cars.get(id), L = r.latest; if (!c || !L) continue;
      const d = me ? Math.hypot(L.x - me.x, L.z - me.z) : 1e3, near = Math.max(0, Math.min(1, (55 - d) / 30)), de = eye ? Math.hypot(L.x - eye.x, L.z - eye.z) : 0;
      const past = est - r.delayTicks(), want = past + (present - past) * near, prev = this.shown.get(id) ?? want;
      const t = prev + dt * TICK_RATE + (want - prev - dt * TICK_RATE) * Math.min(1, dt * 4); this.shown.set(id, Math.abs(want - prev) > 40 ? want : t);
      r.decay(dt); const p = r.sample(this.shown.get(id)!); if (!p) continue;
      Object.assign(c, p); this.nudge(id, c, dt); c.steer += (L.steer - c.steer) * Math.min(1, dt * 14); c.rpm += (L.rpm - c.rpm) * Math.min(1, dt * 14);
      c.gear = L.gear; c.slip = L.slip; c.braking = L.braking; c.throttle = L.throttle; c.grounded = L.grounded; c.ghost = L.ghost;
      for (let i = 0; i < 4; i++) { c.omega[i] = L.wheel; c.spin[i] = (c.spin[i] + L.wheel * dt) % (Math.PI * 2); }
      if (Math.min(d, de) < 120) deriveWheels(c, this.track);
      if (me && d < 22 && !L.ghost && this.pred.car.ghost === 0) neigh.set(id, p);
    }
    this.neigh = neigh;
    // progresso local para a barra do HUD
    const tr = this.track; for (const c of this.cars.values()) { const i = tr.nearest(c.x, c.z), r = (i - tr.startIndex + tr.n) % tr.n; c.progress = c.lap === 0 ? 0 : (c.lap - 1) * tr.n + r; }
    if (!me) return; const i = tr.nearest(me.x, me.z); me.wrongWay = me.vx * tr.tx[i] + me.vz * tr.tz[i] < -5;
  }
  /** Fecha a página sem abandonar: o servidor trata como queda e guarda a vaga. */
  detach() { this.closed = true; }
  dispose() { if (this.closed) return; this.closed = true; this.pred?.dispose(); void this.room.leave(true); }
}
void neutralInput;
