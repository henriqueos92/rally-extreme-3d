import * as THREE from 'three';
import { fbm, mulberry32 } from '../../shared/math';
import type { Look } from '../vehicles/meshKit';
import { DARK, Kit, LIME, MARBLE, TRAV } from './landmarks';

const BRICK: Look = { color: 0xb57a4c, rough: 0.95 }, OCHRE: Look = { color: 0xd49c5c, rough: 0.95 }, TILE: Look = { color: 0xa65433, rough: 0.9 }, WHITE: Look = { color: 0xffffff }, BLOCK = [0xd8a868, 0xcd9c5c, 0xe0b476, 0xc49052];

/** Entulho solto ao pé de uma ruína. */
export function rubble(K: Kit, seed: number, n: number, r0: number, r1: number, s: number, l: number[]) {
  const r = mulberry32(seed); for (let i = 0; i < n; i++) { const side = Math.floor(r() * 4), d = r0 + (r1 - r0) * r() ** 2, t = (r() - 0.5) * 2 * r0, [x, z] = [[t, d], [d, t], [t, -d], [-d, t]][side], q = s * (0.35 + r() ** 2 * 1.1); K.of('blocos').add(new THREE.BoxGeometry(q * 1.5, q, q * 1.1), { color: l[Math.floor(r() * l.length)], rough: 1 }, [x, q * 0.25, z], [(r() - 0.5) * 0.9, r() * 6.3, (r() - 0.5) * 0.9]); }
}
/** Pirâmide em fiadas de blocos; `s` é a escala no mundo, para as fiadas baterem com as juntas do material. */
export function piramide(K: Kit, turn: number, s: number) {
  const H = 146.5, R = 115, ch = 1.6 / s, n = Math.floor(H / ch), r = mulberry32(turn + 2), casing = turn === 1 ? 0.76 : 9;
  for (let i = 0; i < n; i++) {
    const f = i / n; if (f > casing) break; const w = R * (1 - f) + (r() - 0.5) * 0.7 / s, y = i * ch, l: Look = { color: BLOCK[Math.floor(r() * 4)], rough: 1 };
    K.box('blocos', l, (r() - 0.5) * 0.3 / s, i ? y : -6, (r() - 0.5) * 0.3 / s, w * 2, i ? ch : ch + 6, w * 2);
    // blocos caídos deixam a aresta irregular
    if (i > 2) for (let q = 0; q < 3; q++) { const sd = Math.floor(r() * 4), t = (r() - 0.5) * 1.9 * w, o = w + 0.45 / s, [x, z] = [[t, o], [o, t], [t, -o], [-o, t]][sd]; K.box('blocos', l, x, y, z, (1 + r()) * 1.6 / s, ch * 0.7, (1 + r()) * 1.2 / s); }
  }
  if (turn === 1) { const y = H * 0.765, w = R * 0.255; K.of('rock').add(new THREE.ConeGeometry(w * Math.SQRT2, H - y, 4, 1), { color: 0xf0dcb4, rough: 0.7 }, [0, (H + y) / 2, 0], [0, Math.PI / 4, 0]); }
  K.box('blocos', { color: 0xb08a58, rough: 1 }, 0, 0, R * 0.985, 13, 15, 4).box('rock', DARK, 0, 4, R * 0.985 + 2.05, 3.4, 5, 0.2);
  rubble(K, turn + 9, 110, R + 1, R + 13, 2.2 / s, BLOCK);
}
/** Pirâmide de rainha: três patamares gastos e um cone de entulho. */
export function rainha(K: Kit, turn: number) {
  const r = mulberry32(turn + 40), ch = 0.8, T = turn === 1 ? [[13.5, 7], [9.5, 13], [5.5, 17]] : [[13.5, 4], [10, 9], [6.6, 14], [3.6, 17]]; let y0 = 0;
  for (const [w, top] of T) for (; y0 < top / ch; y0++) { const q = w - (y0 * ch) * 0.10 + (r() - 0.5) * 0.7, l: Look = { color: BLOCK[Math.floor(r() * 4)], rough: 1 }; K.box('blocos', l, (r() - 0.5) * 0.5, y0 ? y0 * ch : -3, (r() - 0.5) * 0.5, q * 2, y0 ? ch : ch + 3, q * 2); for (let i = 0; i < 6; i++) { const sd = Math.floor(r() * 4), t = (r() - 0.5) * 1.9 * q, o = q + 0.25, [x, z] = [[t, o], [o, t], [t, -o], [-o, t]][sd]; K.box('blocos', l, x, y0 * ch, z, 1 + r() * 1.3, ch * 0.75, 0.9 + r()); } }
  rubble(K, turn + 60, 90, 13, 19, 1.5, BLOCK); rubble(K, turn + 61, 40, 6, 13, 1.1, BLOCK);
}

/** Jato d'água: fita curva translúcida, animada pelo material. */
export function jet(K: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, up: number, w: number) {
  const a = Math.atan2(x1 - x0, z1 - z0), sx = Math.cos(a) * w, sz = -Math.sin(a) * w; for (const q of [0, 1]) K.of('agua').sheet({ u: [-1, 1, 2], v: [0, 1, 12], f: (u, v) => { const k = w ? (0.5 + v) : 0, y = y0 + (y1 - y0) * v + up * 4 * v * (1 - v); return q ? [x0 + (x1 - x0) * v, y + u * w * k, z0 + (z1 - z0) * v] : [x0 + (x1 - x0) * v + u * sx * k, y, z0 + (z1 - z0) * v + u * sz * k]; }, look: WHITE }); }
export function pool(K: Kit, x: number, y: number, z: number, rx: number, rz: number, a0 = 0, a1 = Math.PI * 2) { K.of('agua').add(new THREE.CircleGeometry(1, 40, a0, a1), { color: 0x7fa6a4 }, [x, y, z], [-Math.PI / 2, 0, 0], [rx, rz, 1]); }

export function fonte(K: Kit) {
  const M = TRAV; K.lathe('stone', [[6.2, -0.6], [6.3, 0.15], [5.9, 0.3], [6.1, 0.85], [6.35, 1.05], [5.7, 1.1], [5.6, 0.3]], M, 0, 0, 0, 40); pool(K, 0, 0.78, 0, 5.7, 5.7); K.lathe('stone', [[1.3, 0], [1.0, 1.2], [0.6, 2.2], [0.75, 2.9], [3.1, 3.5], [3.2, 3.75], [2.9, 3.7], [0.4, 3.4], [0.4, 4.4], [1.4, 4.8], [1.45, 5], [0.2, 4.95], [0.02, 5.4]], M, 0, 0, 0, 28); pool(K, 0, 3.66, 0, 2.95, 2.95);
  jet(K, 0, 5.2, 0, 0.4, 5.0, 0.4, 1.9, 0.22); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, c = Math.cos(a), s = Math.sin(a); jet(K, c * 3.1, 3.7, s * 3.1, c * 4.0, 0.8, s * 4.0, 0.25, 0.42); if (i % 2) jet(K, c * 5.5, 1, s * 5.5, c * 2.6, 1.2, s * 2.6, 1.6, 0.1); }
}
/** Parede com arcos vazados; `holes`: centro, raio, altura do arranque, base. */
function wall(K: Kit, look: Look, w: number, h: (u: number) => number, H: number, z: number, d: number, holes: [number, number, number, number][], nu: number, nv: number, mat: 'rock' | 'stone' = 'rock') {
  const sdf = (u: number, v: number) => { let q = h(u) - v; for (const [c, r, y0, b] of holes) if (v > b) q = Math.min(q, v < y0 ? Math.abs(u - c) - r : Math.hypot(u - c, v - y0) - r); return q; };
  for (const s of [1, -1]) K.of(mat).sheet({ u: [-w / 2, w / 2, nu], v: [-1, H, nv], f: (u, v) => [u, v, z + (s * d) / 2], sdf, flip: s < 0, look, lip: () => [0, 0, -s * d * 0.5] });
  for (const s of [1, -1]) K.quad(mat, [(s * w) / 2, -1, z + (s * d) / 2], [(s * w) / 2, -1, z - (s * d) / 2], [(s * w) / 2, h((s * w) / 2), z - (s * d) / 2], [(s * w) / 2, h((s * w) / 2), z + (s * d) / 2], look);
}
export function basilica(K: Kit) {
  const top = (u: number) => 26 + 1.6 * fbm(u * 0.35, 2, 4, 3), H: [number, number, number, number][] = [-22.8, 0, 22.8].map((c) => [c, 9.4, 13, 0]); wall(K, BRICK, 71, top, 28, 9, 2.6, H, 150, 60);
  for (const [c] of H) { // abóbada em caixotões e parede de fundo com nichos
    K.of('rock').sheet({ u: [0, 1, 60], v: [0, 1, 20], f: (u, v) => { const a = Math.PI * u, k = (Math.floor(u * 18) % 2 === 0 || Math.floor(v * 7) % 2 === 0) ? 9.4 : 9.75; return [c - Math.cos(a) * k, 13 + Math.sin(a) * k, 7.6 - v * 16]; }, look: { color: 0xc48a58, rough: 1 }, flip: true });
    for (const s of [-1, 1]) K.quad('rock', [c + s * 9.4, 0, s > 0 ? -8.4 : 7.6], [c + s * 9.4, 0, s > 0 ? 7.6 : -8.4], [c + s * 9.4, 13, s > 0 ? 7.6 : -8.4], [c + s * 9.4, 13, s > 0 ? -8.4 : 7.6], BRICK); K.box('rock', { color: 0x9a6440, rough: 1 }, c, 0, -8.6, 19, 23, 0.6); for (const x of [-5.4, 0, 5.4]) for (const y of [2.5, 9.5]) { K.box('rock', DARK, c + x, y, -8.3, 2.6, 3.6, 0.15); K.of('rock').add(new THREE.CircleGeometry(1.3, 14, 0, Math.PI), DARK, [c + x, y + 3.6, -8.2]); } }
  K.box('rock', BRICK, 0, 23.2, -1, 70, 2.6, 18); rubble(K, 5, 30, 12, 15, 1.3, [0xcbb28a, 0xb57a4c]); for (const x of [-30, -11.4, 11.4]) K.cyl('stone', MARBLE, x, 0, 13.4, 0.8, 0.75, 1.6 + Math.abs(x) * 0.08, 12);
}
export function arcoRoma(K: Kit) {
  const H = 20.5, D = 9, W = 23.6; wall(K, LIME, W, () => H - 5, H - 5, 0, D, [[0, 3.6, 8, 0], [-8.3, 1.7, 5, 0], [8.3, 1.7, 5, 0]], 90, 50, 'stone'); K.box('stone', LIME, 0, H - 5, 0, W + 1.6, 1.1, D + 1.8).box('stone', LIME, 0, H - 3.9, 0, W - 0.6, 5, D - 0.6).box('stone', TRAV, 0, H + 1.1, 0, W + 0.8, 0.8, D + 0.8);
  for (const s of [1, -1]) { for (const x of [-11, -5.3, 5.3, 11]) { K.box('stone', TRAV, x, 0, s * (D / 2 + 0.7), 1.7, 3, 1.5); K.col(x, 3, s * (D / 2 + 0.7), 0.52, 12, LIME, 12); K.box('stone', LIME, x, 15, s * (D / 2 + 0.7), 1.5, 1, 1.4); } K.box('stone', { color: 0xc9b48f, rough: 0.95 }, 0, H - 3.1, s * (D / 2 - 0.25), W - 4, 3.2, 0.2); for (let i = 0; i < 4; i++) for (let j = 0; j < 22; j++) if ((i * 7 + j * 5) % 9) K.box('stone', { color: 0x8a7350, rough: 1 }, -8.8 + j * 0.84, H - 2.8 + i * 0.72, s * (D / 2 - 0.13), 0.42, 0.42, 0.06); for (const x of [-8.3, 8.3]) { K.box('stone', TRAV, x, 8.3, s * (D / 2 + 0.05), 4.2, 5, 0.35); for (let q = 0; q < 5; q++) K.statue(x - 1.6 + q * 0.8, 8.7 + (q % 2) * 1.6, s * (D / 2 + 0.3), 2.3, TRAV); } }
}
export function templo(K: Kit) {
  K.box('rock', { color: 0xa98c63, rough: 1 }, 0, -1, 0, 15, 5, 6).box('stone', TRAV, 0, 4, 0, 13.4, 0.5, 4); for (const x of [-4.4, 0, 4.4]) { K.col(x, 4.4, 0, 0.78, 13.6, MARBLE, 18); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; K.cyl('stone', TRAV, x + Math.cos(a) * 0.76, 5, Math.sin(a) * 0.76, 0.09, 0.08, 11.2, 4); } } K.box('stone', MARBLE, 0, 18, 0, 11.4, 1.1, 1.9).box('stone', LIME, 0.2, 19.1, 0, 10.8, 1.1, 1.6).box('stone', MARBLE, -0.2, 20.2, 0, 11.8, 0.6, 2.3);
  const r = mulberry32(3); for (let i = 0; i < 9; i++) K.cyl('stone', i % 2 ? TRAV : MARBLE, -14 + i * 3.6, -0.3, 6.5 + r() * 3, 0.6, 0.55, 0.9 + r() * r() * 4.5, 12); rubble(K, 8, 26, 7, 12, 0.9, [0xd8c8a4, 0xc4ae86]);
}
export function escadaria(K: Kit) {
  const S: Look = { color: 0xe0d5bd, rough: 0.8 }; // três lances que se abrem para a praça
  for (const [z, d, y0, h, w0, w1] of [[17, 8, 0, 1.8, 30, 27], [9, 10, 1.8, 2.7, 33, 30], [-4, 18, 4.5, 4.5, 36, 32]]) { const n = Math.round(h / 0.17); for (let i = 0; i < n; i++) { const t = i / n; K.box('stone', S, 0, y0 + i * (h / n) - (i ? 0 : 1), z - (d * t) / 2, w0 + (w1 - w0) * t, h / n + (i ? 0.02 : 1), d * (1 - t)); } K.box('stone', S, 0, y0 - 1, z - d / 2, w1, h + 1, 0.6); for (const s of [-1, 1]) K.box('stone', TRAV, s * (w0 / 2 + 0.3), y0 - 1, z - 0.4, 0.7, h + 2, d); }
  const C: Look = { color: 0xecdcc0, rough: 0.85 }; K.box('stone', TRAV, 0, -1, -19, 34, 10, 14).box('stone', C, 0, 9, -21, 18, 17, 12); for (const x of [-6.6, -3.6, 3.6, 6.6]) K.box('stone', LIME, x, 9, -14.8, 1.1, 14.5, 0.5); K.box('stone', LIME, 0, 23.4, -14.9, 19, 1, 1).box('stone', DARK, 0, 9, -14.9, 3, 5.6, 0.3).gable('stone', 0, 14.8, -14.7, 5, 1.6, 0.8, LIME); K.of('stained').add(new THREE.CircleGeometry(1.7, 24, 0, Math.PI), WHITE, [0, 18.4, -14.9]);
  for (const s of [-1, 1]) { const x = s * 6.4; K.box('stone', C, x, 26, -17.4, 5, 7.5, 5); for (const a of [0, 1, 2, 3]) { const u = a * (Math.PI / 2), q = Math.round(Math.sin(u)), c = Math.round(Math.cos(u)); K.of('stone').add(new THREE.BoxGeometry(1.6, 4, 0.15), DARK, [x + q * 2.5, 29.4, -17.4 + c * 2.5], [0, u, 0]); } K.box('stone', LIME, x, 33.4, -17.4, 5.8, 0.7, 5.8).cyl('stone', C, x, 34, -17.4, 2, 1.9, 1.4, 12); K.of('stone').add(new THREE.SphereGeometry(2, 14, 8, 0, 6.3, 0, 1.57), { color: 0x7f8f95, rough: 0.5 }, [x, 35.4, -17.4]); K.cyl('stone', DARK, x, 37.2, -17.4, 0.08, 0.05, 2, 5); }
  K.of('stone').add(new THREE.CylinderGeometry(0.4, 0.75, 11, 4), { color: 0xb98a6a, rough: 0.7 }, [0, 16.5, -11.5], [0, 0.785, 0]); K.box('stone', TRAV, 0, 9, -11.5, 1.8, 2.2, 1.8);
}
export function campanario(K: Kit) {
  const h = 33; K.box('rock', BRICK, 0, -2, 0, 5.2, h - 7, 5.2); for (const y of [9, 15.5, 22, 27.6]) K.box('stone', LIME, 0, y, 0, 5.6, 0.4, 5.6); for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) K.box('rock', BRICK, x, h - 9, z, 1.0, 7, 1.0); for (let a = 0; a < 4; a++) { const u = a * (Math.PI / 2), q = Math.round(Math.sin(u)), c = Math.round(Math.cos(u)); K.of('stone').add(new THREE.CylinderGeometry(0.16, 0.16, 4.4, 8), MARBLE, [q * 2.2, h - 5.2, c * 2.2]); for (const y of [11, 17.5]) for (const o of [-0.8, 0.8]) K.of('stone').add(new THREE.BoxGeometry(0.8, 2.4, 0.12), DARK, [q * 2.62 + c * o, y + 2, c * 2.62 + q * o], [0, u, 0]); }
  K.box('rock', BRICK, 0, h - 2.6, 0, 5.2, 1.6, 5.2).box('stone', LIME, 0, h - 1, 0, 6, 0.5, 6); K.of('stone').add(new THREE.ConeGeometry(4.2, 2.8, 4), TILE, [0, h + 0.9, 0], [0, 0.785, 0]); K.cyl('stone', DARK, 0, h + 2.2, 0, 0.07, 0.05, 1.8, 5).cyl('stone', { color: 0x6d5a34, metal: 0.6, rough: 0.5 }, 0, h - 5.4, 0, 0.8, 0.5, 1.2, 10);
  K.box('rock', OCHRE, 0, -2, -9, 11, 14, 13).gable('stone', 0, 12, -9, 12, 3.6, 14, TILE).box('rock', DARK, 0, 0, -2.45, 0.1, 0.1, 0.1); K.cyl('rock', OCHRE, 0, -2, -15.5, 4, 4, 12, 16); K.of('stone').add(new THREE.ConeGeometry(4.4, 2.4, 16), TILE, [0, 11.2, -15.5]);
}
