import { clamp, valueNoise } from './math';
import type { Track } from './track';
import type { CarInput, Vehicle } from './vehicle';

export type Difficulty = 'facil' | 'medio' | 'dificil';
const LEVEL: Record<Difficulty, { grip: number; err: number; mistake: number; thr: number }> = {
  facil: { grip: 0.52, err: 0.9, mistake: 0.010, thr: 0.80 },
  medio: { grip: 0.68, err: 0.5, mistake: 0.005, thr: 0.95 },
  dificil: { grip: 0.84, err: 0.22, mistake: 0.0015, thr: 1 },
};

/** Traçado e velocidade-limite pré-calculados, compartilhados por todos os bots. */
export class RacingLine {
  off: Float32Array; limit: Float32Array; k: Float32Array;
  constructor(track: Track) {
    const n = track.n; this.off = new Float32Array(n); this.limit = new Float32Array(n); this.k = new Float32Array(n);
    // desloca para o lado interno conforme a curvatura suavizada e filtra: entrada aberta, ápice, saída aberta
    let o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = clamp(track.curv[i] * 190, -1, 1) * Math.max(0, track.hw[i] - 1.9);
    for (let it = 0; it < 40; it++) {
      const t = new Float32Array(n);
      for (let i = 0; i < n; i++) t[i] = (o[(i + n - 5) % n] + o[i] * 2 + o[(i + 5) % n]) / 4;
      o = t;
    }
    this.off.set(o);
    const X = (i: number) => { const j = (i + n) % n; return track.px[j] + track.tz[j] * o[j]; };
    const Z = (i: number) => { const j = (i + n) % n; return track.pz[j] - track.tx[j] * o[j]; };
    for (let i = 0; i < n; i++) {
      const ax = X(i) - X(i - 8), az = Z(i) - Z(i - 8), bx = X(i + 8) - X(i), bz = Z(i + 8) - Z(i);
      let d = Math.atan2(bx, bz) - Math.atan2(ax, az); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      this.k[i] = d / Math.max(4, (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2);
      this.limit[i] = track.surfaces[track.surf[i]].mu * 9.81 / Math.max(Math.abs(this.k[i]), 0.002);
    }
    // cristas: reduz a velocidade onde o perfil é muito convexo
    for (let i = 0; i < n; i++) {
      const c = (2 * track.py[i] - track.py[(i + n - 9) % n] - track.py[(i + 9) % n]) / 81;
      if (c > 0.004) this.limit[i] = Math.min(this.limit[i], 14 / c * 0.5 + 200);
    }
  }
}

export class AIController {
  private t: number; private mistake = 0; private stuck = 0; private lane = 0;
  constructor(private track: Track, private line: RacingLine, private level: Difficulty, private seed: number) { this.t = seed * 37.7; }

  update(car: Vehicle, idx: number, others: { x: number; z: number; speed: number }[], out: CarInput) {
    const L = LEVEL[this.level], tr = this.track, n = tr.n, v = Math.max(0, car.speed);
    this.t += 1 / 60;
    const fx = 2 * (car.q.x * car.q.z + car.q.y * car.q.w), fz = 1 - 2 * (car.q.x ** 2 + car.q.y ** 2);
    const lat = tr.lateralAt(car.p.x, car.p.z, idx);
    // tráfego: escolhe um lado livre
    let want = 0, slow = 99;
    for (const o of others) {
      const dx = o.x - car.p.x, dz = o.z - car.p.z, along = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (along > -2 && along < 8 + v * 0.7 && Math.abs(side) < 2.3) {
        want = side > 0 ? -2.6 : 2.6;
        if (along > 1 && along < 6 + v * 0.18 && Math.abs(side) < 1.5) slow = Math.min(slow, Math.max(o.speed - 0.3, 3));
      }
    }
    this.lane += (want - this.lane) * 0.03;
    // erro ocasional: freada tardia ou volante exagerado
    if (this.mistake > 0) this.mistake -= 1 / 60;
    else if (Math.floor(this.t * 60) % 60 === 0 && valueNoise(this.t * 3.1, this.seed, 5) < L.mistake * 25 && v > 12) this.mistake = 0.7;
    const look = Math.round((5 + v * 0.62) / tr.step), j = (idx + look) % n;
    const wob = (valueNoise(this.t * 0.4, this.seed, 9) - 0.5) * 2 * L.err;
    const lim = Math.max(0.5, tr.hw[j] - 1.2), off = clamp(this.line.off[j] + this.lane + wob, -lim, lim);
    const px = tr.px[j] + tr.tz[j] * off, pz = tr.pz[j] - tr.tx[j] * off;
    const dx = px - car.p.x, dz = pz - car.p.z, d = Math.hypot(dx, dz) || 1;
    const gv = Math.hypot(car.v.x, car.v.z), mov = v > 5 && gv > 1, vx = mov ? car.v.x / gv : fx, vz = mov ? car.v.z / gv : fz; // recém-reposicionado, `speed` ainda é o de antes e a velocidade já é zero
    // mira no vetor velocidade: a assistência de contraesterço cuida do ângulo de deriva
    const mx = vx * 0.7 + fx * 0.3, mz = vz * 0.7 + fz * 0.3;
    const err = Math.atan2(dx * mz - dz * mx, dx * mx + dz * mz);
    const maxS = 0.60 / (1 + v * 0.055) + 0.05;
    const steer = Math.atan2(2 * 2.36 * Math.sin(err), d) + err * 0.55 - car.w.y * 0.05;
    out.steer = clamp(steer / maxS, -1, 1);
    // velocidade alvo: perfil com frenagem antecipada
    const a = 3.6 * L.grip + 0.6; let vt = 60;
    const hor = Math.round((v * v) / (2 * a) + 14);
    for (let k = 0; k <= hor; k += 4) {
      const q = (idx + k) % n, vm2 = this.line.limit[q] * L.grip * L.grip * (this.mistake > 0 ? 1.5 : 1);
      const c = Math.sqrt(vm2 + 2 * a * k * tr.step); if (c < vt) vt = c;
    }
    vt = Math.min(vt, slow);
    if (Math.abs(lat) > tr.hw[idx] + 0.5) vt = Math.min(vt, 13);
    const dv = vt - v;
    out.throttle = dv > 0 ? clamp(0.25 + dv * 0.35, 0, L.thr) * (Math.abs(err) > 0.5 ? 0.6 : 1) : 0;
    out.brake = dv < -0.8 ? clamp(-dv * 0.22, 0, 1) : 0;
    out.handbrake = false;
    // preso: ré e, por fim, reposicionamento
    if (v < 1.2 && car.isGrounded()) this.stuck += 1 / 60; else if (v > 3) this.stuck = 0;
    out.reset = this.stuck > 4.5 || car.upY() < 0.2 && this.stuck > 1.5;
    if (car.upY() < 0.2) this.stuck += 1 / 60;
    if (out.reset) this.stuck = 0;
    else if (this.stuck > 1.6 && this.stuck < 3.4) { out.throttle = 0; out.brake = 1; out.steer = -out.steer; }
  }
}
