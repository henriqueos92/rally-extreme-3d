import { fillet, sdBox, sdPoly, type P2 } from './meshKit';

/**
 * Forma da carroceria do Uno Mille Fire de cinco portas: perfil lateral, larguras, cantos e linhas de corte.
 * Medidas públicas do carro: 3,69 × 1,55 × 1,45 m, entre-eixos 2,36. Eixos: +z frente, +y cima, +x esquerda.
 * Tudo que é painel, vidro, borracha ou lente nasce destas funções, por isso as peças casam nas emendas.
 */
export const AX = 1.1805, AY = 0.305, AR = 0.350;
// perfil (z, y): frente, capô, para-brisa, teto, vidro traseiro, tampa
const TOP: [number, number, number?][] = [[1.752, 0.25], [1.768, 0.52, 0.03], [1.742, 0.768, 0.02], [1.715, 0.794, 0.05], [1.34, 0.893, 0.3], [0.955, 0.962, 0.04], [0.865, 0.985, 0.03], [0.235, 1.376, 0.10], [0.02, 1.420, 0.20], [-0.55, 1.444, 0.3], [-1.20, 1.432, 0.25], [-1.500, 1.404, 0.05], [-1.552, 1.360, 0.05], [-1.712, 0.955, 0.06], [-1.750, 0.80, 0.10], [-1.762, 0.55, 0.05], [-1.74, 0.25]];
export const LINE = fillet(TOP, false), SIL: P2[] = [...LINE];
const cum = [0]; for (let i = 1; i < LINE.length; i++) cum.push(cum[i - 1] + Math.hypot(LINE[i][0] - LINE[i - 1][0], LINE[i][1] - LINE[i - 1][1]));
export const SL = cum[cum.length - 1];
export const at = (s: number): P2 => { s = Math.max(0, Math.min(SL - 1e-6, s)); let i = 0; while (cum[i + 1] < s) i++; const t = (s - cum[i]) / (cum[i + 1] - cum[i]); return [LINE[i][0] + (LINE[i + 1][0] - LINE[i][0]) * t, LINE[i][1] + (LINE[i + 1][1] - LINE[i][1]) * t]; };
export const sNear = (z: number, y: number) => { let b = 0, d = 1e9; for (let i = 0; i < LINE.length; i++) { const e = Math.hypot(LINE[i][0] - z, LINE[i][1] - y); if (e < d) { d = e; b = i; } } return cum[b]; };
export const S_WS0 = sNear(0.865, 0.985), S_WS1 = sNear(0.235, 1.376), S_HG0 = sNear(-1.552, 1.360), S_HG1 = sNear(-1.712, 0.955), S_HOOD = sNear(1.715, 0.794), S_LIP = sNear(1.742, 0.768) + 0.004, S_COWL = S_WS0 - 0.062, S_END = sNear(-1.762, 0.55) - 0.035;
const dLine = (z: number, y: number) => { let d = 1e9; for (let i = 1; i < LINE.length; i++) { const a = LINE[i - 1], b = LINE[i], ex = b[0] - a[0], ey = b[1] - a[1], wx = z - a[0], wy = y - a[1], t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))), x = wx - ex * t, q = wy - ey * t, e = x * x + q * q; if (e < d) d = e; } return Math.sqrt(d); };
export const ss = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Meia largura da carroceria. */
export function W(z: number, y: number) {
  let w = 0.770; if (y < 0.60) w -= 0.040 * ((0.60 - y) / 0.35) ** 2; else w -= 0.012 * ((y - 0.60) / 0.36) ** 2;
  w -= ss(0.940, 0.992, y) * 0.013; if (y > 0.96) { const t = (y - 0.96) / 0.48; w -= 0.128 * t + 0.022 * t * t; }
  if (z > 0.95) w -= 0.046 * ((z - 0.95) / 0.84) ** 2.2; if (z < -0.95) w -= 0.052 * ((-0.95 - z) / 0.8) ** 2;
  // aba dos para-lamas: ressalto estreito, como no carro de rua
  for (const s of [AX, -AX]) { const d = Math.hypot(z - s, y - AY) - AR; if (d < 0.12) w += 0.013 * Math.exp(-((Math.max(0, d) / 0.034) ** 2)) * ss(0.2, 0.34, y); }
  w += 0.0045 * Math.exp(-(((y - 0.762) / 0.013) ** 2)) * ss(1.62, 1.4, Math.abs(z)); // vinco lateral
  return w;
}
/** Raio do canto entre a lateral e a casca central: maior na frente e nas lanternas. */
export const rnd = (z: number, y: number) => 0.040 + 0.040 * ss(1.50, 1.70, z) * ss(0.90, 0.80, y) + 0.022 * ss(-1.55, -1.70, z) * ss(1.0, 0.90, y);
export const side = (z: number, y: number) => { const w = W(z, y), R = rnd(z, y), d0 = dLine(z, y); if (d0 > R + 0.01) return w; const d = sdPoly(SIL, z, y) < 0 && y > 0.27 ? -d0 : d0; if (d < 0) return w - R + d * 2.5; return d < R ? w - R + Math.sqrt(Math.max(0, R * R - (R - d) ** 2)) : w; };
export const halfAt = (s: number) => { const [z, y] = at(s); return W(z, y) - rnd(z, y); };

/** Abaulamento de capô (com o ressalto central entre os dois vincos), para-brisa, teto e tampa. */
function crown(s: number, k: number, z: number): P2 {
  const c = 1 - k * k, A = Math.abs(k); let dz = 0, dy = 0;
  dz += c * 0.030 * ss(S_HOOD + 0.10, S_HOOD - 0.01, s);
  if (s < S_WS0) { const t = Math.max(0, Math.min(1, (s - S_HOOD) / (S_WS0 - S_HOOD))), ke = 0.50 + 0.22 * t; dy += (c * 0.013 + 0.012 * ss(ke + 0.055, ke - 0.035, A) * ss(0, 0.06, t)) * ss(S_HOOD - 0.02, S_HOOD + 0.05, s); return [dz, dy]; }
  if (s < S_WS1) { const e = ss(S_WS0, S_WS0 + 0.1, s) * ss(S_WS1 + 0.02, S_WS1 - 0.1, s); return [c * 0.045 * e, c * (0.013 + 0.007 * ss(S_WS0, S_WS1, s)) + 0.012 * ss(0.775, 0.685, A) * ss(S_WS0 + 0.05, S_WS0, s)]; }
  const r = ss(S_HG0 - 0.06, S_HG0 + 0.10, s), rib = A < 0.8 && z < -0.1 && z > -1.35 ? 0.003 * (0.5 + 0.5 * Math.cos(k * 28)) * ss(-0.1, -0.2, z) * ss(-1.35, -1.25, z) : 0;
  return [-c * 0.030 * r, (c * 0.020 + rib) * (1 - r)];
}
/** Casca central: s = distância ao longo do perfil, k = −1 (direita) a 1 (esquerda). */
export const strip = (s: number, k: number, lift = 0): number[] => { const [z, y] = at(s), h = W(z, y) - rnd(z, y), [dz, dy] = crown(s, k, z); if (!lift) return [k * h, y + dy, z + dz]; const a = at(s - 0.01), b = at(s + 0.01), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ny = -(b[0] - a[0]) / l, nz = (b[1] - a[1]) / l; return [k * h, y + dy + ny * lift, z + dz + nz * lift]; };

const face = (fr: number) => LINE.filter(([z, y]) => (fr > 0 ? z > 1.6 && y < 0.80 : z < -1.60 && y < 1.0)).sort((a, b) => a[1] - b[1]), FACE = [face(1), face(-1)];
export const faceZ = (fr: number, y: number) => { const f = FACE[fr > 0 ? 0 : 1]; if (y <= f[0][1]) return f[0][0]; for (let i = 1; i < f.length; i++) if (y <= f[i][1]) return f[i - 1][0] + ((f[i][0] - f[i - 1][0]) * (y - f[i - 1][1])) / (f[i][1] - f[i - 1][1] || 1); return f[f.length - 1][0]; };
/**
 * Contorno em planta da frente (fr = 1) ou da traseira (−1), desenrolado: `a` começa no meio do carro,
 * passa pelo canto e segue pela lateral. `o` afasta da chapa. É por aqui que faróis, lanternas e para-choques dobram a quina.
 */
export function ring(fr: number, a: number, y: number, o = 0): number[] {
  const zf = faceZ(fr, y), R = rnd(zf, y), h = W(zf, y) - R, q = R * Math.PI / 2; let x: number, z: number, nx: number, nz: number;
  if (a < h) { x = a; z = zf + fr * 0.030 * (1 - (a / h) ** 2); nx = (0.060 * a) / (h * h); nz = fr; const l = Math.hypot(nx, nz); nx /= l; nz /= l; }
  else if (a < h + q) { const t = (a - h) / R; z = zf - fr * R * (1 - Math.cos(t)); x = W(z, y) - R + R * Math.sin(t); nx = Math.sin(t); nz = fr * Math.cos(t); }
  else { z = zf - fr * (R + a - h - q); x = W(z, y); nx = 1; nz = 0; }
  return [x + nx * o, y, z + nz * o];
}
/** Coordenada desenrolada `a` de um ponto da lateral perto de uma das pontas. */
export const unroll = (z: number, y: number) => { const fr = Math.sign(z), zf = faceZ(fr, y), R = rnd(zf, y), h = W(zf, y) - R, d = Math.max(0, (zf - z) * fr); return d < R ? h + R * Math.acos(1 - d / R) : h + R * Math.PI / 2 + d - R; };

export const WIN: P2[][] = [
  fillet([[0.690, 1.000, 0.03], [0.200, 1.326, 0.05], [-0.250, 1.354, 0.035], [-0.250, 0.985, 0.03], [0.67, 0.985, 0.015]]),
  fillet([[-0.334, 0.985, 0.03], [-0.334, 1.355, 0.035], [-0.915, 1.349, 0.04], [-1.022, 0.985, 0.04]]),
  fillet([[-1.112, 0.990, 0.03], [-1.010, 1.342, 0.04], [-1.375, 1.322, 0.05], [-1.500, 0.990, 0.05]]),
];
export const winSd = (z: number, y: number) => Math.max(...WIN.map((w) => sdPoly(w, z, y)));
export const archSd = (z: number, y: number) => Math.min(Math.hypot(z - AX, y - AY), Math.hypot(z + AX, y - AY)) - AR;

// linhas de corte das portas: usadas na malha (vão de verdade) e na pintura (traço para as versões distantes)
export const DOOR_F: [number, number, number?][] = [[0.705, 0.305, 0.05], [0.765, 0.75], [0.775, 0.975, 0.02], [0.300, 1.303, 0.04], [0.245, 1.470], [-0.292, 1.470], [-0.292, 0.305, 0.04]];
export const DOOR_R: [number, number, number?][] = [[-0.292, 1.470], [-0.955, 1.470], [-1.066, 0.97, 0.08], [-1.046, 0.76, 0.12], [-0.865, 0.60, 0.14], [-0.790, 0.305, 0.05], [-0.292, 0.305, 0.04]];
export const FILLER: P2 = [-1.335, 0.905];
export const HOOD_K = 0.950, HATCH_K = 0.925, S_HATCH = S_HG0 - 0.040;
const DF = fillet(DOOR_F), DR = fillet(DOOR_R); export const doorSd = [(z: number, y: number) => sdPoly(DF, z, y), (z: number, y: number) => sdPoly(DR, z, y)], DOORS = [DF, DR];
export const hoodSd = (s: number, k: number) => sdBox(k * 0.70, s, 0, (S_LIP + S_COWL) / 2 - 0.05, HOOD_K * 0.70, (S_COWL - S_LIP) / 2 + 0.05, 0.02);
export const hatchSd = (s: number, k: number) => sdBox(k * 0.62, s, 0, (S_HATCH + SL + 0.3) / 2, HATCH_K * 0.62, (SL + 0.3 - S_HATCH) / 2, 0.05);
export const wsSd = (s: number, k: number) => { const h = halfAt(s); return sdBox(k * h, s, 0, (S_WS0 + S_WS1) / 2 + 0.006, h - 0.040, (S_WS1 - S_WS0) / 2 - 0.034, 0.05); };
export const hgSd = (s: number, k: number) => { const h = halfAt(s); return sdBox(k * h, s, 0, (S_HG0 + S_HG1) / 2 + 0.010, h - 0.080, (S_HG1 - S_HG0) / 2 - 0.016, 0.055); };

/** Farol (frente) e lanterna (traseira) no contorno desenrolado (a, y). */
export const LAMP = fillet([[0.392, 0.614, 0.02], [0.425, 0.758, 0.02], [0.60, 0.770], [0.838, 0.776, 0.025], [0.868, 0.612, 0.02]], true, 5), TAIL = fillet([[0.468, 0.590, 0.015], [0.472, 0.866, 0.040], [0.838, 0.884, 0.02], [0.858, 0.590, 0.012]], true, 5);
export const BUMP_F = 0.604, BUMP_R = 0.584, TAIL_SPLIT = 0.728;
export const lampSd = (fr: number, a: number, y: number) => sdPoly(fr > 0 ? LAMP : TAIL, a, y);
export const lampSide = (z: number, y: number) => (Math.abs(z) < 1.42 || y > 0.92 ? -1 : lampSd(z, unroll(z, y), y));
export const tailStrip = (s: number, k: number) => { if (s < S_HG1 - 0.02) return -1; const y = at(s)[1]; return lampSd(-1, Math.abs(k) * halfAt(s), y); };
export const GRILLE = fillet([[-0.408, 0.768, 0.012], [0.408, 0.768, 0.012], [0.352, 0.592, 0.035], [-0.352, 0.592, 0.035]], true, 4), INTAKE = fillet([[-0.345, 0.338, 0.02], [0.345, 0.338, 0.02], [0.300, 0.408, 0.02], [-0.300, 0.408, 0.02]], true, 4);

/** Saliência do para-choque em função da altura. */
const PROF: Record<string, P2[]> = { f: [[0.232, -0.030], [0.250, 0.020], [0.285, 0.044], [0.318, 0.050], [0.326, 0.040], [0.42, 0.050], [0.52, 0.046], [0.572, 0.030], [0.604, 0.006], [0.70, 0.004], [0.79, 0.002]], r: [[0.240, -0.030], [0.258, 0.018], [0.300, 0.040], [0.375, 0.048], [0.383, 0.040], [0.48, 0.050], [0.555, 0.044], [0.576, 0.030], [0.586, 0.0]] };
export const bumpOut = (fr: number, a: number, y: number) => { const p = PROF[fr > 0 ? 'f' : 'r']; let i = 1; while (i < p.length - 1 && y > p[i][0]) i++; const t = Math.max(0, Math.min(1, (y - p[i - 1][0]) / (p[i][0] - p[i - 1][0]))); return (p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t) * (1 - 0.62 * ss(0.70, 1.02, a)); };

// atlas da pintura: três faixas (lado esquerdo, lado direito, topo)
export const uvSide = (z: number, y: number, left: boolean): P2 => { const u = (z + 1.95) / 3.9; return [left ? 1 - u : u, ((y - 0.2) / 1.3 + (left ? 2 : 1)) / 3]; };
export const uvTop = (s: number, k: number): P2 => [s / SL, ((1 - k) / 2) / 3];
export const TOP_MARKS = { SL, S_HOOD, S_LIP, S_COWL, S_WS0, S_WS1, S_HG0, S_HG1, S_HATCH };
