import * as THREE from 'three';
import { MeshKit, type Look } from './meshKit';
import { BLACK, buildBody, DARK, RUBBER, soft, STEEL } from './unoBody';
import { buildArm, buildInterior, buildSteer } from './unoInterior';
import { buildLadder, RACK_Y, RACK_Z } from './unoLadder';
import * as S from './unoShape';
import { buildWheel } from './unoWheel';

/**
 * Fiat Uno Mille Fire de cinco portas, geometria própria (sem arquivo externo).
 * Eixos: +z frente, +y cima, +x esquerda. Origem no chão, a meio entre-eixos.
 * A forma está em unoShape, a carroceria em unoBody; aqui se juntam as peças e os pontos de referência do jogo.
 */
export const LADDER_PIVOT = new THREE.Vector3(0, 1.508, -0.55);
export const HEADLIGHTS: [number, number, number][] = [[0.535, 0.69, 1.80], [-0.535, 0.69, 1.80]];
export const EXHAUST: [number, number, number] = [-0.42, 0.235, -1.82];
export const COCKPIT_EYE: [number, number, number] = [0.34, 1.13, -0.30];
export const NUM_COLS = 8, NUM_ROWS = 4;
export { ELBOW, GRIP, STEER_POS, STEER_TILT } from './unoInterior';

export const PARTS = ['paint', 'trim', 'glass', 'number', 'wheel', 'ladder', 'steer', 'arm', 'wiper'] as const;
export type Part = (typeof PARTS)[number];

/** Limpadores: uma volta completa em `WIPE_N` posições, já acompanhando a curva do vidro. */
export const WIPE_N = 24;
export const WIPE: THREE.Matrix4[][] = [0.07, -0.50].map((x0) => Array.from({ length: WIPE_N + 1 }, (_, i) => {
  const th = 0.045 + (i / WIPE_N) * 1.62, s0 = S.S_WS0 - 0.012, P = (x: number, s: number) => new THREE.Vector3(...(S.strip(s, x / S.halfAt(s), 0.010) as [number, number, number])), o = P(x0, s0), q = (r: number) => P(x0 + r * Math.cos(th), s0 + 0.030 + r * Math.sin(th)), X = q(0.50).sub(q(0.12)).normalize(), up = P(x0, s0 + 0.2).sub(o).normalize(), Z = X.clone().cross(up); if (Z.y < 0) Z.negate(); if (Z.lengthSq() < 0.05) Z.set(0, 0.85, 0.53); Z.addScaledVector(X, -Z.dot(X)).normalize();
  const m = new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z); m.setPosition(o); return m;
}));
function buildWiper(lod: number) {
  const k = new MeshKit(); if (lod === 2) return k.build(); const A: Look = { color: 0x101112, rough: 0.5 };
  k.add(new THREE.CylinderGeometry(0.012, 0.015, 0.022, lod ? 6 : 12), A, [0, 0, 0.004], [Math.PI / 2, 0, 0]); k.tube([[0, 0, 0.014], [0.09, 0.012, 0.018], [0.31, 0.030, 0.012]], 0.0055, A, lod ? 4 : 6); k.add(new THREE.BoxGeometry(0.46, 0.006, 0.007), A, [0.31, 0.032, 0.006]); k.add(new THREE.BoxGeometry(0.47, 0.003, 0.009), RUBBER, [0.31, 0.032, 0.0]); return k.build();
}

export function buildUno(lod: 0 | 1 | 2): Record<Part, THREE.BufferGeometry> {
  const paint = new MeshKit(), trim = new MeshKit(), glass = new MeshKit(), num = new MeshKit(), hi = lod === 0, cy = [20, 12, 6][lod];
  buildBody({ paint, trim, glass, num }, lod); buildInterior(trim, lod);
  // bagageiro: travessas perfiladas, pés presos à calha e capas
  const RACK: Look = { color: 0x1d2023, rough: 0.42, metal: 0.5 };
  for (const z of RACK_Z) {
    trim.add(hi ? soft(1.240, 0.024, 0.046, 0.3, 24, 10) : new THREE.BoxGeometry(1.24, 0.022, 0.042), RACK, [0, RACK_Y, z]); if (lod < 2) for (const g of [1, -1]) { const s = S.sNear(z, 1.44), p = S.strip(s, 0.93); trim.tube([[g * 0.575, RACK_Y - 0.004, z], [g * p[0], p[1] + 0.002, z]], 0.014, BLACK, hi ? 10 : 5); trim.add(soft(0.070, 0.026, 0.082, 0.4, hi ? 14 : 6, 6), BLACK, [g * p[0], p[1] + 0.006, z], [0, 0, -g * 0.22]); if (hi) { trim.add(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 6), STEEL, [g * (p[0] + 0.022), p[1] + 0.016, z], [0, 0, Math.PI / 2]); trim.add(soft(0.014, 0.028, 0.050, 0.4, 10, 6), BLACK, [g * 0.622, RACK_Y, z]); } }
  }
  // escapamento, silencioso, eixo traseiro e braços: o que aparece por baixo
  trim.tube([[-0.42, 0.250, -1.40], [-0.42, 0.235, -1.835]], 0.021, STEEL, cy); if (lod < 2) {
    trim.add(new THREE.RingGeometry(0.015, 0.021, cy), STEEL, [-0.42, 0.2355, -1.8355], [0, Math.PI, 0]); trim.add(new THREE.CircleGeometry(0.017, cy), DARK, [-0.42, 0.2358, -1.8352], [0, Math.PI, 0]); trim.add(new THREE.CylinderGeometry(0.085, 0.085, 0.42, cy), { ...STEEL, rough: 0.62 }, [-0.42, 0.262, -1.46], [0, 0, Math.PI / 2], [0.75, 1, 1.3]); trim.tube([[-0.10, 0.225, 1.00], [-0.12, 0.225, -0.9], [-0.40, 0.245, -1.32]], 0.020, { ...STEEL, rough: 0.6 }, 8);
    trim.tube([[-0.60, 0.285, -S.AX], [0.60, 0.285, -S.AX]], 0.027, BLACK, 8); for (const g of [1, -1]) { trim.tube([[g * 0.28, 0.255, S.AX - 0.05], [g * 0.60, 0.270, S.AX]], 0.022, BLACK, 6); trim.tube([[g * 0.52, 0.30, -S.AX - 0.05], [g * 0.50, 0.62, -S.AX - 0.02]], 0.026, BLACK, 8); trim.tube([[g * 0.575, 0.36, S.AX], [g * 0.535, 0.68, S.AX - 0.03]], 0.028, BLACK, 8); } trim.add(new THREE.BoxGeometry(0.62, 0.05, 0.50), { color: 0x2a2c2e, metal: 0.4, rough: 0.7 }, [0, 0.235, 1.30]);
    // limpador traseiro e antena
    const T = (s: number, x: number, l: number) => S.strip(s, x / S.halfAt(s), l) as [number, number, number]; trim.add(soft(0.034, 0.030, 0.030, 0.6, 12, 8), BLACK, T(S.S_HG1 + 0.022, -0.06, 0.010)); trim.tube([T(S.S_HG1 + 0.022, -0.06, 0.022), T(S.S_HG1 - 0.075, -0.16, 0.020), T(S.S_HG1 - 0.130, -0.250, 0.012)], 0.0055, BLACK, 6); trim.tube([T(S.S_HG1 - 0.055, -0.115, 0.004), T(S.S_HG1 - 0.200, -0.385, 0.004)], 0.0055, RUBBER, 5);
    const a = T(S.S_WS1 + 0.06, 0, 0); trim.add(new THREE.CylinderGeometry(0.012, 0.018, 0.016, 12), BLACK, [a[0], a[1] + 0.006, a[2]]); trim.tube([[a[0], a[1] + 0.01, a[2]], [a[0], a[1] + 0.29, a[2] - 0.23]], 0.0022, BLACK, 5);
  }
  return { paint: paint.build(), trim: trim.build(), glass: glass.build(), number: num.build(), wheel: buildWheel(lod), ladder: buildLadder(lod), steer: buildSteer(lod), arm: buildArm(lod), wiper: buildWiper(lod) };
}
