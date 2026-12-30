import { DT } from '../../shared/config';
import type { RemoteState } from '../../shared/protocol';
import type { Track } from '../../shared/track';

export interface Pose { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number; vx: number; vy: number; vz: number }
interface Entry { tick: number; s: RemoteState }

/** Histórico de um carro remoto: interpolação no passado, extrapolação amortecida no presente. */
export class RemoteTrack {
  buf: Entry[] = []; private ex = 0; private ey = 0; private ez = 0;
  /** Correções aplicadas (m), para diagnóstico. */
  lastError = 0;
  constructor(private track: Track) {}
  get latest() { return this.buf[this.buf.length - 1]?.s; }
  get latestTick() { return this.buf[this.buf.length - 1]?.tick ?? 0; }
  /** Atraso de interpolação adequado à cadência recebida (distantes chegam mais espaçados). */
  delayTicks() { const n = this.buf.length; return n < 2 ? 6 : Math.min(24, Math.max(6, (this.buf[n - 1].tick - this.buf[n - 2].tick) * 1.6)); }

  push(tick: number, s: RemoteState, shownAt: number) {
    if (tick <= this.latestTick) return;
    const old = this.buf.length ? this.raw(shownAt) : null;
    this.buf.push({ tick, s }); if (this.buf.length > 24) this.buf.shift();
    if (old) {
      const n = this.raw(shownAt), dx = old.x - n.x, dy = old.y - n.y, dz = old.z - n.z, d = Math.hypot(dx, dy, dz); this.lastError = d;
      if (d < 5) { this.ex += dx; this.ey += dy; this.ez += dz; } else this.ex = this.ey = this.ez = 0;
    }
  }
  decay(dt: number) { const k = Math.exp(-dt * 9); this.ex *= k; this.ey *= k; this.ez *= k; }
  sample(tick: number): Pose | null { if (!this.buf.length) return null; const p = this.raw(tick); p.x += this.ex; p.y += this.ey; p.z += this.ez; return p; }

  private raw(tick: number): Pose {
    const b = this.buf, n = b.length, L = b[n - 1];
    if (tick >= L.tick || n === 1) return this.extrapolate(L.s, Math.min(Math.max(0, tick - L.tick) * DT, 0.35));
    let i = n - 2; while (i > 0 && b[i].tick > tick) i--;
    const A = b[i], B = b[i + 1]; if (tick <= A.tick) return { ...A.s };
    const h = (B.tick - A.tick) * DT, t = (tick - A.tick) / (B.tick - A.tick), a = A.s, c = B.s;
    if (Math.hypot(c.x - a.x, c.z - a.z) > 12 + 90 * h) return { ...(t < 0.5 ? a : c) }; // reposicionado
    // Hermite cúbica com as velocidades reais
    const t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = (t3 - 2 * t2 + t) * h, h2 = -2 * t3 + 3 * t2, h3 = (t3 - t2) * h;
    const s = a.qx * c.qx + a.qy * c.qy + a.qz * c.qz + a.qw * c.qw < 0 ? -1 : 1;
    const qx = a.qx + (c.qx * s - a.qx) * t, qy = a.qy + (c.qy * s - a.qy) * t, qz = a.qz + (c.qz * s - a.qz) * t, qw = a.qw + (c.qw * s - a.qw) * t, l = 1 / Math.hypot(qx, qy, qz, qw);
    return { x: h0 * a.x + h1 * a.vx + h2 * c.x + h3 * c.vx, y: h0 * a.y + h1 * a.vy + h2 * c.y + h3 * c.vy, z: h0 * a.z + h1 * a.vz + h2 * c.z + h3 * c.vz, qx: qx * l, qy: qy * l, qz: qz * l, qw: qw * l, vx: a.vx + (c.vx - a.vx) * t, vy: a.vy + (c.vy - a.vy) * t, vz: a.vz + (c.vz - a.vz) * t };
  }
  private extrapolate(s: RemoteState, dt: number): Pose {
    // giro estimado pelos dois últimos estados; a altura acompanha o terreno
    let yaw = 0; const n = this.buf.length;
    if (n > 1) { const p = this.buf[n - 2], d = (this.buf[n - 1].tick - p.tick) * DT, sg = p.s.qx * s.qx + p.s.qy * s.qy + p.s.qz * s.qz + p.s.qw * s.qw < 0 ? -1 : 1; const dy = 2 * (s.qy * p.s.qw - s.qw * p.s.qy + s.qx * p.s.qz - s.qz * p.s.qx) * sg; yaw = Math.max(-2.5, Math.min(2.5, dy / d)); }
    const a = yaw * dt, c = Math.cos(a * 0.4), k = Math.sin(a * 0.4), vx = s.vx * c + s.vz * k, vz = s.vz * c - s.vx * k;
    const x = s.x + vx * dt, z = s.z + vz * dt, y = s.grounded ? s.y + this.track.heightAt(x, z) - this.track.heightAt(s.x, s.z) : s.y + s.vy * dt - 4.9 * dt * dt;
    const hs = Math.sin(a / 2), hc = Math.cos(a / 2);
    return { x, y, z, qx: hc * s.qx + hs * s.qz, qy: hc * s.qy + hs * s.qw, qz: hc * s.qz - hs * s.qx, qw: hc * s.qw - hs * s.qy, vx, vy: s.vy, vz };
  }
}
