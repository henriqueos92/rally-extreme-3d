import * as THREE from 'three';
import { fillet, MeshKit, sdBox, sdPoly, type Look, type P2 } from './meshKit';

/**
 * Fiat Uno Mille quadradinho, modelado por superfícies (sem arquivo externo).
 * Eixos: +z frente, +y cima, +x esquerda. Origem no chão, a meio entre-eixos. Medidas em metros,
 * a partir das dimensões públicas do carro: 3,69 × 1,55 × 1,45, entre-eixos 2,36.
 */
export const LADDER_PIVOT = new THREE.Vector3(0, 1.505, -0.55);
export const HEADLIGHTS: [number, number, number][] = [[0.52, 0.665, 1.83], [-0.52, 0.665, 1.83]];
export const EXHAUST: [number, number, number] = [-0.42, 0.27, -1.80];
export const COCKPIT_EYE: [number, number, number] = [0.34, 1.13, -0.30];
export const NUM_COLS = 8, NUM_ROWS = 4;

const BLACK: Look = { color: 0x0b0c0d, rough: 0.72 }, TRIM: Look = { color: 0x121416, rough: 0.58 }, STEEL: Look = { color: 0x8d9296, metal: 1, rough: 0.36 }, ALU: Look = { color: 0xc3c8cc, metal: 1, rough: 0.30 }, DARK: Look = { color: 0x050506, rough: 0.95 };
const CHROME: Look = { color: 0xe4e7ea, metal: 1, rough: 0.08 }, RUBBER: Look = { color: 0x0a0a0b, rough: 0.86 };

const AX = 1.1805, AY = 0.315, AR = 0.372;
// contorno lateral (z, y): frente -> capô -> teto -> tampa traseira
const TOP: [number, number, number?][] = [[1.80, 0.25], [1.835, 0.50, 0.05], [1.815, 0.752, 0.028], [1.752, 0.800, 0.07], [1.36, 0.900, 0.25], [0.955, 0.968, 0.04], [0.865, 0.985, 0.03], [0.235, 1.372, 0.10], [0.02, 1.418, 0.20], [-0.55, 1.442, 0.3], [-1.20, 1.430, 0.25], [-1.505, 1.402, 0.05], [-1.560, 1.350, 0.05], [-1.702, 0.985, 0.06], [-1.735, 0.78, 0.10], [-1.742, 0.50, 0.05], [-1.70, 0.25]];
const LINE = fillet(TOP, false), SIL: P2[] = [...LINE];
const cum = [0]; for (let i = 1; i < LINE.length; i++) cum.push(cum[i - 1] + Math.hypot(LINE[i][0] - LINE[i - 1][0], LINE[i][1] - LINE[i - 1][1]));
const SL = cum[cum.length - 1];
const at = (s: number): P2 => { s = Math.max(0, Math.min(SL - 1e-6, s)); let i = 0; while (cum[i + 1] < s) i++; const t = (s - cum[i]) / (cum[i + 1] - cum[i]); return [LINE[i][0] + (LINE[i + 1][0] - LINE[i][0]) * t, LINE[i][1] + (LINE[i + 1][1] - LINE[i][1]) * t]; };
const sNear = (z: number, y: number) => { let b = 0, d = 1e9; for (let i = 0; i < LINE.length; i++) { const e = Math.hypot(LINE[i][0] - z, LINE[i][1] - y); if (e < d) { d = e; b = i; } } return cum[b]; };
const S_WS0 = sNear(0.865, 0.985), S_WS1 = sNear(0.235, 1.372), S_HG0 = sNear(-1.560, 1.350), S_HG1 = sNear(-1.702, 0.985), S_HOOD = sNear(1.752, 0.80);
const dLine = (z: number, y: number) => { let d = 1e9; for (let i = 1; i < LINE.length; i++) { const a = LINE[i - 1], b = LINE[i], ex = b[0] - a[0], ey = b[1] - a[1], wx = z - a[0], wy = y - a[1], t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))), x = wx - ex * t, q = wy - ey * t, e = x * x + q * q; if (e < d) d = e; } return Math.sqrt(d); };
const ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Meia largura da carroceria. */
function W(z: number, y: number) {
  let w = 0.768; if (y < 0.55) w -= 0.05 * ((0.55 - y) / 0.3) ** 2; else w -= 0.010 * ((y - 0.55) / 0.4) ** 2;
  w -= ss(0.945, 0.995, y) * 0.012; if (y > 0.96) { const t = (y - 0.96) / 0.48; w -= 0.128 * t + 0.022 * t * t; }
  if (z > 0.85) w -= 0.078 * ((z - 0.85) / 1.0) ** 1.9; if (z < -0.95) w -= 0.052 * ((-0.95 - z) / 0.8) ** 2;
  for (const s of [AX, -AX]) { const d = Math.hypot(z - s, y - AY) - AR; if (d < 0.12) w += 0.024 * Math.exp(-((Math.max(0, d) / 0.045) ** 2)) * ss(0.2, 0.34, y); }
  w += 0.0055 * Math.exp(-(((y - 0.745) / 0.016) ** 2)) * ss(1.7, 1.4, Math.abs(z)); // vinco lateral
  return w;
}
const RND = 0.042;
const side = (z: number, y: number) => { const w = W(z, y), d0 = dLine(z, y); if (d0 > RND + 0.01) return w; const d = sdPoly(SIL, z, y) < 0 && y > 0.27 ? -d0 : d0; if (d < 0) return w - RND + d * 2.5; return d < RND ? w - RND + Math.sqrt(Math.max(0, RND * RND - (RND - d) ** 2)) : w; };

const WIN: P2[][] = [
  fillet([[0.700, 1.000, 0.03], [0.205, 1.322, 0.05], [-0.255, 1.352, 0.035], [-0.255, 0.985, 0.03], [0.68, 0.985, 0.015]]),
  fillet([[-0.330, 0.985, 0.03], [-0.330, 1.353, 0.035], [-0.905, 1.348, 0.04], [-1.020, 0.985, 0.04]]),
  fillet([[-1.105, 0.995, 0.03], [-1.000, 1.342, 0.04], [-1.390, 1.322, 0.05], [-1.505, 0.995, 0.05]]),
];
const winSd = (z: number, y: number) => Math.max(...WIN.map((w) => sdPoly(w, z, y)));
const archSd = (z: number, y: number) => Math.min(Math.hypot(z - AX, y - AY), Math.hypot(z + AX, y - AY)) - AR;

/** Abaulamento de capô, para-brisa, teto e tampa. */
function crown(s: number, z: number, y: number, k: number): P2 {
  const c = 1 - k * k; if (s < S_HOOD) return [c * 0.030, 0]; if (s < S_WS0) return [0, c * 0.016 + 0.006 * (ss(0.60, 0.66, Math.abs(k)) - ss(0.80, 0.86, Math.abs(k)))];
  if (s < S_WS1) { const e = ss(S_WS0, S_WS0 + 0.1, s) * ss(S_WS1 + 0.02, S_WS1 - 0.1, s); return [c * 0.045 * e, c * 0.02]; } if (s < S_HG0) return [0, c * 0.020 + (Math.abs(k) < 0.8 && z < -0.1 && z > -1.35 ? 0.0035 * (0.5 + 0.5 * Math.cos(k * 28)) : 0)]; return [-c * 0.030, 0.0 * y];
}
const strip = (s: number, k: number): number[] => { const [z, y] = at(s), h = W(z, y) - RND, [dz, dy] = crown(s, z, y, k); return [k * h, y + dy, z + dz]; };
const wsSd = (s: number, k: number) => { const m = (S_WS0 + S_WS1) / 2, h = (S_WS1 - S_WS0) / 2, w = 0.66 - 0.07 * ((s - m) / h); return sdBox(k * 0.66, s, 0, m + 0.008, w * 0.915, h - 0.045, 0.045); };
const hgSd = (s: number, k: number) => sdBox(k * 0.6, s, 0, (S_HG0 + S_HG1) / 2, 0.535, (S_HG1 - S_HG0) / 2 - 0.035, 0.05);
const lampSd = (s: number, k: number) => { const [z, y] = at(s); return s < S_HOOD ? Math.max(sdBox(Math.abs(k) * (W(z, y) - RND), y, 0.525, 0.663, 0.135, 0.074, 0.012), sdBox(k * W(z, y), y, 0, 0.663, 0.355, 0.052, 0.01)) : -1; };
const tailSd = (s: number, k: number) => { const [z, y] = at(s); return s > S_HG1 ? sdBox(Math.abs(k) * (W(z, y) - RND), y, 0.585, 0.795, 0.088, 0.135, 0.015) : -1; };

// atlas da pintura: três faixas (lado esquerdo, lado direito, topo)
export const uvSide = (z: number, y: number, left: boolean): P2 => { const u = (z + 1.95) / 3.9; return [left ? 1 - u : u, ((y - 0.2) / 1.3 + (left ? 2 : 1)) / 3]; };
export const uvTop = (s: number, k: number): P2 => [s / SL, ((1 - k) / 2) / 3];
export const TOP_MARKS = { SL, S_HOOD, S_WS0, S_WS1, S_HG0, S_HG1 };

export interface UnoGeometry { paint: THREE.BufferGeometry; trim: THREE.BufferGeometry; glass: THREE.BufferGeometry; number: THREE.BufferGeometry; wheel: THREE.BufferGeometry; ladder: THREE.BufferGeometry }

export function buildUno(lod: 0 | 1 | 2): UnoGeometry {
  const cell = [0.021, 0.052, 0.105][lod], paint = new MeshKit(), trim = new MeshKit(), glass = new MeshKit(), num = new MeshKit(), cy = [20, 12, 8][lod], hi = lod === 0;
  const P: Look = { color: 0xffffff, rough: 0.32 }, sNu = Math.round(3.66 / cell), sNv = Math.round(1.24 / cell);
  for (const left of [true, false]) {
    const g = left ? 1 : -1, f = (z: number, y: number) => [g * side(z, y), y, z];
    paint.sheet({ u: [-1.80, 1.86, sNu], v: [0.235, 1.46, sNv], f, flip: left, look: P, uv: (z, y) => uvSide(z, y, left), sdf: (z, y) => Math.min(sdPoly(SIL, z, y), -winSd(z, y), archSd(z, y), y - 0.262), lip: (p) => (Math.abs(archSd(p[2], p[1])) < 0.02 ? [-g * 0.05, 0, 0] : p[1] > 0.95 ? [-g * 0.022, 0, 0] : [-g * 0.012, 0, 0]) });
    // vidros laterais, com guarnição de borracha
    WIN.forEach((w, i) => { const zs = w.map((q) => q[0]), a = Math.min(...zs) - 0.01, b = Math.max(...zs) + 0.01, nn = Math.max(4, Math.round((b - a) / (cell * 2.4))); glass.sheet({ u: [a, b, nn], v: [0.97, 1.37, Math.max(4, Math.round(0.4 / (cell * 2.4)))], f: (z, y) => [g * (W(z, y) - 0.013), y, z], flip: left, look: { color: i === 2 ? 0x0c1012 : 0x11181a, rough: 0.04 }, sdf: (z, y) => sdPoly(w, z, y) + 0.004 }); });
    if (lod < 2) {
      trim.sheet({ u: [-1.52, 0.72, Math.round(2.2 / cell)], v: [0.965, 1.375, Math.round(0.41 / cell)], f: (z, y) => [g * (W(z, y) - 0.009), y, z], flip: left, look: { ...BLACK, rough: 0.6 }, sdf: (z, y) => { const d = winSd(z, y); return Math.min(d + 0.012, 0.016 - d); } });
      // friso lateral e caixa de ar
      trim.sheet({ u: [-0.775, 0.775, Math.round(1.55 / (cell * 2))], v: [-1, 1, 6], f: (z, t) => { const y = 0.603 + t * 0.030; return [g * (W(z, y) + 0.013 * Math.sqrt(Math.max(0, 1 - t ** 4))), y, z]; }, flip: left, look: TRIM });
      trim.sheet({ u: [-0.80, 0.80, 12], v: [0.215, 0.335, 4], f: (z, y) => [g * (W(z, y) + 0.004 - ss(0.27, 0.21, y) * 0.03), y, z], flip: left, look: TRIM });
      for (const z of [0.0 - 0.155, -0.80]) { trim.add(new THREE.BoxGeometry(0.018, 0.030, 0.135), TRIM, [g * (W(z, 0.885) + 0.004), 0.885, z]); trim.add(new THREE.BoxGeometry(0.004, 0.040, 0.150), DARK, [g * (W(z, 0.885) + 0.0005), 0.880, z]); }
      // repetidor lateral
      trim.add(new THREE.BoxGeometry(0.014, 0.026, 0.05), { color: 0xff7a12, rough: 0.2, emit: 0.15 }, [g * (W(0.80, 0.70) + 0.002), 0.70, 0.80]);
    }
    // alargadores de para-lama
    for (const s of [AX, -AX]) trim.sheet({ u: [-0.32, Math.PI + 0.32, [30, 16, 9][lod]], v: [0, 1, lod ? 3 : 5], f: (a, t) => { const r = AR - 0.004 + 0.048 * Math.sin(t * Math.PI * 0.5), z = s + Math.cos(a) * r, y = AY + Math.sin(a) * r; return [g * (W(z, Math.max(0.27, y)) + 0.030 * Math.cos(t * Math.PI * 0.5) ** 0.7 - 0.003), y, z]; }, flip: !left, look: TRIM });
    // caixas de roda
    for (const s of [AX, -AX]) trim.sheet({ u: [-0.3, Math.PI + 0.3, lod ? 8 : 16], v: [0.44, 0.745, 1], f: (a, x) => [g * x, AY + Math.sin(a) * (AR + 0.002), s + Math.cos(a) * (AR + 0.002)], flip: !left, look: DARK });
    for (const s of [AX, -AX]) trim.add(new THREE.CircleGeometry(AR + 0.004, lod ? 10 : 20, -0.3, Math.PI + 0.6), DARK, [g * 0.442, AY, s], [0, g * Math.PI / 2, 0]);
    // para-barros
    for (const s of [AX, -AX]) trim.add(new THREE.BoxGeometry(0.235, 0.27, 0.007), { color: 0xa81410, rough: 0.7 }, [g * 0.672, 0.255, s - 0.405], [0.10, 0, 0]);
    // retrovisores
    const mz = 0.585, my = 1.035, mx = W(mz, my);
    if (hi) { const sh = new THREE.SphereGeometry(0.5, 16, 12); trim.add(sh, TRIM, [g * (mx + 0.105), my + 0.012, mz], [0, 0, 0], [0.185, 0.125, 0.085]); trim.add(new THREE.BoxGeometry(0.07, 0.035, 0.05), TRIM, [g * (mx + 0.025), my - 0.018, mz]); trim.add(new THREE.PlaneGeometry(0.145, 0.088), { color: 0xdde4ea, metal: 1, rough: 0.03 }, [g * (mx + 0.105), my + 0.012, mz - 0.0435], [0, Math.PI, 0]); }
    else trim.add(new THREE.BoxGeometry(0.17, 0.11, 0.07), TRIM, [g * (mx + 0.10), my, mz]);
    if (hi) trim.sheet({ u: [-1.60, 0.78, 54], v: [0.38, 1.40, 26], f: (z, y) => [g * (Math.min(side(z, y), W(z, y) - 0.01) - 0.034), y, z], flip: !left, look: { color: 0x25282c, rough: 0.95 }, sdf: (z, y) => Math.min(sdPoly(SIL, z, y) - 0.02, -winSd(z, y), archSd(z, y) - 0.01) });
    // número na porta
    num.sheet({ u: [-0.60, -0.10, lod ? 4 : 10], v: [0.645, 0.945, lod ? 3 : 8], f: (z, y) => [g * (W(z + 0.36, y) + 0.0035), y, z + 0.36], flip: left, look: P, uv: (z, y) => [left ? 1 - (z + 0.60) / 0.5 : (z + 0.60) / 0.5, (y - 0.645) / 0.30] });
  }
  // casca central: frente, capô, teto e tampa
  const nS = Math.round(SL / cell), nK = Math.round(1.5 / (cell * 1.35));
  paint.sheet({ u: [0, SL, nS], v: [-1, 1, nK], f: strip, flip: true, look: P, uv: uvTop, sdf: (s, k) => Math.min(-wsSd(s, k), -hgSd(s, k), -lampSd(s, k), -tailSd(s, k)), lip: (_p, n) => n.map((x) => -x * 0.03) });
  const gs = Math.max(6, Math.round(0.8 / (cell * 2.6)));
  glass.sheet({ u: [S_WS0, S_WS1, gs], v: [-0.98, 0.98, gs + 4], f: (s, k) => { const p = strip(s, k); return [p[0], p[1] - 0.007, p[2] - 0.004]; }, flip: true, look: { color: 0x0d1416, rough: 0.03 }, sdf: (s, k) => wsSd(s, k) + 0.006 });
  glass.sheet({ u: [S_HG0, S_HG1, gs], v: [-0.98, 0.98, gs + 2], f: (s, k) => { const p = strip(s, k); return [p[0], p[1], p[2] + 0.008]; }, flip: true, look: { color: 0x0b1012, rough: 0.04 }, sdf: (s, k) => hgSd(s, k) + 0.006 });
  if (lod < 2) for (const [sd, a, b] of [[wsSd, S_WS0, S_WS1], [hgSd, S_HG0, S_HG1]] as const) trim.sheet({ u: [a - 0.02, b + 0.02, Math.round((b - a) / cell)], v: [-1, 1, nK], f: (s, k) => { const p = strip(s, k); return [p[0], p[1] - 0.002, p[2]]; }, flip: true, look: { ...BLACK, rough: 0.5 }, sdf: (s, k) => { const d = sd(s, k); return Math.min(d + 0.012, 0.024 - d); } });
  if (hi) trim.sheet({ u: [S_WS1 - 0.03, S_HG0 + 0.01, 24], v: [-0.97, 0.97, 14], f: (s, k) => { const p = strip(s, k); return [p[0], p[1] - 0.028, p[2]]; }, look: { color: 0x6d6f70, rough: 0.98 } });
  // para-choques envolventes
  for (const fr of [1, -1]) {
    const z0 = fr > 0 ? 1.892 : -1.795, path = fillet([[0.782, fr * 1.565], [0.772, z0 - fr * 0.05, 0.16], [0.40, z0 + fr * 0.012, 0.3], [-0.40, z0 + fr * 0.012, 0.3], [-0.772, z0 - fr * 0.05, 0.16], [-0.782, fr * 1.565]], false, hi ? 9 : 4);
    const prof: P2[] = fillet([[-0.05, 0.262], [0.000, 0.262, 0.012], [0.030, 0.315, 0.03], [0.040, 0.405, 0.02], [0.034, 0.412], [0.034, 0.424], [0.040, 0.431, 0.01], [0.034, 0.512, 0.02], [-0.02, 0.540], [-0.07, 0.542]], false, 3), pc = [0]; for (let i = 1; i < path.length; i++) pc.push(pc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const L = pc[pc.length - 1], pt = (s: number) => { s = Math.max(0, Math.min(L - 1e-6, s)); let i = 0; while (pc[i + 1] < s) i++; const t = (s - pc[i]) / (pc[i + 1] - pc[i]); return [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]; };
    trim.sheet({ u: [0, L, hi ? 64 : 22], v: [0, prof.length - 1, prof.length - 1], f: (s, v) => { const a = pt(s - 0.02), b = pt(s + 0.02), c = pt(s), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, i = Math.min(prof.length - 2, Math.max(0, Math.floor(v))), t = v - i, o = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t, y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * t; return [c[0] + (dz / l) * fr * o, y, c[1] - (dx / l) * fr * o]; }, flip: fr > 0, look: { color: 0x17191b, rough: 0.62 } });
  }
  // assoalho e protetor de cárter
  trim.add(new THREE.BoxGeometry(1.38, 0.03, 3.30), DARK, [0, 0.262, 0.03]); trim.add(new THREE.BoxGeometry(0.86, 0.012, 0.75), { ...ALU, rough: 0.5 }, [0, 0.225, 1.42], [-0.10, 0, 0]);
  // conjunto óptico
  for (const g of [1, -1]) {
    trim.add(new THREE.BoxGeometry(0.275, 0.150, 0.02), BLACK, [g * 0.525, 0.663, 1.755]);
    if (hi) { const r = new THREE.SphereGeometry(0.09, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.42); trim.add(r, { ...CHROME, emit: 0.6 }, [g * 0.505, 0.663, 1.735], [-Math.PI / 2, 0, 0], [1.05, 0.55, 0.72]); trim.add(new THREE.SphereGeometry(0.020, 10, 8), { color: 0xfff6e0, rough: 0.2, emit: 1 }, [g * 0.505, 0.663, 1.795]); }
    else trim.add(new THREE.PlaneGeometry(0.21, 0.125), { ...CHROME, emit: 1 }, [g * 0.505, 0.663, 1.80]);
    trim.add(new THREE.BoxGeometry(0.052, 0.140, 0.05), { color: 0xff7e18, rough: 0.12, emit: 0.10 }, [g * 0.638, 0.663, 1.795], [0, g * 0.18, 0]);
    glass.add(new THREE.PlaneGeometry(0.215, 0.146, 2, 2), { color: 0xaab4ba, rough: 0.06 }, [g * 0.500, 0.663, 1.826], [-0.06, g * 0.035, 0]);
    // lanternas traseiras em três gomos
    for (const [y, h, c, e] of [[0.862, 0.115, 0xb30b08, 2], [0.758, 0.072, 0xd96a10, 0.05], [0.692, 0.050, 0xcfd4d6, 0.02]] as const) { trim.add(new THREE.BoxGeometry(0.168, h, 0.05), { color: c, rough: 0.10, emit: e }, [g * 0.585, y, -1.722 - (y < 0.8 ? 0.006 : 0)], [0.045, 0, 0]); }
    // faróis auxiliares
    if (lod < 2) for (const x of [0.20, 0.50]) { trim.add(new THREE.CylinderGeometry(0.082, 0.055, 0.075, cy), BLACK, [g * x, 0.545, 1.965], [Math.PI / 2, 0, 0]); trim.add(new THREE.CylinderGeometry(0.0835, 0.0835, 0.012, cy), CHROME, [g * x, 0.545, 2.000], [Math.PI / 2, 0, 0]); trim.add(new THREE.CircleGeometry(0.076, cy), { color: 0xf3f0e2, rough: 0.12, emit: 1.2 }, [g * x, 0.545, 2.0075]); }
    if (hi) trim.tube([[g * 0.60, 0.47, 1.90], [g * 0.60, 0.545, 1.93]], 0.010, BLACK);
  }
  if (lod < 2) { trim.tube([[-0.62, 0.485, 1.945], [0.62, 0.485, 1.945]], 0.014, BLACK); }
  // grade
  trim.add(new THREE.BoxGeometry(0.72, 0.115, 0.02), DARK, [0, 0.663, 1.765]);
  if (lod < 2) { for (let i = 0; i < 6; i++) trim.add(new THREE.BoxGeometry(0.705, 0.0085, 0.030), { color: 0x1a1c1e, rough: 0.5 }, [0, 0.620 + i * 0.0172, 1.828]); for (let i = 0; i < 5; i++) trim.add(new THREE.BoxGeometry(0.0085, 0.040, 0.012), CHROME, [-0.034 + i * 0.017, 0.665, 1.850], [0, 0, -0.32]); }
  // placas
  for (const [y, z, r] of [[0.345, 1.946, 0], [0.62, -1.783, Math.PI]] as const) { trim.add(new THREE.BoxGeometry(0.40, 0.13, 0.008), { color: 0xb9bdbf, rough: 0.45, metal: 0.2 }, [0, y, z], [0, r, 0]); if (hi) { const w = z > 0 ? 1 : -1; for (let i = 0; i < 7; i++) trim.add(new THREE.BoxGeometry(0.026, 0.058, 0.004), { color: 0x16181a, rough: 0.6 }, [(i - 3) * 0.047 + (i > 2 ? 0.012 : -0.012), y - 0.008, z + w * 0.005]); } }
  if (lod < 2) {
    // limpadores
    for (const x of [0.10, -0.46]) { trim.tube([[x, 0.990, 0.895], [x + 0.13, 1.055, 0.800], [x + 0.40, 1.080, 0.745]], 0.0065, BLACK, 5); trim.tube([[x + 0.10, 1.030, 0.825], [x + 0.53, 1.095, 0.712]], 0.0075, RUBBER, 4); }
    trim.tube([[0.02, 0.955, -1.755], [0.05, 1.05, -1.735], [0.30, 1.10, -1.715]], 0.0065, BLACK, 5);
    // escapamento, engate de reboque, antena
    trim.tube([[-0.42, 0.275, -1.45], [-0.42, 0.275, -1.86]], 0.029, STEEL, cy); trim.add(new THREE.CircleGeometry(0.024, cy), DARK, [-0.42, 0.275, -1.862], [0, Math.PI, 0]); trim.add(new THREE.CylinderGeometry(0.09, 0.09, 0.46, cy), { ...STEEL, rough: 0.6 }, [-0.42, 0.30, -1.36], [0, 0, Math.PI / 2], [0.8, 1, 1.3]);
    trim.add(new THREE.TorusGeometry(0.034, 0.010, 6, 14), { color: 0xc81e14, rough: 0.5 }, [0.30, 0.300, 1.945], [0, 0.5, 0]); trim.add(new THREE.TorusGeometry(0.034, 0.010, 6, 14), { color: 0xc81e14, rough: 0.5 }, [0.32, 0.300, -1.85], [0, 0.5, 0]);
    trim.tube([[-0.30, 1.405, 0.14], [-0.30, 1.62, -0.24]], 0.003, BLACK, 4);
  }
  // suporte de teto: travessas, pés e grampos
  for (const z of [-0.08, -1.12]) { trim.tube([[-0.60, 1.490, z], [0.60, 1.490, z]], 0.016, { color: 0x23262a, rough: 0.45, metal: 0.6 }, 8); for (const g of [1, -1]) { trim.add(new THREE.BoxGeometry(0.035, 0.085, 0.07), BLACK, [g * 0.595, 1.450, z], [0, 0, g * 0.25]); } }
  // interior
  const CL: Look = { color: 0x3c4148, rough: 0.92 };
  trim.add(new THREE.BoxGeometry(1.34, 0.02, 1.9), { color: 0x2a2d31, rough: 0.95 }, [0, 0.36, -0.42]);
  if (lod < 2) {
    trim.sheet({ u: [-0.70, 0.70, 20], v: [0, 1, 8], f: (x, t) => { const a = t * Math.PI * 0.62; return [x, 0.955 - (1 - Math.cos(a)) * 0.16 + (x > 0.12 && x < 0.56 ? 0.030 * Math.sin(t * Math.PI) : 0), 0.80 - Math.sin(a) * 0.32]; }, look: { color: 0x43484f, rough: 0.85 } });
    trim.add(new THREE.BoxGeometry(1.36, 0.36, 0.05), { color: 0x34383e, rough: 0.9 }, [0, 0.66, 0.62]); trim.add(new THREE.PlaneGeometry(0.34, 0.115), { color: 0x050607, rough: 0.4 }, [0.34, 0.905, 0.468], [-0.45, Math.PI, 0]);
    for (const x of [0.26, 0.42]) { trim.add(new THREE.RingGeometry(0.043, 0.047, 24), { color: 0xd8dcdf, rough: 0.5, emit: 0.25 }, [x, 0.907, 0.464], [-0.45, Math.PI, 0]); for (let k = 0; k < 9; k++) { const a = -2.1 + k * 0.525; trim.add(new THREE.BoxGeometry(0.003, 0.010, 0.002), { color: 0xe8ecef, emit: 0.35 }, [x - Math.sin(a) * 0.036, 0.907 + Math.cos(a) * 0.036 * 0.9, 0.463 + Math.cos(a) * 0.017], [-0.45, 0, a]); } trim.add(new THREE.BoxGeometry(0.004, 0.034, 0.003), { color: 0xff3a1a, emit: 0.6 }, [x + 0.012, 0.915, 0.458], [-0.45, 0, -0.7]); }
    for (const g of [1, -1]) {
      const x = g * 0.34; trim.add(new THREE.BoxGeometry(0.44, 0.12, 0.46), CL, [x, 0.52, -0.42], [-0.12, 0, 0]);
      trim.sheet({ u: [-0.24, 0.24, 10], v: [0, 1, 12], f: (u, t) => { const w = t > 0.72 ? 1 - ((t - 0.72) / 0.28) ** 2 * 0.45 : 1; return [x + u * w, 0.55 + t * 0.70, -0.66 - t * 0.20 + (u / 0.24) ** 2 * (t < 0.72 ? 0.10 : 0.05)]; }, look: { color: g > 0 ? 0x3a3f46 : 0x3a3f46, rough: 0.9 }, flip: false }); trim.add(new THREE.BoxGeometry(0.42, 0.62, 0.03), { color: 0x26292d, rough: 0.6 }, [x, 0.86, -0.785], [0.28, 0, 0]);
      for (const h of [0.08, -0.08]) trim.tube([[x + h, 1.13, -0.79], [x + h * 1.1, 0.86, -0.615], [x + h * 1.4, 0.58, -0.45]], 0.011, { color: 0xb3150f, rough: 0.7 }, 4);
    }
    // gaiola de proteção
    const CG: Look = { color: 0xb8bcc0, rough: 0.4, metal: 0.3 }, r = 0.019;
    for (const g of [1, -1]) { trim.tube([[g * 0.64, 0.40, 0.60], [g * 0.645, 0.95, 0.68], [g * 0.555, 1.345, 0.14], [g * 0.55, 1.375, -0.86], [g * 0.66, 0.90, -0.90], [g * 0.66, 0.38, -0.90]], r, CG, 8, false); trim.tube([[g * 0.55, 1.37, -0.86], [g * 0.52, 0.62, -1.48]], r, CG, 8); trim.tube([[g * 0.655, 0.50, -0.86], [g * 0.655, 0.80, 0.60]], r * 0.8, CG, 6); }
    trim.tube([[0.55, 1.375, -0.86], [-0.55, 1.375, -0.86]], r, CG, 8); trim.tube([[0.555, 1.345, 0.14], [-0.555, 1.345, 0.14]], r, CG, 8); trim.tube([[0.54, 1.35, -0.87], [-0.64, 0.45, -0.90]], r, CG, 8);
    // piloto e navegador
    for (const g of [1, -1]) {
      const x = g * 0.34, suit: Look = { color: g > 0 ? 0x1d3f86 : 0x7c1a16, rough: 0.9 };
      trim.add(new THREE.CapsuleGeometry(0.155, 0.27, 5, 12), suit, [x, 0.80, -0.56], [-0.22, 0, 0], [1.12, 1, 0.78]); trim.add(new THREE.SphereGeometry(0.136, 18, 14), { color: g > 0 ? 0xf0f2f3 : 0xe9b714, rough: 0.18 }, [x, 1.185, -0.52], [0, 0, 0], [0.95, 1.05, 1.12]); trim.add(new THREE.SphereGeometry(0.1375, 16, 8, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.36, Math.PI * 0.24), { color: 0x060708, rough: 0.05 }, [x, 1.185, -0.517], [0, 0, 0], [0.96, 1.06, 1.13]); trim.add(new THREE.BoxGeometry(0.13, 0.05, 0.09), { color: 0xe8eaeb, rough: 0.3 }, [x, 1.10, -0.40]);
      for (const h of [1, -1]) { trim.tube(g > 0 ? [[x + h * 0.17, 0.97, -0.54], [x + h * 0.24, 0.80, -0.28], [x + h * 0.15, 0.89, 0.06]] : [[x + h * 0.17, 0.97, -0.54], [x + h * 0.22, 0.74, -0.38], [x + h * 0.08, 0.72, -0.16]], 0.044, suit, 8, true); trim.add(new THREE.SphereGeometry(0.044, 8, 6), { color: 0x2c2f34, rough: 0.8 }, g > 0 ? [x + h * 0.15, 0.895, 0.075] : [x + h * 0.08, 0.725, -0.15]); trim.tube([[x + h * 0.09, 0.62, -0.40], [x + h * 0.10, 0.66, 0.02], [x + h * 0.10, 0.42, 0.34]], 0.066, suit, 8, true); }
    }
    trim.add(new THREE.BoxGeometry(0.21, 0.28, 0.02), { color: 0xe9e6da, rough: 0.9 }, [-0.34, 0.74, -0.13], [-0.8, 0, 0]);
    // volante
    trim.add(new THREE.TorusGeometry(0.165, 0.014, 8, 28), { color: 0x3a3d42, rough: 0.6 }, [0.34, 0.905, 0.115], [-0.38, 0, 0]); for (const a of [0, 2.09, 4.19]) trim.add(new THREE.BoxGeometry(0.022, 0.155, 0.006), { color: 0x80868c, metal: 0.8, rough: 0.4 }, [0.34 + Math.sin(a) * -0.08, 0.905 - Math.cos(a) * 0.074, 0.115 + Math.cos(a) * 0.030], [-0.38, 0, a]); trim.tube([[0.34, 0.905, 0.115], [0.34, 0.80, 0.42]], 0.022, BLACK, 8);
    trim.add(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 14), { color: 0xc4a01a, rough: 0.5 }, [0.34, 0.907, 0.105], [Math.PI / 2 - 0.38, 0, 0]); trim.tube([[0.02, 0.38, -0.02], [0.04, 0.70, -0.06]], 0.010, STEEL, 6); trim.add(new THREE.SphereGeometry(0.026, 10, 8), BLACK, [0.04, 0.715, -0.06]);
  }
  return { paint: paint.build(), trim: trim.build(), glass: glass.build(), number: num.build(), wheel: buildWheel(lod), ladder: buildLadder(lod) };
}

/** Roda na origem, face externa em +x. */
function buildWheel(lod: number) {
  const k = new MeshKit(), R = 0.295, n = [44, 22, 12][lod], prof: P2[] = [[0.182, -0.080], [0.200, -0.096], [0.245, -0.101], [0.279, -0.090], [0.292, -0.074], [R, -0.040], [R, 0.040], [0.292, 0.074], [0.279, 0.090], [0.245, 0.101], [0.200, 0.096], [0.182, 0.080]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, x]) => new THREE.Vector2(r, x)), n); k.add(lathe, { color: 0x0c0c0d, rough: 0.9 }, [0, 0, 0], [0, 0, -Math.PI / 2]);
  if (lod < 2) { // blocos da banda e cravos
    const b = new THREE.BoxGeometry(0.052, 0.013, 0.026), N = lod ? 26 : 40;
    for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = ((i + (j % 2) * 0.5) / N) * Math.PI * 2, x = (j - 1) * 0.062; k.add(b, { color: 0x0d0d0e, rough: 0.92 }, [x, Math.cos(a) * (R + 0.002 - Math.abs(j - 1) * 0.004), Math.sin(a) * (R + 0.002 - Math.abs(j - 1) * 0.004)], [a, 0, 0]); if (!lod && (i + j) % 3 === 0) k.add(new THREE.BoxGeometry(0.006, 0.006, 0.006), STEEL, [x, Math.cos(a) * (R + 0.010), Math.sin(a) * (R + 0.010)], [a, 0, 0]); }
    // letras brancas no flanco
    for (let i = 0; i < (lod ? 0 : 14); i++) { const a = (i / 14) * Math.PI * 2; if (i % 7 < 5) k.add(new THREE.BoxGeometry(0.002, 0.020, 0.016), { color: 0xd8d8d4, rough: 0.8 }, [0.1005, Math.cos(a) * 0.238, Math.sin(a) * 0.238], [a, 0, 0]); }
  }
  const RIM: Look = { color: 0xe6e8ea, rough: 0.28, metal: 0.15 };
  k.add(new THREE.LatheGeometry([[0.186, 0.088], [0.178, 0.090], [0.170, 0.070], [0.160, 0.030], [0.158, -0.085]].map(([r, x]) => new THREE.Vector2(r, x)), n), RIM, [0, 0, 0], [0, 0, -Math.PI / 2]); k.add(new THREE.LatheGeometry([[0.158, -0.085], [0.160, 0.030], [0.170, 0.070]].map(([r, x]) => new THREE.Vector2(r, x)), n), RIM, [0, 0, 0], [0, 0, -Math.PI / 2]);
  if (lod < 2) {
    const s = new THREE.Shape(); s.absarc(0, 0, 0.165, 0, Math.PI * 2, false); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, h = new THREE.Path(), q = 0.115; const pts: P2[] = [[0.080, -0.13], [0.150, -0.235], [0.150, 0.235], [0.080, 0.13]]; pts.forEach(([r, w], j) => { const x = Math.cos(a + w * (r < q ? 1.35 : 1)) * r, y = Math.sin(a + w * (r < q ? 1.35 : 1)) * r; j ? h.lineTo(x, y) : h.moveTo(x, y); }); h.closePath(); s.holes.push(h); }
    k.add(new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: !lod, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: n }), RIM, [0.028, 0, 0], [0, Math.PI / 2, 0]);
    k.add(new THREE.CylinderGeometry(0.034, 0.040, 0.03, 16), { color: 0x1a1c1e, rough: 0.5 }, [0.056, 0, 0], [0, 0, -Math.PI / 2]); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; k.add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.022, 6), STEEL, [0.054, Math.cos(a) * 0.054, Math.sin(a) * 0.054], [0, 0, -Math.PI / 2]); }
    k.add(new THREE.CylinderGeometry(0.128, 0.128, 0.014, n), { color: 0x6c6f72, metal: 1, rough: 0.34 }, [-0.02, 0, 0], [0, 0, Math.PI / 2]);
  } else k.add(new THREE.CircleGeometry(0.165, n), RIM, [0.03, 0, 0], [0, Math.PI / 2, 0]);
  k.add(new THREE.CylinderGeometry(0.158, 0.158, 0.004, n), DARK, [-0.082, 0, 0], [0, 0, Math.PI / 2]);
  return k.build();
}

/** Escada extensível de alumínio; origem no apoio (LADDER_PIVOT). */
function buildLadder(lod: number) {
  const k = new MeshKit(), L = 3.05;
  for (const [y, w, z0, len] of [[0.032, 0.21, 0.10, L], [0.092, 0.178, -0.02, L - 0.12]] as const) {
    for (const g of [1, -1]) { // perfil em U
      k.add(new THREE.BoxGeometry(0.004, 0.056, len), ALU, [g * w, y, z0]); if (lod < 2) for (const h of [1, -1]) k.add(new THREE.BoxGeometry(0.024, 0.004, len), ALU, [g * (w - 0.010), y + h * 0.027, z0]);
      for (const e of [1, -1]) k.add(new THREE.BoxGeometry(0.030, 0.062, 0.05), { color: e > 0 ? 0x101112 : 0x101112, rough: 0.8 }, [g * (w - 0.008), y, z0 + (e * len) / 2]);
    }
    const n = 10; for (let i = 0; i < n; i++) k.add(new THREE.CylinderGeometry(0.0145, 0.0145, w * 2, lod ? 6 : 10), { ...ALU, rough: 0.42 }, [0, y, z0 - len / 2 + 0.16 + (i * (len - 0.32)) / (n - 1)], [0, 0, Math.PI / 2]);
  }
  for (const z of [0.47, -0.57]) { const o: Look = { color: 0xe2560c, rough: 0.8 }; k.tube([[-0.30, -0.012, z], [-0.222, 0.066, z], [-0.19, 0.126, z], [0.19, 0.126, z], [0.222, 0.066, z], [0.30, -0.012, z]], 0.007, o, 5); k.add(new THREE.BoxGeometry(0.055, 0.018, 0.045), STEEL, [0.10, 0.130, z]); }
  // pano vermelho regulamentar na ponta
  k.sheet({ u: [0, 0.30, lod ? 3 : 9], v: [-0.11, 0.11, lod ? 2 : 6], f: (u, v) => [v + Math.sin(u * 16) * 0.018, 0.02 - u * 0.85, -L / 2 + 0.07 - Math.sin(u * 13 + v * 9) * 0.026 - u * 0.25], look: { color: 0xc4120e, rough: 0.9 } }); k.sheet({ u: [0, 0.30, lod ? 3 : 9], v: [-0.11, 0.11, lod ? 2 : 6], f: (u, v) => [v + Math.sin(u * 16) * 0.018, 0.02 - u * 0.85, -L / 2 + 0.069 - Math.sin(u * 13 + v * 9) * 0.026 - u * 0.25], flip: true, look: { color: 0xa81010, rough: 0.9 } });
  return k.build();
}
