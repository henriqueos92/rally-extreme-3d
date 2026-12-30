import * as THREE from 'three';
import { CHECKPOINTS } from '../../shared/config';
import type { Track } from '../../shared/track';
import type { CarView, RaceSession } from '../gameplay/session';
import { BODY_COLORS } from '../vehicles/livery';
import { fmt, h, hex, ord } from './dom';

/** Contorno da pista em tela; compartilhado pelo minimapa e pelas telas de seleção. */
export function drawTrack(cv: HTMLCanvasElement, t: Track, w: number, hh: number, line = 3) {
  const d = Math.min(2, devicePixelRatio); cv.width = w * d; cv.height = hh * d; const c = cv.getContext('2d')!; let a = 1e9, b = -1e9, e = 1e9, f = -1e9; for (let i = 0; i < t.n; i++) { a = Math.min(a, t.px[i]); b = Math.max(b, t.px[i]); e = Math.min(e, t.pz[i]); f = Math.max(f, t.pz[i]); }
  const s = Math.min((w - 20) / (b - a), (hh - 20) / (f - e)), m = (x: number, z: number): [number, number] => [w / 2 - (x - (a + b) / 2) * s, hh / 2 - (z - (e + f) / 2) * s];
  c.scale(d, d); c.lineJoin = 'round'; for (const [col, lw] of [['rgba(8,14,24,.7)', line + 3], ['#f3f6f9', line]] as const) { c.beginPath(); for (let i = 0; i <= t.n; i += 3) { const [x, y] = m(t.px[i % t.n], t.pz[i % t.n]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath(); c.strokeStyle = col; c.lineWidth = lw; c.stroke(); }
  const [x, y] = m(t.px[t.startIndex], t.pz[t.startIndex]); c.fillStyle = '#d5261b'; c.fillRect(x - 4, y - 4, 8, 8); return m;
}

export class Hud {
  private pos = h('b'); private of = h('span'); private lap = h('div'); private time = h('b'); private lapT = h('span'); private delta = h('em'); private board = h('div', { class: 'h-board' }); private spd = h('b'); private gear = h('strong'); private rev = h('canvas', { width: 452, height: 48 }); private map = h('canvas', { class: 'h-map' }); private net = h('div', { class: 'h-net' }, h('i'), h('span')); private cps: HTMLElement[] = []; private prog = h('span'); private count = h('div', { class: 'h-count' }); private msg = h('div', { class: 'h-msg' }); private fps = h('div', { class: 'h-fps' }); private raceBits: HTMLElement[]; touch: HTMLElement; replay: HTMLElement; watch: HTMLElement; private watchName = h('b'); private endBtn: HTMLElement; private grace = h('div', { class: 'h-grace' }); replayBar = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Posição do replay' });
  private tags: HTMLElement[] = []; private bg = document.createElement('canvas'); private m!: (x: number, z: number) => [number, number]; private last = ''; private slow = 0; private deltaT = 0; private msgT = 0; private v = new THREE.Vector3(); private stuck = 0; private cache = new Map<HTMLElement, string>(); lapStart = 0;
  constructor(public root: HTMLElement, act: { exitReplay(): void; camera(): void; prev(): void; next(): void; board(): void; end(): void }) {
    const cp = h('div', {}, Array.from({ length: CHECKPOINTS }, () => { const i = h('i'); this.cps.push(i); return i; }));
    this.touch = h('div', { class: 'touch', hidden: true }, ...([['left', '◀', 'left:22px'], ['right', '▶', 'left:120px'], ['throttle', '▲', 'right:22px'], ['brake', '▼', 'right:120px'], ['handbrake', 'FM', 'right:22px;bottom:124px']] as const).map(([k, t, s]) => h('button', { 'data-touch': k, style: s, 'aria-label': k }, t)));
    this.raceBits = [h('div', { class: 'h-pos' }, this.pos, this.of, this.lap), h('div', { class: 'h-time' }, this.time, this.lapT, this.delta), this.board, this.map, this.net, h('div', { class: 'h-speed' }, this.spd, h('span', {}, 'km/h'), h('div', { class: 'h-rev' }, this.rev, this.gear)), h('div', { class: 'h-prog' }, this.prog, cp), this.count, this.msg, this.grace];
    this.endBtn = h('button', { class: 'btn', onclick: act.end }, 'Encerrar corrida');
    this.watch = h('div', { class: 'h-replay h-watch', hidden: true }, h('button', { class: 'btn', onclick: act.prev, 'aria-label': 'Carro anterior' }, '◀'), h('div', {}, h('span', {}, 'Assistindo'), this.watchName), h('button', { class: 'btn', onclick: act.next, 'aria-label': 'Próximo carro' }, '▶'), h('button', { class: 'btn', onclick: act.camera }, 'Trocar câmera'), h('button', { class: 'btn', onclick: act.board }, 'Classificação'), this.endBtn);
    this.replay = h('div', { class: 'h-replay', hidden: true }, h('button', { class: 'btn', onclick: act.exitReplay }, 'Sair do replay'), h('button', { class: 'btn', onclick: act.camera }, 'Trocar câmera'), this.replayBar);
    const tagBox = h('div', {}); for (let i = 0; i < 14; i++) { const t = h('div', { class: 'h-tag' }); t.style.position = 'absolute'; this.tags.push(t); tagBox.append(t); } root.append(tagBox, this.touch, ...this.raceBits, this.fps, this.replay, this.watch);
  }
  private set(e: HTMLElement, t: string) { if (this.cache.get(e) !== t) { this.cache.set(e, t); e.textContent = t; } }
  setTrack(t: Track) { const s = this.map.getBoundingClientRect().width || 190; this.m = drawTrack(this.bg, t, s, s, 3.5); this.map.width = this.bg.width; this.map.height = this.bg.height; }
  setMode(mode: 'race' | 'replay' | 'watch' | 'off') { this.root.hidden = mode === 'off'; for (const e of this.raceBits) e.hidden = mode !== 'race' && mode !== 'watch'; this.watch.hidden = mode !== 'watch'; this.root.classList.toggle('watching', mode === 'watch'); this.replay.hidden = mode !== 'replay'; this.message(''); this.delta.textContent = ''; }
  message(t: string, secs = 2.5, alert = false) { this.set(this.msg, t); this.msg.hidden = !t; this.msg.classList.toggle('alert', alert); this.msgT = secs; }
  split(d: number | null, label: string) { this.delta.textContent = d === null ? label : `${label} ${fmt(d, true)}`; this.delta.className = d === null ? '' : d <= 0 ? 'up' : 'down'; this.deltaT = 3.2; }
  /** Nomes sobre os veículos próximos. */
  names(cars: Iterable<CarView>, localId: number, cam: THREE.PerspectiveCamera, on: boolean) {
    const W = innerWidth, H = innerHeight, l = on ? [...cars].filter((c) => c.id !== localId).map((c) => ({ c, d: Math.hypot(c.x - cam.position.x, c.z - cam.position.z) })).filter((q) => q.d < 130).sort((a, b) => a.d - b.d) : []; let i = 0; const used: [number, number][] = [];
    for (const { c, d } of l) { if (i >= this.tags.length) break; this.v.set(c.x, c.y + 2.05, c.z).project(cam); if (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) continue; const X = ((this.v.x + 1) / 2) * W, Y = ((1 - this.v.y) / 2) * H; if (used.some(([a, b]) => Math.abs(a - X) < 95 && Math.abs(b - Y) < 19)) continue; used.push([X, Y]); const t = this.tags[i++]; this.set(t, c.connected ? c.name : `${c.name} (sem conexão)`); t.style.transform = `translate(${X}px,${Y}px) translate(-50%,-100%) scale(${Math.max(0.72, 1.1 - d / 180)})`; t.style.opacity = String(Math.min(1, (130 - d) / 30)); t.hidden = false; }
    for (; i < this.tags.length; i++) this.tags[i].hidden = true;
  }
  update(s: RaceSession, dt: number, o: { fps: string; rtt?: number; status?: string; timeTrial: boolean; best: number; focus: number; host: boolean }) {
    const me = s.cars.get(o.focus), own = o.focus === s.localId; this.set(this.fps, o.fps); if (!me) return; const n = s.cars.size;
    this.set(this.spd, String(Math.round(Math.abs(me.forward) * 3.6))); this.set(this.gear, me.gear < 0 ? 'R' : me.gear === 0 ? 'N' : String(me.gear));
    const c = this.rev.getContext('2d')!, k = Math.min(1, me.rpm / me.spec.redline); c.clearRect(0, 0, 452, 48); for (let i = 0; i < 24; i++) { const a = (i + 1) / 24; c.fillStyle = a <= k + 0.02 ? (a > 0.88 ? '#ff4a3c' : a > 0.74 ? '#ffc928' : '#f3f6f9') : 'rgba(243,246,249,.26)'; const hh = 16 + 30 * a ** 1.6; c.fillRect(i * 19, 48 - hh, 14, hh); }
    const cd = s.phase === 'countdown' ? s.countdown : 0, raceTicks = Math.round(s.raceTime * 60); this.set(this.grace, s.phase === 'racing' && s.left > 0 ? `A prova termina em ${s.left} s` : ''); this.grace.hidden = !this.grace.textContent; if (!own) { this.set(this.watchName, `${me.name}, ${ord(Math.max(1, me.rank))}`); this.endBtn.hidden = !o.host; } this.set(this.count, cd > 0 ? (cd > 4 ? '' : String(Math.ceil(cd))) : s.phase === 'racing' && s.raceTime < 1.1 ? 'VAI!' : ''); this.set(this.time, fmt(raceTicks));
    if ((this.msgT -= dt) < 0 && !this.msg.hidden) this.message(''); if ((this.deltaT -= dt) < 0) this.set(this.delta, ''), (this.delta.textContent = '');
    if (!own) this.stuck = 0; else if (me.wrongWay && s.phase === 'racing' && me.finish < 0) this.message('Contramão', 0.3, true); else if (s.phase === 'racing' && me.finish < 0 && me.throttle && me.speed < 1 && s.raceTime > 3) { if ((this.stuck += dt) > 2) this.message('Preso? Aperte R para voltar à pista', 0.3); } else this.stuck = 0;
    if ((this.slow -= dt) > 0) return; this.slow = 0.1;
    this.set(this.pos, o.timeTrial ? '' : ord(Math.max(1, me.rank))); this.set(this.of, o.timeTrial ? '' : ` de ${n}`); this.set(this.lap, `Volta ${Math.min(s.laps, Math.max(1, me.lap))} de ${s.laps}`); const cur = Math.max(0, raceTicks - this.lapStart);
    this.set(this.lapT, !own ? (me.best ? `Melhor volta ${fmt(me.best)}` : '') : `Volta ${fmt(me.finish >= 0 ? 0 : cur)}${o.best ? `  ·  Melhor ${fmt(o.best)}` : ''}`);
    const next = me.lap === 0 ? 0 : me.cp, done = next === 0 && me.lap > 0 ? CHECKPOINTS : next; this.cps.forEach((e, i) => { const q = i < done ? 'ok' : i === done ? 'next' : ''; if (e.className !== q) e.className = q; }); this.set(this.prog, `Checkpoint ${Math.min(done, CHECKPOINTS)} de ${CHECKPOINTS}`);
    this.net.hidden = !s.online; if (s.online) { const r = Math.round(o.rtt ?? 0); this.set(this.net.lastChild as HTMLElement, o.status || `${r} ms`); this.net.dataset.q = o.status ? '2' : r > 220 ? '2' : r > 110 ? '1' : '0'; }
    if (n > 1) { const l = [...s.cars.values()].sort((a, b) => a.rank - b.rank || a.id - b.id), i = l.indexOf(me), from = Math.max(1, Math.min(i - 2, l.length - 5)), show = [l[0], ...l.slice(from, from + 5)], key = show.map((x) => x.id + ':' + x.rank).join(); if (key !== this.last) { this.last = key; this.board.replaceChildren(...show.map((x) => h('div', { class: x === me ? 'me' : '' }, h('i', {}, String(l.indexOf(x) + 1)), h('u', {}, x.name)))); } } else if (this.last) { this.last = ''; this.board.replaceChildren(); }
    if (this.m) { const g = this.map.getContext('2d')!, d = Math.min(2, devicePixelRatio); g.clearRect(0, 0, this.map.width, this.map.height); g.drawImage(this.bg, 0, 0); const dot = (x: CarView, r: number) => { const [a, b] = this.m(x.x, x.z); g.beginPath(); g.arc(a * d, b * d, r * d, 0, 7); g.fillStyle = hex(BODY_COLORS[x.color % 8]); g.fill(); g.lineWidth = d * (x === me ? 2 : 1); g.strokeStyle = x === me ? '#d5261b' : '#0c1422'; g.stroke(); }; for (const x of s.cars.values()) if (x !== me) dot(x, 3.4); dot(me, 5.6); }
  }
}
