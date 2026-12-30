import * as THREE from 'three';
import { mulberry32 } from '../../shared/math';

/** Ruído de valor periódico: gera texturas que se repetem sem emenda. */
function tileNoise(size: number, cells: number, seed: number) {
  const r = mulberry32(seed), g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(size * size), k = cells / size;
  for (let y = 0; y < size; y++) { const gy = y * k, iy = gy | 0, fy = gy - iy, uy = fy * fy * (3 - 2 * fy), a = iy * cells, b = ((iy + 1) % cells) * cells;
    for (let x = 0; x < size; x++) { const gx = x * k, ix = gx | 0, fx = gx - ix, ux = fx * fx * (3 - 2 * fx), jx = (ix + 1) % cells; out[y * size + x] = (g[a + ix] * (1 - ux) + g[a + jx] * ux) * (1 - uy) + (g[b + ix] * (1 - ux) + g[b + jx] * ux) * uy; } }
  return out;
}
function tileFbm(size: number, cells: number, oct: number, seed: number, gain = 0.5) {
  const o = new Float32Array(size * size); let a = 1, n = 0;
  for (let i = 0; i < oct && cells <= size; i++, cells *= 2, a *= gain) { const t = tileNoise(size, cells, seed + i * 17); n += a; for (let k = 0; k < o.length; k++) o[k] += t[k] * a; }
  for (let k = 0; k < o.length; k++) o[k] /= n; return o;
}
/** RG = normal, B = altura, A = grão independente. */
function detail(size: number, h: Float32Array, grain: Float32Array, strength: number) {
  const d = new Uint8Array(size * size * 4), m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const q = y * size + x, dx = (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)]) * strength, dy = (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x]) * strength, l = 1 / Math.hypot(dx, dy, 1);
    d[q * 4] = (-dx * l * 0.5 + 0.5) * 255; d[q * 4 + 1] = (-dy * l * 0.5 + 0.5) * 255; d[q * 4 + 2] = Math.min(255, h[q] * 255); d[q * 4 + 3] = grain[q] * 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
export interface NoiseSet { fine: THREE.DataTexture; lumps: THREE.DataTexture }
export function makeNoise(): NoiseSet {
  const S = 512, w = new Float32Array(S * S), r = mulberry32(99); for (let i = 0; i < w.length; i++) w[i] = r();
  const f = tileFbm(S, 32, 5, 3, 0.62), l = tileFbm(S, 5, 6, 40, 0.5);
  return { fine: detail(S, f, w, 9), lumps: detail(S, l, tileFbm(S, 11, 4, 77), 14) };
}

export function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; }
export function canvasTex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Converte um mapa de altura (canal R) em normal map. */
export function normalFromHeight(c: HTMLCanvasElement, strength: number) {
  const w = c.width, h = c.height, s = c.getContext('2d')!.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h * 4);
  const H = (x: number, y: number) => s[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = 1 / Math.hypot(dx, dy, 1), q = ((h - 1 - y) * w + x) * 4; o[q] = (-dx * l * 0.5 + 0.5) * 255; o[q + 1] = (dy * l * 0.5 + 0.5) * 255; o[q + 2] = (l * 0.5 + 0.5) * 255; o[q + 3] = 255; }
  const t = new THREE.DataTexture(o, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
