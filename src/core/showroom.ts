import type { Track } from '../../shared/track';
import type { Stage } from '../environments/presentation';
import { h } from '../ui/dom';

/** Ângulo em volta do carro (0 = de frente), elevação, distância, ponto de mira no carro (x esquerda, y, z frente) e abertura. */
interface View { a: number; e: number; r: number; x: number; y: number; z: number; fov: number }
const D = Math.PI / 180, FULL = { x: 0, y: 0.70, z: 0, fov: 34 };
export const VIEWS: [string, string, View][] = [
  ['tres', 'Três quartos', { a: 36 * D, e: 9 * D, r: 6.9, ...FULL }], ['frente', 'Frente', { a: 0, e: 4 * D, r: 6.6, ...FULL }], ['lado', 'Lado', { a: 90 * D, e: 4 * D, r: 7.4, ...FULL }], ['traseira', 'Traseira', { a: 180 * D, e: 5 * D, r: 6.6, ...FULL }],
  ['farol', 'Farol', { a: 24 * D, e: 8 * D, r: 2.1, x: 0.50, y: 0.66, z: 1.62, fov: 32 }], ['roda', 'Roda', { a: 62 * D, e: 3 * D, r: 1.9, x: 0.72, y: 0.36, z: 1.16, fov: 30 }], ['lanterna', 'Lanterna', { a: 152 * D, e: 8 * D, r: 2.3, x: 0.46, y: 0.78, z: -1.55, fov: 32 }], ['interior', 'Interior', { a: 48 * D, e: 20 * D, r: 2.35, x: 0.22, y: 1.00, z: 0.0, fov: 32 }], ['escada', 'Escada', { a: 140 * D, e: 27 * D, r: 3.6, x: 0, y: 1.50, z: -0.25, fov: 36 }],
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Garagem: gira a câmera em volta do carro parado na pista escolhida.
 * Botões levam a ângulos prontos; arrastar gira, a roda do mouse ou a pinça aproxima.
 */
export class Showroom {
  readonly el: HTMLElement; private want: View = { ...VIEWS[0][2] }; private cur: View | null = null; private spin = true; private free = false; private on = false; private ptr = new Map<number, [number, number]>(); private pinch = 0; private btns = new Map<string, HTMLButtonElement>();
  constructor(canvas: HTMLElement, click: () => void) {
    const b = (id: string, t: string, f: () => void) => { const e = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { click(); f(); } }, t) as HTMLButtonElement; this.btns.set(id, e); return e; };
    this.el = h('div', { class: 'views', role: 'group', 'aria-label': 'Ângulos do carro', hidden: true }, VIEWS.map(([id, t, v]) => b(id, t, () => this.go(id, v))), b('girar', 'Girar', () => { this.spin = !this.spin; this.free = true; if (this.spin && this.want.r < 5) this.want = { ...VIEWS[0][2], a: this.want.a }; this.mark(''); }));
    canvas.after(this.el); canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => { if (!this.idle) return; this.ptr.set(e.pointerId, [e.clientX, e.clientY]); try { canvas.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } this.pinch = 0; });
    canvas.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p || !this.idle) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
      if (this.ptr.size > 1) { const [q, s] = [...this.ptr.values()], l = Math.hypot(q[0] - s[0], q[1] - s[1]); if (this.pinch) this.zoom(this.pinch / Math.max(1, l)); this.pinch = l; return; }
      if (!this.free && Math.abs(dx) + Math.abs(dy) < 1) return; this.free = true; this.spin = false; this.want.a -= dx * 0.008; this.want.e = clamp(this.want.e + dy * 0.005, -2 * D, 62 * D); this.mark('');
    });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { this.ptr.delete((e as PointerEvent).pointerId); this.pinch = 0; });
    canvas.addEventListener('wheel', (e) => { if (!this.idle) return; e.preventDefault(); this.free = true; this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0012)); }, { passive: false });
  }
  /** A prévia está na tela (menus ou sala). */ idle = false; /** Proporção da parte livre da tela: estreita, a câmera recua para o carro caber. */ aspect = 1.6;
  private zoom(k: number) { this.want.r = clamp(this.want.r * k, 1.6, 9.5); }
  private go(id: string, v: View) { this.want = { ...v }; this.spin = false; this.free = true; this.mark(id); }
  private mark(id: string) { for (const [k, b] of this.btns) b.setAttribute('aria-pressed', String(k === 'girar' ? this.spin : k === id)); }
  /** `garage`: tela do carro, com os botões. Fora dela a prévia mantém o enquadramento da pista até alguém arrastar. */
  screen(idle: boolean, garage: boolean) {
    this.idle = idle; const on = idle && garage; if (on !== this.on) { this.on = on; this.el.hidden = !on; this.want = { ...VIEWS[0][2] }; this.spin = on; this.free = false; this.mark(on ? 'tres' : ''); if (!on) this.cur = null; } if (!idle) { this.free = false; this.cur = null; this.ptr.clear(); }
  }
  /** Câmera deste quadro, ou null quando vale a composição da pista. */
  stage(st: Stage, t: Track, dt: number): Stage | null {
    if (!this.on && !this.free) { this.cur = null; return null; }
    if (!this.cur) { const dx = st.cam.x - st.x, dz = st.cam.z - st.z, a = Math.atan2(dx, dz) - st.yaw, r = Math.hypot(dx, dz) / Math.max(1, 1.18 / this.aspect), c: View = { a, e: Math.atan2(st.cam.y - st.look.y, r), r, x: 0, y: st.look.y - st.y, z: 0, fov: st.fov }; this.cur = c; if (!this.on) { this.want = { ...c, a: this.want.a - VIEWS[0][2].a + a, y: 0.75 }; } }
    if (this.spin && !this.ptr.size) this.want.a += dt * 0.28; const c = this.cur, w = this.want, k = 1 - Math.exp(-dt * 5.5), da = w.a - c.a; c.a += (Math.abs(da) > 6 ? Math.atan2(Math.sin(da), Math.cos(da)) : da) * k; for (const q of ['e', 'r', 'x', 'y', 'z', 'fov'] as const) c[q] += (w[q] - c[q]) * k;
    // ponto de mira acompanha o lado visto: os detalhes existem dos dois lados do carro
    const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw), sx = Math.sin(c.a) < -0.05 && Math.abs(c.x) > 0.05 ? -1 : 1, x = c.x * sx, lx = st.x + x * cy + c.z * sy, lz = st.z - x * sy + c.z * cy, ly = st.y + c.y, a = st.yaw + c.a, tight = Math.max(1, 1.18 / this.aspect), R = c.r * (c.r > 4.5 ? tight : Math.sqrt(tight)), ch = Math.cos(c.e) * R, px = lx + Math.sin(a) * ch, pz = lz + Math.cos(a) * ch;
    return { ...st, cam: { x: px, y: Math.max(t.heightAt(px, pz) + 0.22, ly + Math.sin(c.e) * R), z: pz }, look: { x: lx, y: ly, z: lz }, fov: c.fov };
  }
}
