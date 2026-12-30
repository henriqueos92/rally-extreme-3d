import type { Track } from '../../shared/track';
import { CarView, deriveWheels } from '../gameplay/session';

const F = 17, RATE = 20;
/** Gravação circular das poses (20 Hz) dos últimos `seconds` segundos. */
export class Recorder {
  private buf: Float32Array; private cap: number; private head = 0; private n = 0; private acc = 0; private ids: number[] = [];
  constructor(private maxCars: number, seconds = 75) { this.cap = seconds * RATE; this.buf = new Float32Array(this.cap * maxCars * F); }
  clear() { this.head = this.n = 0; this.ids = []; }
  get duration() { return Math.max(0, (this.n - 1) / RATE); }
  record(cars: Map<number, CarView>, dt: number) {
    this.acc += dt; if (this.acc < 1 / RATE) return; this.acc %= 1 / RATE;
    for (const id of cars.keys()) if (!this.ids.includes(id) && this.ids.length < this.maxCars) this.ids.push(id);
    const o = this.head * this.maxCars * F; this.buf.fill(NaN, o, o + this.maxCars * F);
    this.ids.forEach((id, i) => { const c = cars.get(id); if (!c) return; this.buf.set([c.x, c.y, c.z, c.qx, c.qy, c.qz, c.qw, c.vx, c.vy, c.vz, c.steer, c.omega[2], c.omega[0], c.slip, c.rpm, (c.braking ? 1 : 0) + (c.throttle ? 2 : 0), c.gear], o + i * F); });
    this.head = (this.head + 1) % this.cap; this.n = Math.min(this.n + 1, this.cap);
  }
  /** Aplica o quadro em `t` (s) às vistas; interpola posição e rotação. */
  sample(t: number, out: Map<number, CarView>, dt: number, track: Track) {
    const f = Math.max(0, Math.min(this.n - 1.001, t * RATE)), i = Math.floor(f), k = f - i, at = (j: number) => ((this.head - this.n + j + this.cap * 2) % this.cap) * this.maxCars * F, A = at(i), B = at(i + 1), b = this.buf;
    this.ids.forEach((id, q) => {
      const c = out.get(id); if (!c) return; const a = A + q * F, e = B + q * F; if (Number.isNaN(b[a]) || Number.isNaN(b[e])) return;
      const far = Math.hypot(b[e] - b[a], b[e + 2] - b[a + 2]) > 6 ? 0 : k, L = (j: number) => b[a + j] + (b[e + j] - b[a + j]) * far, s = b[a + 3] * b[e + 3] + b[a + 4] * b[e + 4] + b[a + 5] * b[e + 5] + b[a + 6] * b[e + 6] < 0 ? -1 : 1;
      // Hermite na posição: 20 Hz sem ondulação visível
      const h = 1 / RATE, u = far, u2 = u * u, u3 = u2 * u, H = (j: number) => (2 * u3 - 3 * u2 + 1) * b[a + j] + (u3 - 2 * u2 + u) * h * b[a + 7 + j] + (3 * u2 - 2 * u3) * b[e + j] + (u3 - u2) * h * b[e + 7 + j];
      c.x = H(0); c.y = H(1); c.z = H(2); let x = b[a + 3] + (b[e + 3] * s - b[a + 3]) * far, y = b[a + 4] + (b[e + 4] * s - b[a + 4]) * far, z = b[a + 5] + (b[e + 5] * s - b[a + 5]) * far, w = b[a + 6] + (b[e + 6] * s - b[a + 6]) * far; const l = 1 / Math.hypot(x, y, z, w); c.qx = x * l; c.qy = y * l; c.qz = z * l; c.qw = w * l;
      c.vx = L(7); c.vy = L(8); c.vz = L(9); c.steer = L(10); c.slip = L(13); c.rpm = L(14); const fl = b[a + 15]; c.braking = (fl & 1) > 0; c.throttle = (fl & 2) > 0; c.gear = b[a + 16]; c.grounded = true;
      for (let m = 0; m < 4; m++) { c.omega[m] = L(m < 2 ? 12 : 11); c.spin[m] = (c.spin[m] + c.omega[m] * dt) % (Math.PI * 2); } deriveWheels(c, track); c.grounded = c.contact.some(Boolean);
    });
  }
  views(from: Map<number, CarView>) { const m = new Map<number, CarView>(); for (const id of this.ids) { const c = from.get(id); if (c) m.set(id, new CarView(id, c.name, c.color, c.spec)); } return m; }
}
