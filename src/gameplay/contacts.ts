import { crushProbe } from '../../shared/contact';
import type { CarView } from './session';

export interface Touch { a: CarView; b: CarView; x: number; y: number; z: number; nx: number; nz: number; /** Deslizamento entre as latarias e batida nova (m/s). */ slide: number; hit: number }

/** Acha onde os carros se encostam a partir das poses: serve igual para corrida local, rede e replay. */
export class Contacts {
  list: Touch[] = []; private pairs = new Map<number, { t: number; close: number }>();
  update(cars: CarView[], cam: { x: number; z: number }, dt: number) {
    this.list.length = 0; if (dt <= 0) return this.list; const near = cars.filter((c) => !c.ghost && Math.abs(c.x - cam.x) < 95 && Math.abs(c.z - cam.z) < 95);
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const a = near[i], b = near[j]; if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5) continue;
      const key = Math.min(a.id, b.id) * 1000 + Math.max(a.id, b.id); let s = this.pairs.get(key); if (!s) this.pairs.set(key, (s = { t: 9, close: 0 })); s.t += dt;
      const q = crushProbe(a, b, 0.05); if (!q) { const d = Math.hypot(a.x - b.x, a.z - b.z) || 1; s.close = Math.max(0, -((a.vx - b.vx) * (a.x - b.x) + (a.vz - b.vz) * (a.z - b.z)) / d); continue; }
      const rx = a.vx - b.vx, rz = a.vz - b.vz, vn = rx * q.nx + rz * q.nz, fresh = s.t > 0.22, hit = fresh ? Math.max(-vn, Math.min(s.close, 25) * 0.7) : 0; s.t = 0;
      this.list.push({ a, b, x: q.x, y: (a.y + b.y) / 2 + 0.55, z: q.z, nx: q.nx, nz: q.nz, slide: Math.hypot(rx - vn * q.nx, rz - vn * q.nz), hit });
    }
    return this.list;
  }
  clear() { this.pairs.clear(); }
}
