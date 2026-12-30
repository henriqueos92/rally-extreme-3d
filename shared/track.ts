import { clamp, fbm, hash2, lerp, mulberry32, ridged, smoothstep, valueNoise } from './math';
import { ASPHALT, DIRT, ICE, PACKED } from './surfaces';
import type { TrackDef } from './tracks';

export const WORLD_SIZE = 1280;
export const GRID = 1024;
export const CELL = WORLD_SIZE / GRID;
const HALF = WORLD_SIZE / 2;
const V = GRID + 1;

export interface Tree { x: number; y: number; z: number; h: number; r: number; rot: number; kind: number; solid: boolean }
export interface Rock { x: number; y: number; z: number; r: number; rot: number; solid: boolean }
/** kind: 0 guard-rail, 1 barreira de patrocinador, 2 muro de neve/fardos */
export interface Barrier { x: number; y: number; z: number; yaw: number; len: number; kind: number }
export interface Prop { type: 'chevron' | 'stand' | 'chalet' | 'tent' | 'arch' | 'crowd' | 'pole' | 'flag' | 'sign'; x: number; y: number; z: number; yaw: number; w?: number; dir?: number; idx?: number }

export interface GroundSample { h: number; nx: number; ny: number; nz: number; w: Float32Array }
export const newGroundSample = (): GroundSample => ({ h: 0, nx: 0, ny: 1, nz: 0, w: new Float32Array(5) });

/**
 * Geração determinística da pista: percurso, relevo, superfícies e obstáculos.
 * O mesmo código roda no navegador e no servidor, portanto nada disso trafega pela rede.
 */
export class Track {
  readonly def: TrackDef;
  /** Amostras do eixo da pista, espaçadas de ~1 m. */
  n = 0; length = 0; step = 1;
  px!: Float32Array; py!: Float32Array; pz!: Float32Array;
  tx!: Float32Array; tz!: Float32Array; hw!: Float32Array; curv!: Float32Array;
  surf!: Uint8Array;
  startIndex = 0;
  heights = new Float32Array(V * V);
  /** RGBA: compactada, gelo, asfalto, terra; o restante é neve fofa. */
  mask = new Uint8Array(V * V * 4);
  /** Distância lateral assinada ao eixo (m), limitada a ±60. */
  lateral = new Float32Array(V * V);
  trees: Tree[] = []; rocks: Rock[] = []; barriers: Barrier[] = []; props: Prop[] = [];

  constructor(def: TrackDef) {
    this.def = def;
    this.buildSpline();
    this.buildTerrain();
    this.buildObjects();
  }

  private buildSpline() {
    const P = this.def.points, m = P.length;
    const dense: number[][] = [];
    for (let i = 0; i < m; i++) {
      const a = P[(i + m - 1) % m], b = P[i], c = P[(i + 1) % m], d = P[(i + 2) % m];
      // Catmull-Rom centrípeta (evita laços em pontos desiguais)
      const t0 = 0, t1 = t0 + Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
      const t2 = t1 + Math.sqrt(Math.hypot(c[0] - b[0], c[1] - b[1]));
      const t3 = t2 + Math.sqrt(Math.hypot(d[0] - c[0], d[1] - c[1]));
      for (let k = 0; k < 200; k++) {
        const t = t1 + (t2 - t1) * (k / 200), out: number[] = [];
        for (let q = 0; q < 4; q++) {
          const A1 = ((t1 - t) * a[q] + (t - t0) * b[q]) / (t1 - t0), A2 = ((t2 - t) * b[q] + (t - t1) * c[q]) / (t2 - t1);
          const A3 = ((t3 - t) * c[q] + (t - t2) * d[q]) / (t3 - t2);
          const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
          out.push(((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1));
        }
        dense.push(out);
      }
    }
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const L = cum[cum.length - 1], n = Math.round(L);
    this.length = L; this.n = n; this.step = L / n;
    const f = () => new Float32Array(n);
    this.px = f(); this.py = f(); this.pz = f(); this.tx = f(); this.tz = f(); this.hw = f(); this.curv = f(); this.surf = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * this.step;
      while (cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = dense[j], b = dense[(j + 1) % dense.length];
      this.px[i] = lerp(a[0], b[0], t); this.pz[i] = lerp(a[1], b[1], t);
      this.py[i] = lerp(a[2], b[2], t); this.hw[i] = lerp(a[3], b[3], t);
    }
    const lake = this.def.lake;
    if (lake) for (let i = 0; i < n; i++) {
      const e = this.lakeValue(this.px[i], this.pz[i]);
      this.py[i] = lerp(lake.level, this.py[i], smoothstep(0.98, 1.5, e));
    }
    const yaw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      const dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l; yaw[i] = Math.atan2(dx, dz);
    }
    const raw = f();
    for (let i = 0; i < n; i++) {
      let d = yaw[(i + 4) % n] - yaw[(i + n - 4) % n];
      if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      raw[i] = d / (8 * this.step);
    }
    for (let i = 0; i < n; i++) {
      let s = 0; for (let k = -6; k <= 6; k++) s += raw[(i + k + n) % n];
      this.curv[i] = s / 13;
    }
    for (const [at, h, up, down] of this.def.jumps) {
      const c = Math.round(at * n);
      for (let k = -Math.round(up); k <= down; k++) {
        const t = k < 0 ? 1 + k / up : 1 - k / down;
        this.py[(c + k + n) % n] += h * (k < 0 ? t * t * (2 - t) : t * t * (3 - 2 * t));
      }
    }
    this.surf.fill(PACKED);
    for (const [a, b, s] of this.def.spans) for (let i = Math.floor(a * n); i < Math.min(n, Math.ceil(b * n)); i++) this.surf[i] = s;
    for (let i = 0; i < n; i++) if (this.lakeValue(this.px[i], this.pz[i]) < 1.04) this.surf[i] = ICE;
    this.startIndex = Math.round(this.def.startOffset / this.step) % n;
  }

  /** <1 dentro do lago. */
  lakeValue(x: number, z: number) {
    const k = this.def.lake; if (!k) return 99;
    const dx = (x - k.x) / k.rx, dz = (z - k.z) / k.rz;
    return Math.sqrt(dx * dx + dz * dz) + 0.10 * (valueNoise(x * 0.025, z * 0.025, 77) - 0.5);
  }

  private buildTerrain() {
    const { n, def } = this, seed = def.seed;
    // 1. campo suave de altitude derivado da própria pista
    const C = 129, coarse = new Float32Array(C * C), cdist = new Float32Array(C * C);
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      const x = -HALF + (i / (C - 1)) * WORLD_SIZE, z = -HALF + (j / (C - 1)) * WORLD_SIZE;
      let sw = 0, s = 0, md = 1e9;
      for (let k = 0; k < n; k += 12) {
        const dx = x - this.px[k], dz = z - this.pz[k], r2 = dx * dx + dz * dz, d2 = r2 + 500, w = 1 / (d2 * Math.sqrt(d2));
        sw += w; s += w * this.py[k]; if (r2 < md) md = r2;
      }
      coarse[j * C + i] = s / sw; cdist[j * C + i] = Math.sqrt(md);
    }
    // 2. amostra da pista mais próxima de cada vértice
    const near = new Int32Array(V * V).fill(-1), nd = new Float32Array(V * V).fill(1e9), R = 62, rc = Math.ceil(R / CELL);
    for (let k = 0; k < n; k += 2) {
      const ci = Math.round((this.px[k] + HALF) / CELL), cj = Math.round((this.pz[k] + HALF) / CELL);
      for (let j = Math.max(0, cj - rc); j <= Math.min(GRID, cj + rc); j++) {
        const dz = j * CELL - HALF - this.pz[k];
        for (let i = Math.max(0, ci - rc); i <= Math.min(GRID, ci + rc); i++) {
          const dx = i * CELL - HALF - this.px[k], d = dx * dx + dz * dz, q = j * V + i;
          if (d < nd[q]) { nd[q] = d; near[q] = k; }
        }
      }
    }
    const H = this.heights;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const q = j * V + i, x = i * CELL - HALF, z = j * CELL - HALF;
      const gx = (i / GRID) * (C - 1), gz = (j / GRID) * (C - 1), ix = Math.min(C - 2, gx | 0), iz = Math.min(C - 2, gz | 0), fx = gx - ix, fz = gz - iz, o = iz * C + ix;
      const base = (coarse[o] * (1 - fx) + coarse[o + 1] * fx) * (1 - fz) + (coarse[o + C] * (1 - fx) + coarse[o + C + 1] * fx) * fz;
      const cd = (cdist[o] * (1 - fx) + cdist[o + 1] * fx) * (1 - fz) + (cdist[o + C] * (1 - fx) + cdist[o + C + 1] * fx) * fz;
      const k0 = near[q];
      let dist = 62, lat = 62, yr = 0, hw = 0, s = 0;
      if (k0 >= 0) {
        // refina a projeção no eixo
        const along = (x - this.px[k0]) * this.tx[k0] + (z - this.pz[k0]) * this.tz[k0];
        s = k0 + along / this.step;
        const a = ((Math.floor(s) % n) + n) % n, b = (a + 1) % n, t = s - Math.floor(s);
        const cx = lerp(this.px[a], this.px[b], t), cz = lerp(this.pz[a], this.pz[b], t);
        const sgn = (x - cx) * this.tz[a] - (z - cz) * this.tx[a];
        dist = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2); lat = sgn < 0 ? -dist : dist;
        yr = lerp(this.py[a], this.py[b], t); hw = lerp(this.hw[a], this.hw[b], t);
        s = a;
        // inclinação lateral favorável nas curvas (limitada)
        yr += clamp(lat, -hw - 2, hw + 2) * clamp(-this.curv[a] * 1.6, -0.05, 0.05) * (this.lakeValue(x, z) < 1.2 ? 0 : 1);
      }
      const far = smoothstep(18, 150, cd), near01 = smoothstep(10, 60, cd);
      const rad = Math.max(Math.abs(x), Math.abs(z)), edge = smoothstep(400, 640, Math.sqrt(x * x + z * z) * 0.55 + rad * 0.55);
      let nat = base + near01 * 5 * fbm(x * 0.012, z * 0.012, seed + 40, 4) + 1.1 * fbm(x * 0.05, z * 0.05, seed + 50, 3)
        + far * (4 + 20 * (fbm(x * 0.0055, z * 0.0055, seed, 4) + 0.25));
      if (edge > 0) nat += edge * (40 + 125 * ridged(x * 0.0038, z * 0.0038, seed + 9, 4) + 6 * fbm(x * 0.03, z * 0.03, seed + 12, 3));
      const lv = this.lakeValue(x, z);
      if (def.lake) nat = lerp(def.lake.level, Math.max(nat, def.lake.level + Math.min(lv - 1, 0.5) * 7), smoothstep(1.0, 1.55, lv));
      let h = nat;
      const e = dist - hw;
      let onRoad = 0;
      if (k0 >= 0) {
        const lk = smoothstep(1.0, 1.25, lv), t = smoothstep(1.2, 28, e);
        const start = this.surf[s] === ASPHALT ? 0.45 : 1;
        const ridge = Math.exp(-(((e - 1.9) / 1.25) ** 2)) * (0.35 + 0.75 * valueNoise(x * 0.16, z * 0.16, seed + 3)) * start;
        h = lerp(yr, nat, lv < 1 ? 1 : t) + ridge * lk;
        onRoad = 1 - smoothstep(-0.7, 0.9, e + 0.8 * (valueNoise(x * 0.35, z * 0.35, seed + 5) - 0.5));
      }
      H[q] = Math.round(h * 512) / 512; // quantização: absorve diferenças de arredondamento entre motores JS
      this.lateral[q] = clamp(lat, -62, 62);
      // superfícies
      const sf = k0 >= 0 ? this.surf[s] : PACKED;
      let ice = 0, asph = 0, dirt = 0, pack = onRoad;
      const p1 = valueNoise(x * 0.09, z * 0.09, seed + 21), p2 = valueNoise(x * 0.31, z * 0.31, seed + 22);
      if (lv < 1.02) {
        const open = smoothstep(0.30, 0.48, p1 * 0.7 + p2 * 0.3) * smoothstep(1.02, 0.96, lv);
        ice = Math.max(open * 0.96, onRoad * 0.82); pack = onRoad * (1 - ice);
      } else if (onRoad > 0) {
        if (sf === ASPHALT) { asph = onRoad * smoothstep(0.25, 0.5, p1 * 0.5 + p2 * 0.5); pack = onRoad - asph; }
        else if (sf === DIRT) { dirt = onRoad * smoothstep(0.22, 0.5, p1 * 0.5 + p2 * 0.5); pack = onRoad - dirt; }
        else if (sf === ICE) { ice = onRoad * smoothstep(0.28, 0.5, p1 * 0.6 + p2 * 0.4); pack = onRoad - ice; }
        else { ice = onRoad * 0.8 * smoothstep(0.76, 0.88, p1 * 0.75 + p2 * 0.25); pack = onRoad - ice; }
      }
      const o4 = q * 4;
      this.mask[o4] = pack * 255; this.mask[o4 + 1] = ice * 255; this.mask[o4 + 2] = asph * 255; this.mask[o4 + 3] = dirt * 255;
    }
    // 3. suaviza apenas fora da pista (remove vincos no eixo medial de curvas fechadas)
    const tmp = new Float32Array(H.length);
    for (let it = 0; it < 3; it++) {
      tmp.set(H);
      for (let j = 1; j < GRID; j++) for (let i = 1; i < GRID; i++) {
        const q = j * V + i, w = smoothstep(9, 14, Math.abs(this.lateral[q]));
        if (w > 0 && Math.abs(this.lateral[q]) < 61) H[q] = lerp(tmp[q], (tmp[q - 1] + tmp[q + 1] + tmp[q - V] + tmp[q + V]) / 4, w);
      }
    }
  }

  heightAt(x: number, z: number) {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 0.001), gz = clamp((z + HALF) / CELL, 0, GRID - 0.001);
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, q = j * V + i, H = this.heights;
    return (H[q] * (1 - fx) + H[q + 1] * fx) * (1 - fz) + (H[q + V] * (1 - fx) + H[q + V + 1] * fx) * fz;
  }

  /** Altura, normal e pesos de superfície (interpolados) em um ponto. */
  sample(x: number, z: number, out: GroundSample) {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 0.001), gz = clamp((z + HALF) / CELL, 0, GRID - 0.001);
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, q = j * V + i, H = this.heights;
    const a = H[q], b = H[q + 1], c = H[q + V], d = H[q + V + 1];
    out.h = (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
    const dx = ((b - a) * (1 - fz) + (d - c) * fz) / CELL, dz = ((c - a) * (1 - fx) + (d - b) * fx) / CELL;
    const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
    out.nx = -dx * l; out.ny = l; out.nz = -dz * l;
    const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz, M = this.mask;
    let s = 0;
    for (let k = 0; k < 4; k++) {
      const v = (M[q * 4 + k] * w00 + M[(q + 1) * 4 + k] * w10 + M[(q + V) * 4 + k] * w01 + M[(q + V + 1) * 4 + k] * w11) / 255;
      out.w[k] = v; s += v;
    }
    out.w[4] = Math.max(0, 1 - s);
    return out;
  }

  /** Índice da amostra mais próxima. Com `hint`, procura só na vizinhança. */
  nearest(x: number, z: number, hint = -1, range = 40) {
    let best = 0, bd = 1e12;
    const from = hint < 0 ? 0 : hint - range, to = hint < 0 ? this.n : hint + range, st = hint < 0 ? 3 : 1;
    for (let k = from; k < to; k += st) {
      const i = ((k % this.n) + this.n) % this.n, dx = x - this.px[i], dz = z - this.pz[i], d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  lateralAt(x: number, z: number, i: number) { return (x - this.px[i]) * this.tz[i] - (z - this.pz[i]) * this.tx[i]; }

  /** Ponto na pista: índice e deslocamento lateral. */
  pointAt(i: number, lat: number) {
    i = ((Math.round(i) % this.n) + this.n) % this.n;
    const x = this.px[i] + this.tz[i] * lat, z = this.pz[i] - this.tx[i] * lat;
    return { x, y: this.heightAt(x, z), z, yaw: Math.atan2(this.tx[i], this.tz[i]) };
  }

  /** Posição no grid de largada: três colunas alternadas. */
  gridSlot(slot: number) {
    const col = slot % 3, row = Math.floor(slot / 3);
    return this.pointAt(this.startIndex - 6 - row * 7.5 - col * 2.2, (col - 1) * 3.7);
  }

  private buildObjects() {
    const rng = mulberry32(this.def.seed * 31 + 7), { n } = this;
    // Barreiras: reta de largada e parte externa das curvas fechadas
    const seg = 4;
    const occupied = (x: number, z: number, m: number) => Math.abs(this.lateral[Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL)]) < m;
    for (let i = 0; i < n; i += seg) {
      const mid = (i + 2) % n, k = this.curv[mid], startZone = ((i - this.startIndex + n + 105) % n) < 150;
      const lake = this.lakeValue(this.px[mid], this.pz[mid]) < 1.1;
      const sides: [number, number][] = [];
      if (startZone) sides.push([1, 1], [-1, 1]);
      else if (!lake && Math.abs(k) > 0.0135) sides.push([k > 0 ? -1 : 1, Math.floor(i / 60) % 3 === 0 ? 2 : 0]);
      for (const [sd, kind] of sides) {
        const off = this.hw[mid] + (startZone ? 1.3 : 2.5), p = this.pointAt(mid, sd * off);
        // comprimento corrigido pelo raio para não abrir frestas
        const len = seg * this.step * (1 + Math.abs(k) * off) + 0.05;
        if (occupied(p.x, p.z, this.hw[mid] + 0.6)) continue;
        this.barriers.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, len, kind });
      }
    }
    // Setas de curva
    for (let i = 0; i < n; i += 1) {
      const k = this.curv[i];
      if (Math.abs(k) > 0.0165 && i % 13 === 0 && this.lakeValue(this.px[i], this.pz[i]) > 1.1) {
        const sd = k > 0 ? -1 : 1, p = this.pointAt(i, sd * (this.hw[i] + 4.2));
        if (!occupied(p.x, p.z, this.hw[i] + 2)) this.props.push({ type: 'chevron', ...p, dir: k > 0 ? 1 : -1 });
      }
      if (i % 50 === 25 && Math.abs(k) < 0.0135) for (const sd of [-1, 1]) {
        const p = this.pointAt(i, sd * (this.hw[i] + 1.7)); this.props.push({ type: 'pole', ...p });
      }
    }
    // Área de largada
    const S = this.startIndex;
    this.props.push({ type: 'arch', ...this.pointAt(S, 0), w: this.hw[S] + 2 });
    for (let q = 0; q < 4; q++) this.props.push({ type: 'stand', ...this.pointAt(S - 62 + q * 24, this.hw[S] + 9.5), dir: 1 });
    for (let q = 0; q < 6; q++) this.props.push({ type: 'tent', ...this.pointAt(S - 80 + q * 13, -this.hw[S] - 11), dir: -1, idx: q });
    for (let q = 0; q < 16; q++) for (const sd of [-1, 1]) this.props.push({ type: 'flag', ...this.pointAt(S - 90 + q * 9, sd * (this.hw[S] + 2.6)), idx: q });
    // Público atrás das barreiras
    for (let q = 0; q < 90; q++) {
      const sd = rng() < 0.65 ? -1 : 1, p = this.pointAt(S - 85 + rng() * 125, sd * (this.hw[S] + 3.2 + rng() * 2.6));
      this.props.push({ type: 'crowd', ...p, yaw: p.yaw - sd * Math.PI / 2 + (rng() - 0.5) * 0.9, idx: Math.floor(rng() * 1000) });
    }
    for (let i = 0; i < n; i += 9) {
      const k = this.curv[i];
      if (Math.abs(k) > 0.015 && this.lakeValue(this.px[i], this.pz[i]) > 1.2 && rng() < 0.75) {
        const sd = k > 0 ? -1 : 1;
        for (let c = 0; c < 3; c++) {
          const p = this.pointAt(i + rng() * 8, sd * (this.hw[i] + 6 + rng() * 5));
          if (!occupied(p.x, p.z, this.hw[i] + 4.5)) this.props.push({ type: 'crowd', ...p, yaw: p.yaw - sd * Math.PI / 2 + (rng() - 0.5), idx: Math.floor(rng() * 1000) });
        }
      }
    }
    // Chalés, com clareira
    const clear: [number, number, number][] = [];
    let guard = 0;
    while (this.props.filter((p) => p.type === 'chalet').length < 14 && guard++ < 600) {
      const i = Math.floor(rng() * n), sd = rng() < 0.5 ? -1 : 1, d = 24 + rng() * 26, p = this.pointAt(i, sd * d);
      if (occupied(p.x, p.z, 21) || this.lakeValue(p.x, p.z) < 1.35 || Math.max(Math.abs(p.x), Math.abs(p.z)) > 560) continue;
      if (clear.some((c) => Math.hypot(c[0] - p.x, c[1] - p.z) < 26)) continue;
      const slope = Math.abs(this.heightAt(p.x + 5, p.z) - this.heightAt(p.x - 5, p.z)) + Math.abs(this.heightAt(p.x, p.z + 5) - this.heightAt(p.x, p.z - 5));
      if (slope > 4) continue;
      const g = newGroundSample(); let low = 1e9;
      for (const [a, b] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) low = Math.min(low, this.sample(p.x + a, p.z + b, g).h);
      this.props.push({ type: 'chalet', x: p.x, y: low, z: p.z, yaw: p.yaw - sd * Math.PI / 2 + (rng() - 0.5) * 0.5, idx: i });
      clear.push([p.x, p.z, 13]);
    }
    const startP = this.pointAt(S - 25, 0);
    // Árvores: grade com perturbação, densidade por ruído
    const spacing = 6.2, cnt = Math.floor(WORLD_SIZE / spacing), g = newGroundSample();
    for (let j = 1; j < cnt - 1; j++) for (let i = 1; i < cnt - 1; i++) {
      const x = -HALF + (i + hash2(i, j, 5) * 0.95) * spacing, z = -HALF + (j + hash2(i, j, 6) * 0.95) * spacing;
      const q = Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL), d = Math.abs(this.lateral[q]);
      if (d < 11.5 || this.lakeValue(x, z) < 1.12) continue;
      const dens = 0.5 + 0.62 * fbm(x * 0.011, z * 0.011, 300 + this.def.seed, 3) + (d < 40 ? 0.20 : 0) - smoothstep(480, 640, Math.max(Math.abs(x), Math.abs(z))) * 0.35;
      if (hash2(i, j, 7) > dens) continue;
      if (Math.abs((x - startP.x) * this.tz[S] - (z - startP.z) * this.tx[S]) < 27 && Math.abs((x - startP.x) * this.tx[S] + (z - startP.z) * this.tz[S]) < 85) continue;
      if (clear.some((c) => (c[0] - x) ** 2 + (c[1] - z) ** 2 < c[2] * c[2])) continue;
      this.sample(x, z, g);
      if (g.ny < 0.74) continue;
      const age = hash2(i, j, 8), h = 5 + age * age * 11 + hash2(i, j, 9) * 3;
      this.trees.push({ x, y: g.h - 0.15, z, h, r: 0.10 + h * 0.013, rot: hash2(i, j, 10) * 6.283, kind: Math.floor(hash2(i, j, 11) * 3), solid: d < 45 });
    }
    // Rochas
    for (let q = 0; q < 1500; q++) {
      const x = (rng() - 0.5) * (WORLD_SIZE - 30), z = (rng() - 0.5) * (WORLD_SIZE - 30), r = 0.4 + rng() ** 3 * 2.6, rot = rng() * 6.283;
      const lat = Math.abs(this.lateral[Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL)]);
      if (lat < 10.5 + r || this.lakeValue(x, z) < 1.05) continue;
      if (Math.hypot(x - startP.x, z - startP.z) < 90 && lat < 30) continue;
      this.rocks.push({ x, y: this.heightAt(x, z) - r * 0.25, z, r, rot, solid: lat < 45 });
    }
  }
}
