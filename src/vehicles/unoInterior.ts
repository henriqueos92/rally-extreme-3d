import * as THREE from 'three';
import { glyphs } from './glyphs';
import { MeshKit, type Look } from './meshKit';
import { BLACK, CHROME, soft, STEEL } from './unoBody';

type V3 = [number, number, number];
/** Volante: centro, inclinação da coluna e cotovelos do piloto, para a animação. */
export const STEER_POS: V3 = [0.34, 0.900, 0.115], STEER_TILT = -0.42, ELBOW: [V3, V3] = [[0.585, 0.800, -0.270], [0.095, 0.800, -0.270]], GRIP = 0.170;
const CLOTH: Look = { color: 0x54595f, rough: 0.96 }, BOLSTER: Look = { color: 0x2b2e32, rough: 0.92 }, DASH: Look = { color: 0x33373b, rough: 0.82 }, DASH2: Look = { color: 0x45494e, rough: 0.85 }, SUIT = [0x1d3f86, 0x7c1a16];

export function buildInterior(trim: MeshKit, lod: 0 | 1 | 2) {
  trim.add(new THREE.BoxGeometry(1.38, 0.02, 2.30), { color: 0x2a2d31, rough: 0.98 }, [0, 0.36, -0.52]); if (lod === 2) { for (const g of [1, -1]) trim.add(new THREE.BoxGeometry(0.42, 0.75, 0.14), BOLSTER, [g * 0.34, 0.86, -0.76], [0.2, 0, 0]); return; }
  const hi = lod === 0, S = (w: number, h: number, d: number, p = 0.4) => soft(w, h, d, p, hi ? 20 : 8, hi ? 12 : 6);
  // painel: tampo, frente, porta-luvas, difusores, rádio e console
  trim.sheet({ u: [-0.70, 0.70, hi ? 28 : 10], v: [0, 1, hi ? 10 : 5], f: (x, t) => { const a = t * Math.PI * 0.62; return [x, 0.955 - (1 - Math.cos(a)) * 0.16 + (x > 0.10 && x < 0.58 ? 0.040 * Math.sin(t * Math.PI) * Math.min(1, (x - 0.10) * 18, (0.58 - x) * 18) : 0), 0.80 - Math.sin(a) * 0.32]; }, look: DASH }); trim.add(new THREE.BoxGeometry(1.38, 0.30, 0.10), DASH2, [0, 0.72, 0.53]); trim.add(S(1.36, 0.05, 0.12), DASH, [0, 0.578, 0.51]);
  trim.add(new THREE.PlaneGeometry(0.35, 0.115), { color: 0x050607, rough: 0.35 }, [0.34, 0.905, 0.468], [-0.45, Math.PI, 0]);
  if (hi) {
    for (const [x, r] of [[0.255, 0.043], [0.425, 0.043], [0.34, 0.024]] as const) { trim.add(new THREE.RingGeometry(r, r + 0.003, 28), { color: 0xd8dcdf, rough: 0.5, emit: 0.25 }, [x, 0.907, 0.464], [-0.45, Math.PI, 0]); for (let k = 0; k < 9; k++) { const a = -2.1 + k * 0.525; trim.add(new THREE.BoxGeometry(0.0025, r * 0.22, 0.002), { color: 0xe8ecef, emit: 0.35 }, [x - Math.sin(a) * r * 0.84, 0.907 + Math.cos(a) * r * 0.75, 0.463 + Math.cos(a) * r * 0.4], [-0.45, 0, a]); } trim.add(new THREE.BoxGeometry(0.003, r * 0.8, 0.003), { color: 0xff3a1a, emit: 0.6 }, [x + r * 0.27, 0.907 + r * 0.18, 0.458], [-0.45, 0, -0.7]); }
    trim.add(new THREE.BoxGeometry(0.42, 0.155, 0.010), DASH, [-0.40, 0.700, 0.476]); trim.add(S(0.075, 0.018, 0.018), BLACK, [-0.40, 0.752, 0.470]); for (const x of [-0.62, -0.085, 0.045, 0.625]) { trim.add(new THREE.BoxGeometry(0.115, 0.058, 0.012), BLACK, [x, 0.800, 0.474]); for (let i = 0; i < 4; i++) trim.add(new THREE.BoxGeometry(0.105, 0.004, 0.012), DASH2, [x, 0.780 + i * 0.0135, 0.467], [0.5, 0, 0]); }
    trim.add(new THREE.BoxGeometry(0.182, 0.052, 0.012), { color: 0x0a0b0c, rough: 0.35 }, [-0.02, 0.715, 0.474]); trim.add(new THREE.BoxGeometry(0.075, 0.018, 0.004), { color: 0x2f8f6a, emit: 0.5 }, [-0.02, 0.723, 0.467]); for (const x of [-0.098, 0.058]) trim.add(new THREE.CylinderGeometry(0.010, 0.010, 0.014, 14), STEEL, [x, 0.715, 0.465], [Math.PI / 2, 0, 0]); for (const x of [-0.08, -0.02, 0.04]) trim.add(new THREE.CylinderGeometry(0.016, 0.018, 0.016, 16), BLACK, [x, 0.648, 0.470], [Math.PI / 2, 0, 0]);
  }
  trim.add(S(0.20, 0.16, 0.62, 0.3), DASH2, [0, 0.44, 0.18]); trim.add(S(0.13, 0.055, 0.17), BLACK, [0.0, 0.530, 0.02]); trim.tube([[0, 0.53, 0.02], [0.004, 0.70, -0.035]], 0.0075, STEEL, 8); trim.add(S(0.046, 0.058, 0.046, 0.75), BLACK, [0.004, 0.715, -0.040]); trim.tube([[0.0, 0.47, -0.42], [0.0, 0.545, -0.17]], 0.013, BLACK, 8);
  for (const x of [0.24, 0.33, 0.44]) trim.add(new THREE.BoxGeometry(x > 0.4 ? 0.045 : 0.055, 0.045, 0.012), STEEL, [x, 0.50, 0.44], [-0.5, 0, 0]);
  trim.tube([[...STEER_POS], [0.34, 0.80, 0.42]], 0.026, BLACK, 8); if (hi) for (const g of [1, -1]) trim.tube([[0.34 + g * 0.02, 0.868, 0.185], [0.34 + g * 0.15, 0.885, 0.175]], 0.006, BLACK, 6);
  // bancos dianteiros: assento, encosto com abas e apoio de cabeça
  for (const g of [1, -1]) {
    const x = g * 0.34; trim.add(S(0.46, 0.14, 0.50), BOLSTER, [x, 0.505, -0.42], [-0.12, 0, 0]); trim.add(S(0.30, 0.05, 0.44), CLOTH, [x, 0.570, -0.41], [-0.12, 0, 0]);
    trim.add(S(0.44, 0.62, 0.12), BOLSTER, [x, 0.855, -0.775], [-0.24, 0, 0]); trim.add(S(0.29, 0.50, 0.05), CLOTH, [x, 0.855, -0.715], [-0.24, 0, 0]); for (const h of [1, -1]) trim.add(S(0.075, 0.44, 0.10), BOLSTER, [x + h * 0.180, 0.82, -0.700], [-0.24, 0, 0]);
    trim.add(S(0.25, 0.145, 0.085), BOLSTER, [x, 1.245, -0.875], [-0.18, 0, 0]); for (const h of [1, -1]) trim.tube([[x + h * 0.055, 1.12, -0.848], [x + h * 0.055, 1.20, -0.868]], 0.006, STEEL, 6);
    for (const h of [0.08, -0.08]) trim.tube([[x + h, 1.115, -0.80], [x + h * 1.1, 0.86, -0.415], [x + h * 1.4, 0.58, -0.36]], 0.010, { color: 0xb3150f, rough: 0.7 }, 4);
  }
  // banco traseiro inteiriço, apoios de cabeça e tampão do porta-malas
  trim.add(S(1.16, 0.16, 0.42, 0.3), BOLSTER, [0, 0.50, -1.08], [-0.10, 0, 0]); trim.add(S(1.14, 0.52, 0.12, 0.3), BOLSTER, [0, 0.80, -1.335], [-0.24, 0, 0]);
  for (const g of [1, -1]) { trim.add(S(0.44, 0.045, 0.36), CLOTH, [g * 0.27, 0.575, -1.07], [-0.10, 0, 0]); trim.add(S(0.44, 0.42, 0.05), CLOTH, [g * 0.27, 0.80, -1.275], [-0.24, 0, 0]); trim.add(S(0.22, 0.115, 0.075), BOLSTER, [g * 0.30, 1.105, -1.405], [-0.15, 0, 0]); } trim.add(new THREE.BoxGeometry(1.16, 0.018, 0.24), { color: 0x222427, rough: 0.97 }, [0, 0.955, -1.535]);
  // portas: apoio de braço, puxador, manivela do vidro e alto-falante
  for (const g of [1, -1]) for (const [z, l] of [[0.16, 0.46], [-0.68, 0.36]] as const) { trim.add(S(0.060, 0.050, l), BOLSTER, [g * 0.700, 0.735, z]); trim.add(new THREE.BoxGeometry(0.006, 0.20, l + 0.08), CLOTH, [g * 0.722, 0.850, z]); if (hi) { trim.add(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 14), BLACK, [g * 0.712, 0.640, z + 0.05], [0, 0, Math.PI / 2]); trim.tube([[g * 0.706, 0.640, z + 0.05], [g * 0.698, 0.600, z - 0.01]], 0.007, BLACK, 6); trim.add(new THREE.SphereGeometry(0.011, 8, 6), BLACK, [g * 0.688, 0.600, z - 0.01]); trim.add(S(0.012, 0.020, 0.070), CHROME, [g * 0.712, 0.890, z + 0.16]); if (z > 0) trim.add(new THREE.CylinderGeometry(0.062, 0.062, 0.008, 24), BLACK, [g * 0.716, 0.500, 0.46], [0, 0, Math.PI / 2]); } }
  // espelho interno, para-sóis e luz de teto
  trim.add(S(0.215, 0.062, 0.030), BLACK, [0, 1.285, 0.165], [0.10, 0, 0]); trim.add(new THREE.PlaneGeometry(0.196, 0.046), { color: 0xdfe5ea, metal: 1, rough: 0.03 }, [0, 1.284, 0.1485], [0.10, Math.PI, 0]); trim.tube([[0, 1.300, 0.18], [0, 1.350, 0.20]], 0.007, BLACK, 6); for (const x of [0.36, -0.36]) trim.add(S(0.36, 0.018, 0.13), { color: 0x6f7173, rough: 0.95 }, [x, 1.360, 0.10], [0.32, 0, 0]);
  // piloto e navegador; antebraços do piloto são peça animada
  for (const g of [1, -1]) {
    const x = g * 0.34, suit: Look = { color: SUIT[g > 0 ? 0 : 1], rough: 0.9 }, dark: Look = { color: 0x24272c, rough: 0.85 };
    trim.add(S(0.37, 0.52, 0.235, 0.6), suit, [x, 0.830, -0.570], [-0.20, 0, 0]); trim.add(new THREE.CylinderGeometry(0.052, 0.062, 0.08, 10), dark, [x, 1.085, -0.590]);
    trim.add(new THREE.SphereGeometry(0.132, hi ? 24 : 12, hi ? 16 : 8), { color: g > 0 ? 0xf0f2f3 : 0xe9b714, rough: 0.16 }, [x, 1.200, -0.560], [0, 0, 0], [0.94, 1.04, 1.12]); trim.add(new THREE.SphereGeometry(0.1335, hi ? 20 : 10, 8, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.35, Math.PI * 0.25), { color: 0x060708, rough: 0.05 }, [x, 1.200, -0.557], [0, 0, 0], [0.95, 1.05, 1.13]); trim.add(S(0.125, 0.060, 0.085, 0.6), { color: g > 0 ? 0xe8eaeb : 0xd6a812, rough: 0.25 }, [x, 1.115, -0.448]);
    for (const h of [1, -1]) { const e = g > 0 ? ELBOW[h > 0 ? 0 : 1] : ([x + h * 0.225, 0.745, -0.360] as V3); trim.tube([[x + h * 0.165, 0.985, -0.585], [x + h * 0.215, 0.89, -0.44], e], 0.047, suit, hi ? 10 : 6, true); trim.add(new THREE.SphereGeometry(0.047, 10, 8), suit, e); if (g < 0) { trim.tube([e, [x + h * 0.095, 0.735, -0.150]], 0.038, suit, hi ? 10 : 6); trim.add(S(0.070, 0.050, 0.085, 0.65), dark, [x + h * 0.085, 0.738, -0.120]); } trim.tube([[x + h * 0.09, 0.62, -0.44], [x + h * 0.10, 0.66, 0.00], [x + h * 0.10, 0.42, 0.34]], 0.064, suit, hi ? 10 : 6, true); trim.add(S(0.085, 0.075, 0.21, 0.6), dark, [x + h * 0.10, 0.405, 0.400]); }
  }
  trim.add(new THREE.BoxGeometry(0.21, 0.28, 0.018), { color: 0xe9e6da, rough: 0.9 }, [-0.34, 0.765, -0.095], [-0.8, 0, 0]);
}

/** Volante de dois raios largos, na origem, eixo da coluna em z e face do piloto em −z. */
export function buildSteer(lod: number) {
  const k = new MeshKit(), hi = lod === 0, B: Look = { color: 0x1b1d1f, rough: 0.62 }; if (lod === 2) return k.build();
  k.add(new THREE.TorusGeometry(0.172, 0.0140, hi ? 10 : 5, hi ? 40 : 16), B); k.add(soft(0.150, 0.110, 0.050, 0.45, hi ? 20 : 8, hi ? 12 : 6), B, [0, -0.010, 0.018]); for (const g of [1, -1]) { k.add(soft(0.115, 0.046, 0.018, 0.5, hi ? 14 : 6, 6), B, [g * 0.112, -0.020, 0.008], [0, 0, g * 0.12]); }
  if (hi) { k.add(new THREE.TorusGeometry(0.020, 0.002, 6, 24), CHROME, [0, -0.008, -0.0085]); k.add(new THREE.CircleGeometry(0.0195, 24), { color: 0x16315f, rough: 0.3 }, [0, -0.008, -0.0088], [0, Math.PI, 0]); glyphs(k, 'FIAT', 0.011, (u, v) => [-u * 0.7, v - 0.008, -0.0094], CHROME, 0.0022); }
  return k.build();
}
/** Antebraço unitário ao longo de +z: cotovelo em 0, punho em 1. */
export function buildArm(lod: number) {
  const k = new MeshKit(); if (lod === 2) return k.build(); const s: Look = { color: SUIT[0], rough: 0.9 };
  k.add(new THREE.CylinderGeometry(0.034, 0.046, 0.90, lod ? 6 : 12), s, [0, 0, 0.45], [Math.PI / 2, 0, 0]); k.add(soft(0.066, 0.076, 0.27, 0.65, lod ? 8 : 14, lod ? 6 : 10), { color: 0x24272c, rough: 0.8 }, [0, 0, 0.96]); return k.build();
}
