import { getVehicleSpec, type VehicleSpec } from '../../shared/vehicle';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Room } from '@colyseus/sdk';
import type { RaceEvent } from '../../shared/race';
import { newGroundSample, type Track } from '../../shared/track';
import { sanitizeName } from '../../shared/protocol';
import { AudioEngine } from '../audio/audioEngine';
import { CarView, deriveWheels, LocalSession, type RaceSession } from '../gameplay/session';
import { detectProfile, FrameGovernor, PROFILES, type Quality } from '../graphics/qualityManager';
import { NetSession } from '../multiplayer/netSession';
import { NetworkManager } from '../multiplayer/networkManager';
import { ord, toast } from '../ui/dom';
import { Hud } from '../ui/hud';
import { Screens, type Actions } from '../ui/screens';
import { Veil } from '../ui/veil';
import { getTrackDef } from '../../shared/tracks';
import { PRESENTATION, stageOf } from '../environments/presentation';
import { getTrack } from './trackLoader';
import { CAMERA_NAMES, CameraRig } from './cameraRig';
import { Input } from './input';
import { Recorder } from './replay';
import { loadBest, loadSettings, saveBest, saveSettings, type BestTime } from './settings';
import { Showroom } from './showroom';
import { World } from './world';

const RESUME = 'rally-extreme-3d:vaga';
type Mode = 'menu' | 'lobby' | 'race' | 'watch' | 'done' | 'replay';

export class Game {
  s = loadSettings(); renderer!: THREE.WebGLRenderer; world: World | null = null; session: RaceSession | null = null; rig!: CameraRig; mode: Mode = 'menu'; ui: Screens; hud: Hud; input: Input; audio: AudioEngine; gov = new FrameGovernor(true); rec = new Recorder(30);
  private det = { name: 'medio' as 'baixo' | 'medio' | 'alto', gpu: '' }; private paused = false; private loading = 0; private loadingNow: Promise<void> | null = null; private last = 0; private want = { track: '', weather: '' }; private built = ''; private rebuild = false; private netm: { url: string; m: NetworkManager } | null = null;
  private lapStart = 0; private splits: number[] = []; private best: BestTime | null = null; private record = false; private doneT = 0; private resT = 0; private beeped = 9; private rp: { t: number; cars: Map<number, CarView>; from: Mode; mode: Game['rig']['mode'] } | null = null; private crowd = 0; private frame = 0; private status = ''; private cost = 0; private stopped = false; private seen = -1; private raceNo = 0; private cut = false;
  constructor() {
    this.input = new Input(this.s); this.audio = new AudioEngine(this.s); this.hud = new Hud(document.getElementById('hud')!, { exitReplay: () => this.endReplay(), camera: () => this.nextCamera(), prev: () => this.cycle(-1), next: () => this.cycle(1), board: () => { this.setWatching(false); this.mode = 'done'; this.hud.setMode('off'); this.showResults(); }, end: () => { this.input.watching = false; this.ui.confirmEnd(); }, menu: () => this.escape() }); this.input.bindTouch(this.hud.touch); this.hud.setMode('off');
    this.hud.replayBar.addEventListener('input', () => { if (this.rp) this.rp.t = (Number(this.hud.replayBar.value) / 1000) * this.rec.duration; });
    this.input.onAction = (a) => (a === 'camera' ? this.nextCamera() : a === 'prev' ? this.cycle(-1) : a === 'next' ? this.cycle(1) : this.escape()); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.audio.unlock()); addEventListener('resize', () => this.resize()); addEventListener('beforeunload', () => { this.unload(); });
    const a: Actions = {
      s: this.s, save: () => saveSettings(this.s), click: () => this.audio.click(), solo: () => void this.solo(), preview: () => void this.menuScene(), applyGraphics: (r) => { if (r) this.rebuild = true; this.applyGraphics(); if (r && (this.mode === 'menu' || this.mode === 'lobby')) void this.menuScene(); }, applyAudio: () => this.audio.apply(), net: () => this.net(), enter: (how, o) => this.enter(how, o), send: (t, v) => (this.session as NetSession | null)?.room?.send(t, v), leave: () => this.quit(), resume: () => this.resume(), restart: () => this.restart(), quit: (to) => this.quit(to), back: () => (this.mode === 'race' || this.mode === 'watch' ? this.resume() : this.showResults()), replay: () => this.startReplay(), watch: () => this.beginWatch(), capture: (cb) => (this.input.capture = cb), info: () => ({ gpu: this.det.gpu, profile: { baixo: 'baixa', medio: 'média', alto: 'alta' }[this.profile()], fps: this.gov.fps }),
    }; this.ui = new Screens(document.getElementById('ui')!, a); this.room = new Showroom(document.getElementById('game')!, () => this.audio.click());
  }
  private room: Showroom;
  private profile() { return this.s.quality === 'auto' ? this.det.name : this.s.quality; }
  private quality(): Quality { const q = { ...PROFILES[this.profile()] }; if (!this.s.motion) q.motion = 0; return this.gov.apply(q); }

  async init() {
    const canvas = document.getElementById('game') as HTMLCanvasElement; this.ui.loading(0.02, 'Ligando o motor');
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { this.ui.fatal('Seu navegador não abriu o WebGL 2. Ative a aceleração por hardware ou use o Chrome ou o Edge.'); return; }
    const r = this.renderer; r.shadowMap.enabled = true; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; this.det = detectProfile(r.getContext() as WebGL2RenderingContext);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stopped = true; this.ui.fatal('A placa de vídeo reiniciou. Recarregue para continuar.'); });
    await RAPIER.init(); await this.menuScene(); if (this.stopped) return; this.hud.touch.hidden = !matchMedia('(pointer: coarse)').matches;
    const inv = new URLSearchParams(location.search).get('sala')?.toUpperCase(); if (await this.resumeRoom()) { /* retomou a vaga guardada */ } else if (inv) { this.ui.multi(true); const i = document.querySelector<HTMLInputElement>('[aria-label="Código da sala"]'); if (i) i.value = inv.slice(0, 5); } else this.ui.menu();
    this.last = performance.now(); r.setAnimationLoop((t) => this.tick(t));
  }

  /** Garante o mundo pedido; pedidos durante a carga são atendidos ao final dela (vale o último). */
  private ensureWorld(track: string, weather: string): Promise<void> {
    this.want = { track, weather }; if (this.loadingNow) return this.loadingNow; if (`${track}|${weather}` === this.built && !this.rebuild) return Promise.resolve();
    return (this.loadingNow = (async () => {
      const first = !this.world && !this.built, step = (p: number, x: string) => (first ? this.ui.loading(p, x) : this.veil.step(p, x)); this.loading++;
      try {
        for (;;) {
          const { track: t, weather: w } = this.want, key = `${t}|${w}`; if (key === this.built && !this.rebuild) break; this.rebuild = false;
          if (!first) { this.veil.show(getTrackDef(t).name); await new Promise((f) => setTimeout(f, 210)); }
          const tk = await getTrack(t); if (this.want.track !== t || this.want.weather !== w) continue; // já escolheram outra
          this.built = ''; this.world?.dispose(); this.world = null; const wd = await World.create(this.renderer, tk, w, this.quality(), step);
          step(0.88, 'Preparando os efeitos'); this.world = wd; this.rig = new CameraRig(tk); this.rig.mode = this.s.camera; this.applyGraphics(); const o = stageOf(tk).cam; this.rig.cam.position.set(o.x, o.y, o.z); this.rig.cam.updateMatrixWorld(); await wd.warm(this.rig.cam);
          wd.crash = (x, z, p) => this.audio.crash(p, Math.hypot(x - this.rig.cam.position.x, z - this.rig.cam.position.z)); wd.impact = (c, p) => this.audio.impact(p, Math.hypot(c.x - this.rig.cam.position.x, c.z - this.rig.cam.position.z)); this.hud.setTrack(wd.track); this.audio.place(wd.track); step(1, 'Pronto');
          this.crowdPts = wd.track.props.filter((p) => p.type === 'stand' || p.type === 'crowd'); this.built = key;
        }
        this.unveil = 3;
      } catch (e) { console.error(e); this.built = ''; this.veil.fail('A pista não carregou', () => void this.menuScene()); throw e; } finally { this.loading--; this.loadingNow = null; }
    })());
  }
  /** Quadros que ainda faltam desenhar antes de descobrir a cena nova. */
  private unveil = 0; private veil = new Veil(document.getElementById('game')!);
  // ---------- prévia ----------
  private showCar: CarView | null = null; private showKey = ''; private swayT = 0;
  /** Carro do jogador parado no ponto de apresentação da pista, visível só nesta tela. */
  private preview(me: { id: number; name: string; color: number; spec: VehicleSpec }, t: Track, dt: number) {
    const key = `${t.def.id}|${me.spec.id}|${me.color}`; this.swayT += dt; const st = stageOf(t, Math.sin(this.swayT * 0.16)); let c = this.showCar;
    if (!c || key !== this.showKey) { c = this.showCar = new CarView(me.id, me.name, me.color, me.spec); this.showKey = key; this.world?.post.cut(); const p = PRESENTATION[t.def.id]; this.veil.caption(t.def.place, p?.label ?? ''); }
    const g = newGroundSample(); t.sample(st.x, st.z, g); const n = new THREE.Vector3(g.nx, g.ny, g.nz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw));
    c.x = st.x; c.y = st.y; c.z = st.z; c.qx = q.x; c.qy = q.y; c.qz = q.z; c.qw = q.w; c.steer = 0.32; deriveWheels(c, t); return { car: c, st };
  }
  private crowdPts: { x: number; z: number }[] = [];
  private applyGraphics() { this.gov.enabled = this.s.adaptive; if (!this.s.adaptive) { this.gov.scale = 1; this.gov.step = 0; } if (this.world) { this.world.applyQuality(this.quality()); this.world.post.motionUser = this.s.motion * 1.6; } if (this.rig) { this.rig.fovUser = this.s.fov; } this.resize(); }
  private resize() { if (!this.renderer) return; const cap = { baixo: 1, medio: 1.25, alto: 1.5 }[this.profile()], d = Math.min(devicePixelRatio, cap) * this.s.resolution, w = Math.max(2, Math.round(innerWidth * d)), hh = Math.max(2, Math.round(innerHeight * d)); this.renderer.setPixelRatio(1); this.renderer.setSize(w, hh, false); this.world?.resize(w, hh); if (this.rig) { this.rig.cam.aspect = innerWidth / innerHeight; this.rig.cam.updateProjectionMatrix(); } }

  /** Cena viva atrás dos menus: o carro escolhido na pista escolhida. */
  private async menuScene() {
    if (this.session?.online) { const n = this.session as NetSession; if (n.waitingTrack) return; if (!(await this.tryWorld(n.track.def.id, n.weather))) return; if (this.mode === 'lobby') this.showLobby(); return; }
    if (!(await this.tryWorld(this.s.track, this.s.weather))) return; if (this.mode !== 'menu' || !this.world) return; const { s } = this; if (this.session && this.menuKey === this.built) return; this.menuKey = this.built;
    this.setSession(new LocalSession(RAPIER, this.world.track, s.weather, { name: this.nick(), vehicle: s.vehicle, color: s.color, laps: 1, bots: 0, difficulty: 'medio' }), true);
  }
  private menuKey = '';
  /** Falha de carga já aparece na tela, com botão para tentar de novo. */
  private tryWorld(t: string, w: string) { return this.ensureWorld(t, w).then(() => true, () => false); }
  private nick() { return sanitizeName(this.s.name || 'Piloto'); }
  private setSession(s: RaceSession | null, keep = false) { if (this.session !== s) this.session?.dispose(); this.session = s; if (!keep) this.rig?.reset(); this.lapStart = 0; this.hud.lapStart = 0; this.splits = []; this.record = false; this.doneT = 0; this.beeped = 9; this.rec.clear(); this.paused = false; this.best = s ? loadBest(s.track.def.id) : null; }

  async solo() {
    const s = this.s, bots = s.mode === 'ia' ? s.bots : 0; this.ui.hide(); this.veil.caption(''); if (!(await this.tryWorld(s.track, s.weather))) return; if (this.mode !== 'menu' || !this.world) return;
    const l = new LocalSession(RAPIER, this.world.track, s.weather, { name: this.nick(), vehicle: s.vehicle, color: s.color, laps: s.laps, bots, difficulty: s.difficulty }); this.setSession(l); this.begin(); l.start();
  }
  // ---------- espectador ----------
  private isHost() { const s = this.session as NetSession | null; return !!s?.online && s.room.state?.host === s.room.sessionId; }
  private setWatching(on: boolean) { this.input.watching = on; if (this.session) this.session.focus = on ? this.seen : -1; }
  /** Quem ainda corre, do primeiro ao último. */
  private racers() { const s = this.session!, l = [...s.cars.values()].filter((c) => c.id !== s.localId && !c.parked).sort((a, b) => a.rank - b.rank), on = l.filter((c) => c.finish < 0); return on.length ? on : l; }
  beginWatch() { const l = this.racers(); if (!l.length) return this.showResults(); if (!l.some((c) => c.id === this.seen)) this.seen = l[0].id; this.mode = 'watch'; this.ui.hide(); this.hud.setMode('watch'); this.input.enabled = false; this.setWatching(true); this.rig.mode = this.s.camera === 'cockpit' ? 'proxima' : this.s.camera; this.rig.reset(); this.world?.post.cut(); }
  private cycle(d: number) { if (this.mode !== 'watch') return; const l = this.racers(), i = l.findIndex((c) => c.id === this.seen); if (!l.length) return; this.seen = l[(i + d + l.length) % l.length].id; this.setWatching(true); this.rig.reset(); this.world?.post.cut(); }
  /** Carro acompanhado pela câmera, pelo painel e pelo som. */
  private focusId() { const s = this.session!; if (this.mode === 'watch') { const c = s.cars.get(this.seen); if (!c || (c.finish >= 0 && s.phase === 'racing' && this.racers().some((x) => x.finish < 0))) { const l = this.racers(); if (l.length) { this.seen = l[0].id; this.setWatching(true); this.rig.reset(); this.world?.post.cut(); } } return this.seen; } if (s.cars.has(s.localId)) return s.localId; let b = -1, r = 99; for (const c of s.cars.values()) if (c.rank < r) { r = c.rank; b = c.id; } return b; }

  private begin() { this.setWatching(false); this.showCar = null; this.veil.caption(''); this.world?.fleet.repair(); this.world?.debris.clear(); this.world?.contacts.clear(); this.mode = 'race'; this.ui.hide(); this.hud.setMode('race'); this.input.enabled = true; this.rig.mode = this.s.camera; this.rig.reset(); this.world?.post.cut(); this.beeped = 9; (document.activeElement as HTMLElement)?.blur?.(); }
  private restart() { const l = this.session; if (!(l instanceof LocalSession)) return; this.rec.clear(); this.lapStart = this.hud.lapStart = 0; this.splits = []; this.record = false; this.doneT = 0; this.paused = false; l.events.length = 0; l.restart(); this.begin(); }
  private quit(to?: 'solo') { this.forget(); const was = this.session?.online; this.setWatching(false); this.mode = 'menu'; this.rp = null; this.input.enabled = false; this.hud.setMode('off'); this.setSession(null); this.status = ''; if (was) toast('Você saiu da sala'); if (location.search.includes('sala=')) history.replaceState(null, '', location.pathname); void this.menuScene().then(() => (to === 'solo' ? this.ui.solo() : this.ui.menu())); }
  private escape() {
    if (this.mode === 'replay') return this.endReplay(); if ((this.mode !== 'race' && this.mode !== 'watch') || this.loading) return;
    if (this.ui.current === 'pause') return this.resume(); if (this.ui.current) return; this.paused = !this.session!.online; this.input.enabled = this.input.watching = false; this.ui.pause(this.session!.online, this.isHost());
  }
  private resume() { this.paused = false; if (this.mode === 'watch') this.input.watching = true; else this.input.enabled = true; this.ui.hide(); (document.activeElement as HTMLElement)?.blur?.(); }
  private nextCamera() { if (!['race', 'replay', 'watch'].includes(this.mode)) return; const m = this.rig.next(); this.world?.post.cut(); if (this.mode !== 'replay') this.hud.message(CAMERA_NAMES[m], 1.2); }

  // ---------- multiplayer ----------
  private async net() { const url = this.s.server || (await NetworkManager.loadUrl()); if (this.netm?.url !== url) this.netm = { url, m: new NetworkManager(url) }; return this.netm.m; }
  private async enter(how: 'quick' | 'create' | 'join', o: { code?: string; private?: boolean } = {}) {
    const n = await this.net(), i = { name: this.nick(), vehicle: this.s.vehicle, color: this.s.color }; let room;
    if (!(await n.wake(undefined, 75000))) throw new Error('Servidor fora do ar. Tente de novo daqui a pouco.');
    try { room = how === 'quick' ? await n.quick(i) : how === 'create' ? await n.create({ ...i, private: !!o.private, track: this.s.track, laps: this.s.laps, weather: this.s.weather }) : await n.join(o.code!, i); }
    catch (e) { const m = (e as Error).message ?? ''; throw new Error(/not found|invalid/i.test(m) ? 'Sala não encontrada. Confira o código.' : /full|locked/i.test(m) ? 'Sala cheia.' : /Versão/.test(m) ? m : 'Não foi possível entrar na sala.'); }
    await this.attach(room);
  }
  // Recarregar a página no meio da prova não custa a vaga: a credencial fica nesta aba.
  private unload() { const s = this.session as NetSession | null; if (!s?.online) return; if (s.phase === 'grid') return s.dispose(); try { sessionStorage.setItem(RESUME, JSON.stringify({ token: s.token, url: this.netm?.url, t: Date.now() })); s.detach(); } catch { s.dispose(); } }
  private forget() { try { sessionStorage.removeItem(RESUME); } catch { /* bloqueado */ } }
  private async resumeRoom() {
    let k: { token?: string; url?: string; t?: number } = {}; try { k = JSON.parse(sessionStorage.getItem(RESUME) ?? '{}'); } catch { /* bloqueado */ } this.forget(); if (!k.token || Date.now() - (k.t ?? 0) > 280e3) return false;
    try { const n = await this.net(); if (this.netm?.url !== k.url) return false; await this.attach(await n.resume(k.token)); toast('Você voltou para a corrida'); return true; } catch { toast('A sala não guardou mais a sua vaga'); return false; }
  }
  private async attach(room: Room<any, any>) {
    while (!this.world) await (this.loadingNow ?? this.ensureWorld(this.s.track, this.s.weather)); // a prévia pode estar no meio de uma troca
    const s = new NetSession(RAPIER, this.world!.track, room, null, getTrack); this.mode = 'lobby'; this.input.enabled = false; this.hud.setMode('off'); this.setSession(s); this.status = '';
    s.onInfo = (x) => { toast({ join: `${x.name} entrou na sala`, leave: `${x.name} saiu`, drop: `${x.name} perdeu a conexão`, back: `${x.name} voltou`, host: `${x.name} agora é o anfitrião`, end: `${x.name} encerrou a corrida`, again: 'Nova largada' }[x.k]); };
    s.onStatus = (st, code) => { if (this.session !== s) return; this.status = st === 'online' ? '' : 'Reconectando'; if (st === 'online') toast('Conexão restabelecida'); if (st === 'reconectando') toast('Conexão perdida, tentando voltar'); if (st === 'desconectado') { this.quitTo(code === 4002 ? 'O servidor encerrou sua conexão.' : 'A conexão com a sala terminou.'); } };
    s.onLobby = () => this.onLobby(s); this.onLobby(s);
  }
  private quitTo(msg: string) { this.forget(); this.setWatching(false); this.mode = 'menu'; this.rp = null; this.input.enabled = false; this.hud.setMode('off'); this.setSession(null); this.status = ''; void this.menuScene().then(() => { this.ui.multi(false, msg); }); }
  private onLobby(s: NetSession) {
    if (this.session !== s || !(s.room.state as any)?.players?.size) return;
    if (s.waitingTrack) { if (s.phase === 'grid') { this.showLobby(); this.veil.show(getTrackDef((s.room.state as any).track).name); } return; }
    if (this.mode === 'lobby' && this.built !== `${s.track.def.id}|${s.weather}` && !this.loadingNow) {
      if (s.phase === 'grid') this.showLobby(); void this.tryWorld(s.track.def.id, s.weather).then((ok) => { if (this.session !== s || !ok) return; this.rig.reset(); this.syncPhase(s); }); return; }
    if (this.loadingNow) { if (s.phase === 'grid' && this.mode === 'lobby') this.showLobby(); return; } this.syncPhase(s);
  }
  /** Alinha as telas à fase informada pelo servidor (também para quem entra no meio). */
  private syncPhase(s: NetSession) {
    // o anfitrião recomeçou: a fase pula direto para uma nova contagem
    if (s.stage === 'CANCELLED') this.cut = true; else if (s.stage !== 'RETURNING') this.cut = false; const no = s.room.state?.race ?? 0; if (s.phase !== 'grid' && no !== this.raceNo && this.mode !== 'lobby') { if (this.mode === 'replay') this.endReplay(); this.setWatching(false); this.mode = 'lobby'; } if (s.phase !== 'grid') this.raceNo = no;
    if (s.phase === 'grid') { if (this.mode === 'replay') this.endReplay(); if (this.mode !== 'lobby') { this.setWatching(false); this.mode = 'lobby'; this.input.enabled = false; this.hud.setMode('off'); this.rig.reset(); this.doneT = 0; } if (this.built !== `${s.track.def.id}|${s.weather}`) return this.onLobby(s); this.showLobby(); }
    else if (this.mode === 'lobby') { if (s.phase === 'finished') { this.mode = 'done'; this.showResults(); return; } if (s.spectator) { if (s.phase === 'racing' && s.cars.size) { this.beginWatch(); toast('Prova em andamento: você larga na próxima'); } return; } this.splits = []; this.rec.clear(); this.record = false; this.doneT = 0; this.best = loadBest(s.track.def.id); this.begin(); this.lapStart = this.hud.lapStart = s.phase === 'racing' ? s.lapStart : 0; }
  }
  private showLobby(force = false) {
    const s = this.session as NetSession, st: any = s.room.state; if (!st?.players || (!force && !['lobby', '', 'loading', 'results', 'multi', 'create', 'pause', 'confirm'].includes(this.ui.current))) return; const pl: any[] = []; st.players.forEach((p: any, key: string) => pl.push({ key, id: p.id, name: p.name, vehicle: p.vehicle, color: p.color, ready: p.ready, connected: p.connected, ping: Math.round(p.ping / 10) * 10, points: p.points }));
    this.ui.lobby({ code: s.room.roomId, isPrivate: st.isPrivate, track: st.track, weather: st.weather, laps: st.laps, phase: st.phase, host: st.host, me: s.room.sessionId, players: pl });
  }

  // ---------- eventos ----------
  private onEvent(e: RaceEvent) {
    const s = this.session!; if (this.mode === 'menu') return; const me = s.localId, name = (id: number) => s.cars.get(id)?.name ?? '';
    if (e.type === 'phase') { if (e.phase === 'finished' && this.mode !== 'lobby') this.finishView(); if (e.phase === 'countdown') { this.rec.clear(); } return; }
    if (e.type === 'checkpoint' && e.id === me && e.cp > 0) { const t = e.tick - this.lapStart; this.splits[e.cp] = t; const b = this.best?.splits[e.cp]; if (b) this.hud.split(t - b, 'Parcial'); this.audio.chime(!b || t <= b); }
    if (e.type === 'lap' && e.id === me) {
      const b = this.best; this.lapStart += e.ticks; this.hud.lapStart = this.lapStart; if (b) this.hud.split(e.ticks - b.lap, 'Volta'); else this.hud.split(null, 'Volta completa'); this.audio.chime(true);
      if (!b || e.ticks < b.lap) { this.record = true; this.best = { lap: e.ticks, splits: this.splits.map((x) => x ?? 0), vehicle: this.s.vehicle }; saveBest(s.track.def.id, this.best); if (b) this.hud.message('Melhor volta!'); } this.splits = [];
      if (s.laps - e.lap === 1) this.hud.message('Última volta', 2);
    }
    if (e.type === 'finish') { if (e.id === me) { this.hud.message(s.cars.size > 1 ? `Chegada: ${ord(e.rank)} lugar` : 'Chegada!', 4); this.doneT = 3.2; } else if (e.rank === 1) toast(`${name(e.id)} venceu a prova`); }
  }
  private finishView() { if (this.mode === 'race' || this.mode === 'done' || this.mode === 'watch') { this.setWatching(false); this.mode = 'done'; this.input.enabled = false; this.hud.setMode('off'); if (this.rig.mode !== 'cinematica') { this.rig.mode = 'cinematica'; this.rig.reset(); } this.showResults(); } }
  private showResults() { const s = this.session!; if (this.ui.current && !['results', 'pause', 'loading', 'confirm'].includes(this.ui.current)) return; const st: any = s.online ? (s as NetSession).room.state : null; const others = s.phase === 'racing' && [...s.cars.values()].some((c) => c.id !== s.localId && c.finish < 0); this.ui.results({ absent: s.absent, left: s.left, canWatch: s.online && others, cars: [...s.cars.values()], localId: s.localId, online: s.online, host: !!st && st.host === (s as NetSession).room.sessionId, final: s.phase === 'finished', cancelled: s.stage === 'CANCELLED' || (s.stage === 'RETURNING' && this.cut), track: s.track.def.id, record: this.record, canReplay: this.rec.duration > 3 }); this.resT = 1; }
  private startReplay() { const s = this.session; if (!s || this.rec.duration < 2) return; this.rp = { t: 0, cars: this.rec.views(s.cars), from: this.mode, mode: this.rig.mode }; this.mode = 'replay'; this.ui.hide(); this.hud.setMode('replay'); this.rig.mode = 'cinematica'; this.rig.reset(); }
  private endReplay() { if (!this.rp) return; this.rig.mode = this.rp.mode; this.mode = this.rp.from; this.rp = null; this.rig.reset(); this.hud.setMode('off'); this.world?.post.cut(); this.showResults(); }

  // ---------- laço ----------
  private tick(now: number) {
    const raw = Math.min(1, (now - this.last) / 1000); this.last = now; if (this.stopped) return; this.input.poll(); const s = this.session, w = this.world; if (!s) return; const dt = Math.min(raw, 0.1), t0 = performance.now();
    // a rede continua sendo atendida mesmo durante a carga de uma pista
    if (!this.paused && (s.online || w)) s.update(s.online ? raw : dt, this.input.read);
    for (const e of s.events.splice(0)) this.onEvent(e); if (!w || this.loading || this.session !== s) return;
    let cars = s.cars; const sdt = this.paused ? 0 : dt; if (s.phase === 'racing' && !this.paused) this.rec.record(s.cars, dt);
    if (this.rp) { const r = this.rp; r.t += dt; if (r.t >= this.rec.duration) { r.t = 0; this.rig.reset(); } this.rec.sample(r.t, r.cars, dt, s.track); cars = r.cars; this.hud.replayBar.value = String((r.t / Math.max(0.1, this.rec.duration)) * 1000); }
    const focus = this.focusId(); let me = cars.get(focus) ?? (this.mode === 'lobby' ? s.cars.values().next().value : undefined); if (!me) return; const idle = this.mode === 'menu' || this.mode === 'lobby', cam = this.rig.cam, show = idle ? this.preview(this.mode === 'menu' ? { id: me.id, name: me.name, color: this.s.color, spec: getVehicleSpec(this.s.vehicle) } : me, w.track, dt) : null; if (show) { me = show.car; cars = new Map([[me.id, me]]); } this.rig.lookBack = this.input.lookBack; if ([...cars.values()].some((c) => c.parked && c !== me)) cars = new Map([...cars].filter(([, c]) => !c.parked || c === me)); this.room.screen(idle && !!show, this.ui.current === 'vehicle' || this.ui.current === 'lobby'); const tour = show && this.room.stage(show.st, w.track, dt); w.showcase = !!show; w.stageLight = !!tour; if (show) this.rig.stage(tour || show.st, dt); else this.rig.update(me, dt, false, cars.values()); this.shift(idle); if (this.rig.cutFlag) w.post.cut();
    this.renderer.info.reset(); w.render(cars, me.id, cam, this.rig.vel, dt, sdt); if (this.unveil && !--this.unveil) this.veil.hide(); this.cost += (performance.now() - t0 - this.cost) * 0.05;
    this.audio.scrape(w.scrape.slide, w.scrape.dist);
    if (this.mode === 'race' || this.mode === 'watch') {
      const cd = Math.ceil(s.countdown); if (s.phase === 'countdown' && cd < this.beeped && cd <= 4 && cd > 0) this.audio.beep(false); if (s.phase === 'racing' && this.beeped < 9) { this.audio.beep(true); this.beeped = 9; } else if (s.phase === 'countdown') this.beeped = Math.min(cd, 5);
      this.hud.update(s, dt, { fps: this.s.fps ? `${Math.round(this.gov.fps)} qps  ·  ${this.renderer.info.render.calls} desenhos  ·  ${(this.renderer.info.render.triangles / 1e6).toFixed(1)} mi triângulos  ·  escala ${Math.round(w.q.scale * 100)}%` : '', rtt: (s as NetSession).rtt, status: this.status, timeTrial: s.cars.size === 1, best: this.best?.lap ?? 0, focus, host: this.isHost() });
      if (this.doneT > 0 && (this.doneT -= dt) <= 0) this.finishView();
    } else if (this.mode === 'done' && (this.resT -= dt) < 0 && (this.ui.current !== 'confirm' || s.phase !== 'racing')) this.showResults();
    this.hud.names(cars.values(), focus, cam, this.mode === 'race' || this.mode === 'watch');
    if (++this.frame % 10 === 0) { let d = 1e9; for (const p of this.crowdPts) d = Math.min(d, Math.hypot(p.x - cam.position.x, p.z - cam.position.z)); this.crowd = Math.max(0, 1 - d / 70); }
    const f = new THREE.Vector3(); cam.getWorldDirection(f); this.audio.update(cars, focus, { x: cam.position.x, y: cam.position.y, z: cam.position.z, fx: f.x, fy: f.y, fz: f.z }, { wind: w.light.look.wind, crowd: this.crowd, inside: this.rig.mode === 'cockpit' && !idle, active: !this.paused && !idle }, dt);
    if (this.gov.tick(raw) && !this.rp) { w.applyQuality(this.quality()); }
  }
  /** Desloca o enquadramento para a parte livre: ao lado do painel ou, no celular, acima dele. */
  private shift(idle: boolean) {
    const c = this.rig.cam, W = innerWidth, H = innerHeight, r = idle ? document.querySelector('#ui .panel.left, #ui .menu')?.getBoundingClientRect() : undefined, side = r && W - r.width > 260 ? r.width : 0, low = r && !side && r.top > 120 ? H - r.top : 0;
    this.veil.inset(side); this.room.el.style.setProperty('--left', `${side}px`); this.room.aspect = (W - side) / (H - low * 0.6); const z = low ? 1.9 : 1; // na faixa estreita do celular, mostra uma área maior para o carro caber inteiro
    if (side || low) c.setViewOffset(W, H, -side / 2 - (W * (z - 1)) / 2, (low / 2) * z - (H * (z - 1)) / 2 + (low ? H * 0.05 : 0), W * z, H * z); else if (c.view?.enabled) c.clearViewOffset();
  }
}
