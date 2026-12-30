import { clamp, fbm, hash2, lerp, mulberry32, ridged, smoothstep, valueNoise } from './math';
import { AQUEDUCT, BUILDINGS, LANDMARKS, type LandmarkType } from './landmarks';
import { ASPHALT, DIRT, ICE, PACKED, SURFACE_FX, SURFACE_SETS, type Surface, type Theme } from './surfaces';
import type { TrackDef } from './tracks';

export const WORLD_SIZE = 1280;
export const GRID = 1024;
export const CELL = WORLD_SIZE / GRID;
const HALF = WORLD_SIZE / 2;
const V = GRID + 1;

export interface Tree { x: number; y: number; z: number; h: number; r: number; rot: number; kind: number; solid: boolean }
export interface Rock { x: number; y: number; z: number; r: number; rot: number; solid: boolean }
/** kind: 0 guard-rail, 1 barreira de patrocinador, 2 fardos, 3 parapeito de ponte */
export interface Barrier { x: number; y: number; z: number; yaw: number; len: number; kind: number }
export interface Prop { type: 'chevron' | 'stand' | 'chalet' | 'tent' | 'arch' | 'crowd' | 'pole' | 'flag' | 'sign' | 'lamp' | 'column' | 'cafe'; x: number; y: number; z: number; yaw: number; w?: number; dir?: number; idx?: number }

export interface Building { x: number; y: number; z: number; yaw: number; kind: number; solid: boolean; tint: number }
export interface Placed { type: LandmarkType; name: string; x: number; y: number; z: number; yaw: number; s: number; turn: number }
export interface SolidBox { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; tip: boolean }
/** Trecho da pista sobre o rio: índices inicial e final. */
export interface Bridge { from: number; to: number; style: string }
/** Relevo por cenário: ondulação perto e longe, morros na borda e o cordão na beira da pista. */
const RELIEF: Record<Theme, { near: number; fine: number; far: [number, number]; edge: [number, number]; ridge: number }> = {
  neve: { near: 5, fine: 1.1, far: [4, 20], edge: [40, 125], ridge: 1 },
  cidade: { near: 0.7, fine: 0.12, far: [0, 2], edge: [2, 16], ridge: 0 },
  deserto: { near: 2.2, fine: 0.5, far: [2, 5], edge: [8, 62], ridge: 0.35 },
};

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
  buildings: Building[] = []; landmarks: Placed[] = []; solids: SolidBox[] = []; bridges: Bridge[] = [];
  readonly theme: Theme; readonly surfaces: Surface[]; readonly fx: number[];

  /** Só o traçado (para desenhar mapas), sem relevo nem obstáculos. */
  static outline(def: TrackDef) { return new Track(def, false); }
  constructor(def: TrackDef, full = true) {
    this.def = def; this.theme = def.theme ?? 'neve'; this.surfaces = SURFACE_SETS[this.theme]; this.fx = SURFACE_FX[this.theme];
    this.buildSpline();
    if (!full) { this.heights = this.lateral = new Float32Array(0); this.mask = new Uint8Array(0); return; }
    this.placeLandmarks();
    this.buildTerrain();
    this.buildObjects();
    this.grid.clear(); this.indexed = 0; // só serve durante a geração; refeito sob demanda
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

  /** Distância ao eixo do rio (m). */
  riverDist(x: number, z: number) {
    const r = this.def.river; if (!r) return 1e9; let m = 1e18;
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1], [bx, bz] = r.points[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1), dx = x - ax - ex * t, dz = z - az - ez * t;
      m = Math.min(m, dx * dx + dz * dz);
    }
    return Math.sqrt(m);
  }
  /** Distância à linha da costa (m): positiva em terra, negativa no mar. */
  seaDist(x: number, z: number) {
    const s = this.def.sea; if (!s) return 1e9;
    return s.x + 26 * fbm(z * 0.011, 4, this.def.seed + 71, 3) + 260 * (smoothstep(s.z1 - 20, s.z1 + 130, z) + smoothstep(s.z0 + 20, s.z0 - 130, z)) - x;
  }
  /** Distância à área ocupada por um monumento (0 dentro). */
  private landmarkDist(p: Placed, x: number, z: number) {
    const i = LANDMARKS[p.type], c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, u = Math.abs(dx * c - dz * s) - i.hx * p.s, v = Math.abs(dx * s + dz * c) - i.hz * p.s;
    return Math.sqrt(Math.max(u, 0) ** 2 + Math.max(v, 0) ** 2);
  }
  nearLandmark(x: number, z: number, m: number) { return this.landmarks.some((p) => this.landmarkDist(p, x, z) < m); }
  /** Força do paredão (0 a 1) na fração `f` do percurso e altura dele. */
  private canyon(f: number): [number, number] { for (const [a, b, h] of this.def.canyons ?? []) if (f > a && f < b) return [smoothstep(a, a + 0.022, f) * smoothstep(b, b - 0.022, f), h]; return [0, 0]; }

  private placeLandmarks() {
    const { n } = this;
    for (const l of this.def.landmarks ?? []) {
      const i = LANDMARKS[l.type]; let x = l.x ?? 0, z = l.z ?? 0, yaw = l.yaw ?? 0;
      if (l.at !== undefined) {
        const k = Math.round(l.at * n) % n, lat = l.lat ?? 0, sd = Math.sign(lat); x = this.px[k] + this.tz[k] * lat; z = this.pz[k] - this.tx[k] * lat;
        yaw = sd ? Math.atan2(-this.tz[k] * sd, this.tx[k] * sd) : Math.atan2(this.tx[k], this.tz[k]);
      }
      this.landmarks.push({ type: l.type, name: l.name ?? i.name, x, y: this.py[this.nearest(x, z)], z, yaw, s: l.s ?? 1, turn: l.turn ?? 0 });
    }
    if (!this.def.river) return;
    // pontes: trechos contíguos em que o eixo está sobre a água
    const over = (i: number) => this.riverDist(this.px[(i + n) % n], this.pz[(i + n) % n]) < this.def.river!.half + 4;
    for (let i = 0; i < n; i++) if (over(i) && !over(i - 1)) { let k = i; while (over(k + 1)) k++; this.bridges.push({ from: i, to: k, style: this.def.river.bridges[this.bridges.length] ?? 'iena' }); }
  }

  private buildTerrain() {
    const rel = RELIEF[this.theme], snow = this.theme === 'neve', city = this.theme === 'cidade', river = this.def.river;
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
    const H = this.heights; let by: Placed[] = [];
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      if (i % 64 === 0) { const x0 = (i + 32) * CELL - HALF, z0 = j * CELL - HALF; by = this.landmarks.filter((p) => Math.abs(x0 - p.x) < 175 + 33 * CELL && Math.abs(z0 - p.z) < 175); } // só os monumentos desta faixa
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
      let nat = base + near01 * rel.near * fbm(x * 0.012, z * 0.012, seed + 40, 4) + rel.fine * fbm(x * 0.05, z * 0.05, seed + 50, 3)
        + far * (rel.far[0] + rel.far[1] * (fbm(x * 0.0055, z * 0.0055, seed, 4) + 0.25));
      if (this.theme === 'deserto') { // dunas: crista viva, atravessadas ao vento
        const w = 14 * fbm(x * 0.009, z * 0.009, seed + 31, 2), u = (x * 0.8 + z * 0.6 + w) / 74, d = u - Math.floor(u), crest = d < 0.7 ? d / 0.7 : (1 - d) / 0.3;
        nat += near01 * (1.2 + 6.5 * far) * crest * crest * (3 - 2 * crest) * smoothstep(0.3, 0.6, valueNoise(x * 0.008, z * 0.008, seed + 33));
      }
      if (edge > 0) nat += edge * (rel.edge[0] + rel.edge[1] * ridged(x * 0.0038, z * 0.0038, seed + 9, 4) + 6 * fbm(x * 0.03, z * 0.03, seed + 12, 3));
      const sea = this.seaDist(x, z);
      if (sea < 90) { const beach = def.sea!.level + (sea < 0 ? Math.max(-9, sea * 0.16) : sea * 0.055 + 2.6 * smoothstep(6, 26, sea) * (0.4 + valueNoise(x * 0.03, z * 0.03, seed + 72))); nat = lerp(beach, nat, smoothstep(30, 90, sea)); }
      const lv = this.lakeValue(x, z);
      if (def.lake) nat = lerp(def.lake.level, Math.max(nat, def.lake.level + Math.min(lv - 1, 0.5) * 7), smoothstep(1.0, 1.55, lv));
      const e = dist - hw; let [cw, ch] = k0 >= 0 ? this.canyon(s / n) : [0, 0];
      // o cânion se abre diante de Petra
      for (const p of by) if (p.type === 'petra' && Math.abs(x - p.x) < 110 && Math.abs(z - p.z) < 110) { const c = Math.cos(p.yaw), q = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, u = Math.abs(dx * c - dz * q), v = dx * q + dz * c; if (v > -6 && v < 85) { const o = smoothstep(27, 41, u); cw *= o; nat = lerp(lerp(p.y, nat, o), nat, smoothstep(55, 85, v)); } }
      if (cw > 0) { const q1 = valueNoise(x * 0.05, z * 0.05, seed + 61), top = yr + ch * cw * (0.62 + 0.5 * q1 + 0.25 * valueNoise(x * 0.17, z * 0.17, seed + 62)); nat = Math.max(nat, lerp(top, nat, smoothstep(34, 60, e))); }
      const rd0 = river ? this.riverDist(x, z) : 1e9; let pad = 99, padKind = '';
      for (const p of by) {
        if (p.type === 'sao-pedro') { const c = Math.cos(p.yaw), q = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, d = (Math.hypot((dx * c - dz * q) / 66, (dx * q + dz * c - 112) / 60) - 1) * 60; if (d < 5 && rd0 > 40) { pad = Math.min(pad, Math.max(0, d)); padKind = 'pedra'; } } const kind = LANDMARKS[p.type].pad; if (!kind || Math.abs(x - p.x) > 170 || Math.abs(z - p.z) > 170) continue; const d = this.landmarkDist(p, x, z); if (d < 24) nat = lerp(p.y, nat, smoothstep(2, 24, d)); if (d < pad) { pad = d; padKind = kind; } }
      const rd = rd0, bridge = river ? rd < river.half + 5 : false;
      if (river && rd < river.half + 4) nat = lerp(river.level - 3, nat, smoothstep(river.half - 1, river.half + 2.4, rd));
      let h = nat;
      let onRoad = 0;
      if (k0 >= 0) {
        const lk = smoothstep(1.0, 1.25, lv), t = bridge ? smoothstep(1.5, 3.4, e) : cw > 0 ? lerp(smoothstep(1.2, 28, e), smoothstep(1.6, 9.5 + 3 * valueNoise(x * 0.11, z * 0.11, seed + 63), e), Math.min(1, cw * 2)) : smoothstep(1.2, city ? 16 : 28, e);
        const start = (this.surf[s] === ASPHALT ? 0.45 : 1) * rel.ridge;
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
      if (city) {
        // calçada nas ruas; grama encosta direto no saibro dos parques
        if (sf === ASPHALT) { asph = onRoad; pack = 0; } else if (sf === DIRT) { dirt = onRoad; pack = 0; }
        const off = 1 - onRoad, walk = sf === DIRT ? 0 : 1 - smoothstep(9.8, 10.8, e);
        ice = off * Math.max(k0 >= 0 ? walk : 0, padKind === 'pedra' ? 1 - smoothstep(4, 8, pad) : 0, river ? 1 - smoothstep(river.half + 9, river.half + 11, rd) : 0);
        for (const [cx, cz, hx, hz] of def.lawns ?? []) { const u = Math.abs(x - cx), v = Math.abs(z - cz); if (u > hx || v > hz || pad < 3) continue; const cell = ((v + 0.01) % 21) < 3.2 || u > hx - 3.4 || v > hz - 2.5 || (u > 24.5 && u < 28); if (cell) dirt += Math.max(0, off - ice); }
        if (padKind === 'saibro') { const g = Math.max(0, off - ice) * (1 - smoothstep(2, 9, pad)) * smoothstep(0.2, 0.5, p1 * 0.4 + p2 * 0.3 + 0.25); dirt += g; }
      } else if (!snow) {
        const drift = onRoad * smoothstep(0.60, 0.80, p1 * 0.7 + p2 * 0.3);
        if (sf === ASPHALT) { ice = drift * 0.75; asph = (onRoad - ice) * smoothstep(0.12, 0.35, p1 * 0.5 + p2 * 0.5); pack = onRoad - ice - asph; }
        else if (sf === DIRT) { ice = drift * 0.4; dirt = (onRoad - ice) * smoothstep(0.2, 0.45, p1 * 0.5 + p2 * 0.5); pack = onRoad - ice - dirt; }
        else { ice = drift; pack = onRoad - ice; }
      } else if (lv < 1.02) {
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
    const theme = this.theme, snow = theme === 'neve', city = theme === 'cidade', overRiver = (i: number) => this.bridges.some((b) => i >= b.from - 4 && i <= b.to + 4);
    this.placeSolids();
    const rng = mulberry32(this.def.seed * 31 + 7), { n } = this;
    // Barreiras: reta de largada e parte externa das curvas fechadas
    const seg = 4;
    const occupied = (x: number, z: number, m: number) => Math.abs(this.lateral[Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL)]) < m;
    for (let i = 0; i < n; i += seg) {
      const mid = (i + 2) % n, k = this.curv[mid], startZone = ((i - this.startIndex + n + 105) % n) < 150;
      const lake = this.lakeValue(this.px[mid], this.pz[mid]) < 1.1;
      const sides: [number, number][] = [];
      if (overRiver(mid)) sides.push([1, 3], [-1, 3]);
      else if (this.canyon(mid / n)[0] > 0.2) continue;
      else if (startZone) sides.push([1, 1], [-1, 1]);
      else if (!lake && Math.abs(k) > 0.0135) sides.push([k > 0 ? -1 : 1, Math.floor(i / 60) % 3 === 0 ? 2 : city ? (this.nearLandmark(this.px[i], this.pz[i], 45) ? 2 : 1) : 0]);
      for (const [sd, kind] of sides) {
        const off = this.hw[mid] + (kind === 3 ? 1.0 : startZone ? 1.3 : 2.5), p = this.pointAt(mid, sd * off);
        // comprimento corrigido pelo raio para não abrir frestas
        const len = seg * this.step * (1 + Math.abs(k) * off) + 0.05;
        if (occupied(p.x, p.z, this.hw[mid] + 0.6) || (kind !== 3 && this.solidAt(p.x, p.z, 0.8))) continue;
        this.barriers.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, len, kind });
      }
    }
    // Setas de curva
    for (let i = 0; i < n; i += 1) {
      const k = this.curv[i];
      if (Math.abs(k) > 0.0165 && i % 13 === 0 && this.lakeValue(this.px[i], this.pz[i]) > 1.1) {
        const sd = k > 0 ? -1 : 1, p = this.pointAt(i, sd * (this.hw[i] + 4.2));
        if (!occupied(p.x, p.z, this.hw[i] + 2) && !overRiver(i) && this.canyon(i / n)[0] < 0.2) this.props.push({ type: 'chevron', ...p, dir: k > 0 ? 1 : -1 });
      }
      if (city) { if (i % 34 === 17) for (const sd of [-1, 1]) { const p = this.pointAt(i, sd * (this.hw[i] + (overRiver(i) ? 1.9 : 2.9))); if (!occupied(p.x, p.z, this.hw[i] + 1.5) && !this.solidAt(p.x, p.z, 1) && Math.abs(((i - this.startIndex + n + n / 2) % n) - n / 2) > 14) this.props.push({ type: 'lamp', ...p, y: overRiver(i) ? this.py[i] : p.y, dir: sd }); } }
      else if (i % 50 === 25 && Math.abs(k) < 0.0135) for (const sd of [-1, 1]) {
        const p = this.pointAt(i, sd * (this.hw[i] + 1.7)); this.props.push({ type: 'pole', ...p });
      }
    }
    // Área de largada
    const S = this.startIndex, side = theme === 'deserto' ? -1 : 1; // no deserto a arquibancada fica de costas para o vazio e a vista das pirâmides, livre
    this.props.push({ type: 'arch', ...this.pointAt(S, 0), w: this.hw[S] + 2 });
    for (let q = 0; q < 4; q++) this.props.push({ type: 'stand', ...this.pointAt(S - 62 + q * 24, side * (this.hw[S] + 9.5)), dir: side });
    for (let q = 0; q < 6; q++) this.props.push({ type: 'tent', ...this.pointAt(S - 80 + q * 13, -side * (this.hw[S] + (side < 0 ? 17 : 11))), dir: -side, idx: q });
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
          if (!occupied(p.x, p.z, this.hw[i] + 4.5) && !this.solidAt(p.x, p.z, 1) && this.canyon(i / n)[0] < 0.05 && this.riverDist(p.x, p.z) > (this.def.river?.half ?? 0) + 5) this.props.push({ type: 'crowd', ...p, yaw: p.yaw - sd * Math.PI / 2 + (rng() - 0.5), idx: Math.floor(rng() * 1000) });
        }
      }
    }
    // Chalés, com clareira
    const clear: [number, number, number][] = [];
    let guard = 0;
    while (snow && this.props.filter((p) => p.type === 'chalet').length < 14 && guard++ < 600) {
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
    if (city) { this.buildCity(); this.pave(); }
    this.signs(); this.visitors();
    // Árvores: grade com perturbação, densidade por ruído
    const spacing = snow ? 6.2 : city ? 8.5 : 9, cnt = Math.floor(WORLD_SIZE / spacing), g = newGroundSample();
    for (let j = 1; j < cnt - 1; j++) for (let i = 1; i < cnt - 1; i++) {
      const x = -HALF + (i + hash2(i, j, 5) * 0.95) * spacing, z = -HALF + (j + hash2(i, j, 6) * 0.95) * spacing;
      const q = Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL), d = Math.abs(this.lateral[q]);
      if (d < 11.5 || this.lakeValue(x, z) < 1.12 || this.seaDist(x, z) < 7) continue;
      if (this.def.lawns?.some(([cx, cz, hx, hz]) => Math.abs(x - cx) < hx && Math.abs(z - cz) < hz)) continue;
      if (!snow && ((theme === 'deserto' && this.landmarks.some((p) => p.type === 'petra' && Math.hypot(x - p.x, z - p.z) < 62)) || this.nearLandmark(x, z, 3) || this.solidAt(x, z, 2.5) || (this.def.river && this.riverDist(x, z) < this.def.river.half + 7))) continue;
      // cidade: parques e quintais; deserto: palmeiras em oásis e arbustos soltos
      const dens = city ? 0.05 + 0.5 * smoothstep(0.05, 0.3, fbm(x * 0.009, z * 0.009, 300 + this.def.seed, 3)) + (this.def.lawns?.some(([cx, cz, hx, hz]) => Math.abs(x - cx) < hx + 34 && Math.abs(z - cz) < hz + 20) ? 0.75 : 0) : !snow ? 0.012 + (this.seaDist(x, z) < 42 ? 0.13 : 0) + 0.45 * smoothstep(0.34, 0.5, fbm(x * 0.012, z * 0.012, 300 + this.def.seed, 3)) : 0.5 + 0.62 * fbm(x * 0.011, z * 0.011, 300 + this.def.seed, 3) + (d < 40 ? 0.20 : 0) - smoothstep(480, 640, Math.max(Math.abs(x), Math.abs(z))) * 0.35;
      if (hash2(i, j, 7) > dens) continue;
      if (Math.abs((x - startP.x) * this.tz[S] - (z - startP.z) * this.tx[S]) < 27 && Math.abs((x - startP.x) * this.tx[S] + (z - startP.z) * this.tz[S]) < 85) continue;
      if (clear.some((c) => (c[0] - x) ** 2 + (c[1] - z) ** 2 < c[2] * c[2])) continue;
      this.sample(x, z, g);
      if (g.ny < 0.74) continue;
      const age = hash2(i, j, 8), h = snow ? 5 + age * age * 11 + hash2(i, j, 9) * 3 : city ? 8 + age * 7 : 5.5 + age * 6;
      this.trees.push({ x, y: g.h - 0.15, z, h, r: 0.10 + h * 0.013, rot: hash2(i, j, 10) * 6.283, kind: Math.floor(hash2(i, j, 11) * 3), solid: d < 45 });
    }
    if (city) { this.boulevard(); this.gardens(); this.cafes(); }
    // Rochas
    for (let q = 0; q < (city ? 0 : snow ? 1500 : 1100); q++) {
      const x = (rng() - 0.5) * (WORLD_SIZE - 30), z = (rng() - 0.5) * (WORLD_SIZE - 30), r = 0.4 + rng() ** 3 * 2.6, rot = rng() * 6.283;
      const lat = Math.abs(this.lateral[Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL)]);
      if (lat < 10.5 + r || this.lakeValue(x, z) < 1.05 || this.seaDist(x, z) < -14 || (!snow && (this.nearLandmark(x, z, 3) || this.solidAt(x, z, 3)))) continue;
      if (Math.hypot(x - startP.x, z - startP.z) < 90 && lat < 30) continue;
      this.rocks.push({ x, y: this.heightAt(x, z) - r * 0.25, z, r, rot, solid: lat < 45 });
    }
  }

  // ---------- cidade e monumentos ----------
  /** Há algo sólido (prédio ou monumento) a menos de `m` metros? */
  private grid = new Map<number, Track['solids']>(); private indexed = 0;
  /** `m` vai até 3 m: é a folga prevista no índice. */
  solidAt(x: number, z: number, m: number) {
    // índice por célula de 32 m, completado conforme novos sólidos entram na lista
    const C = 32, key = (a: number, b: number) => (a + 64) * 256 + b + 64;
    for (; this.indexed < this.solids.length; this.indexed++) { const b = this.solids[this.indexed], R = Math.hypot(b.hx, b.hz) + 5; for (let i = Math.floor((b.x - R) / C); i <= Math.floor((b.x + R) / C); i++) for (let j = Math.floor((b.z - R) / C); j <= Math.floor((b.z + R) / C); j++) { const k = key(i, j), l = this.grid.get(k); if (l) l.push(b); else this.grid.set(k, [b]); } }
    for (const b of this.grid.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < b.hx + m && Math.abs(dx * s + dz * c) < b.hz + m) return true; }
    return false;
  }
  private placeSolids() {
    for (const p of this.landmarks) {
      const i = LANDMARKS[p.type], c = Math.cos(p.yaw), s = Math.sin(p.yaw); if (!i.pad && p.type !== 'aqueduto') p.y = this.heightAt(p.x, p.z) - 0.3;
      const deep = p.type === 'aqueduto' ? 14 : 1;
      for (const b of i.solids) { const x = b.x * p.s, z = b.z * p.s, h = b.h * p.s; this.solids.push({ x: p.x + x * c + z * s, y: p.y - deep, z: p.z - x * s + z * c, hx: b.hx * p.s, hy: (h + deep) / 2, hz: b.hz * p.s, yaw: p.yaw + (b.yaw ?? 0), tip: !!b.tip }); }
    }
    // pilares nas cabeceiras da ponte Alexandre III
    for (const b of this.bridges) if (b.style === 'alexandre') for (const i of [b.from - 9, b.to + 9]) for (const sd of [-1, 1]) { const j = (i + this.n) % this.n, q = this.pointAt(j, sd * (this.hw[j] + 4.6)); this.props.push({ type: 'column', ...q, y: this.py[j] - 0.2, idx: 9, dir: sd }); this.solids.push({ x: q.x, y: this.py[j] - 2, z: q.z, hx: 1.7, hy: 8, hz: 1.7, yaw: q.yaw, tip: false }); }
    // colunata de Bernini: dois braços elípticos diante da basílica, abertos onde a pista passa
    const sp = this.landmarks.find((l) => l.type === 'sao-pedro'); if (!sp) return;
    const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw), D = 112;
    for (const sd of [-1, 1]) for (let q = 0; q <= 26; q++) for (const r of [0, 4.2]) {
      const a = (-0.78 + (q / 26) * 1.56), u = sd * (Math.cos(a) * (58 + r)), v = D + Math.sin(a) * (52 + r), x = sp.x + u * c + v * s, z = sp.z - u * s + v * c;
      const k = this.nearest(x, z); if (Math.abs(this.lateralAt(x, z, k)) < this.hw[k] + 5 && Math.hypot(x - this.px[k], z - this.pz[k]) < this.hw[k] + 6 || this.riverDist(x, z) < (this.def.river?.half ?? 0) + 6) continue;
      this.props.push({ type: 'column', x, y: this.heightAt(x, z), z, yaw: Math.atan2(u * c + (v - D) * s, -u * s + (v - D) * c), idx: r ? 1 : 0, dir: sd }); this.solids.push({ x, y: this.heightAt(x, z), z, hx: 0.75, hy: 5.5, hz: 0.75, yaw: 0, tip: false });
    }
  }
  private clearFor(x: number, z: number, yaw: number, w: number, d: number, road: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw), half = this.def.river?.half ?? 0;
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) {
      const X = x + u * w * c + v * d * s, Z = z - u * w * s + v * d * c; if (Math.max(Math.abs(X), Math.abs(Z)) > HALF - 20) return false;
      if (Math.abs(this.lateral[Math.round((Z + HALF) / CELL) * V + Math.round((X + HALF) / CELL)]) < road || this.nearLandmark(X, Z, 14) || this.riverDist(X, Z) < half + 13) return false;
      if (this.solidAt(X, Z, 1.2)) return false;
    }
    return true;
  }
  private addBuilding(x: number, z: number, yaw: number, kind: number, tint: number) {
    const [w, d, h] = BUILDINGS[this.def.city!][kind], c = Math.cos(yaw), s = Math.sin(yaw); let low = 1e9;
    for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) low = Math.min(low, this.heightAt(x + u * w * c + v * d * s, z - u * w * s + v * d * c));
    const lat = Math.abs(this.lateral[Math.round((z + HALF) / CELL) * V + Math.round((x + HALF) / CELL)]);
    this.buildings.push({ x, y: low, z, yaw, kind, solid: lat < 50, tint }); this.solids.push({ x, y: low - 1, z, hx: w / 2, hy: h / 2 + 1, hz: d / 2, yaw, tip: false });
  }
  /** Fachadas alinhadas à rua e, atrás delas, o resto dos quarteirões. */
  private buildCity() {
    const { n } = this, set = BUILDINGS[this.def.city!], open = this.def.open ?? [], rng = mulberry32(this.def.seed * 17 + 3);
    for (const sd of [-1, 1]) for (let i = 0; i < n;) {
      const kind = Math.floor(rng() * set.length), [w, d] = set[kind], mid = Math.round(i + w / 2) % n, st = ((mid - this.startIndex + n + 105) % n) < 150, f = mid / n;
      if (open.some(([a, b]) => f > a && f < b)) { i += 6; continue; }
      const off = this.hw[mid] + (st ? 24 : 9.2) + d / 2, p = this.pointAt(mid, sd * off), yaw = p.yaw - (sd * Math.PI) / 2;
      if (Math.abs(this.curv[mid]) * off < 0.55 && this.clearFor(p.x, p.z, yaw, w, d, this.hw[mid] + 7)) { this.addBuilding(p.x, p.z, yaw, kind, rng()); i += Math.ceil(w * (1 - sd * this.curv[mid] * -off) ** -1 + 0.6) || 8; } else i += 5;
    }
    for (let j = -17; j <= 17; j++) for (let i = -17; i <= 17; i++) {
      const x = (i + (hash2(i, j, 41) - 0.5) * 0.35) * 35, z = (j + (hash2(i, j, 42) - 0.5) * 0.35) * 35, kind = Math.floor(hash2(i, j, 43) * set.length), yaw = Math.floor(hash2(i, j, 44) * 4) * (Math.PI / 2) + 0.12 * Math.sin(x * 0.01 + z * 0.013);
      if (hash2(i, j, 45) < 0.80 && this.clearFor(x, z, yaw, set[kind][0], set[kind][1], 36)) this.addBuilding(x, z, yaw, kind, hash2(i, j, 46));
    }
  }
  /** Piso de pedra em volta dos prédios: becos e pátios no lugar de grama. */
  private pave() {
    for (const b of this.buildings) { const [w, d] = BUILDINGS[this.def.city!][b.kind], c = Math.cos(b.yaw), s = Math.sin(b.yaw), R = Math.hypot(w, d) / 2 + 9, a = (v: number) => clamp(Math.round((v + HALF) / CELL), 0, GRID);
      for (let j = a(b.z - R); j <= a(b.z + R); j++) for (let i = a(b.x - R); i <= a(b.x + R); i++) { const dx = i * CELL - HALF - b.x, dz = j * CELL - HALF - b.z, u = Math.max(Math.abs(dx * c - dz * s) - w / 2, Math.abs(dx * s + dz * c) - d / 2); if (u > 7) continue; const o = (j * V + i) * 4, M = this.mask, free = 255 - M[o] - M[o + 1] - M[o + 2] - M[o + 3]; if (free > 0) M[o + 1] += free * (1 - smoothstep(5, 7, u)); } }
  }
  /** Árvores em fila na calçada. */
  private boulevard() {
    const { n } = this;
    for (let i = 0; i < n; i += 13) for (const sd of [-1, 1]) {
      if (((i - this.startIndex + n + 112) % n) < 165 || this.bridges.some((b) => i > b.from - 9 && i < b.to + 9)) continue;
      const p = this.pointAt(i, sd * (this.hw[i] + 5)); if (hash2(i, sd, 71) < 0.2 || this.hidesView(i, sd) || this.nearLandmark(p.x, p.z, 1) || this.solidAt(p.x, p.z, 2.2) || this.riverDist(p.x, p.z) < (this.def.river?.half ?? 0) + 6) continue;
      const k = this.nearest(p.x, p.z); if (Math.hypot(p.x - this.px[k], p.z - this.pz[k]) < this.hw[k] + 4) continue;
      const roma = this.def.city === 'roma', h = (roma ? 10 : 8.5) + hash2(i, sd, 72) * 3; this.trees.push({ x: p.x, y: p.y - 0.15, z: p.z, h, r: 0.22, rot: hash2(i, sd, 73) * 6.283, kind: Math.floor(hash2(i, sd, 74) * 3), solid: true });
    }
  }
  /** Gente passeando diante dos monumentos, fora da pista. */
  private visitors() {
    const rng = mulberry32(this.def.seed * 13 + 5), N: Partial<Record<string, [number, number, number]>> = { petra: [26, 24, 26], louvre: [70, 50, 40], eiffel: [50, 70, 50], coliseu: [40, 80, 12], 'sao-pedro': [60, 34, 45], trevi: [34, 22, 12], esfinge: [16, 12, 14], escadaria: [30, 15, 10], basilica: [14, 30, 14], moai: [3, 5, 5] };
    for (const l of this.landmarks) { const c = N[l.type], i = LANDMARKS[l.type]; if (!c) continue; const C = Math.cos(l.yaw), S = Math.sin(l.yaw);
      for (let q = 0; q < c[0]; q++) { const louvre = l.type === 'louvre', u = (rng() - 0.5) * 2 * c[1] * l.s, v = louvre ? (rng() * 80 - 20) : i.hz * l.s + 2 + rng() * c[2], x = l.x + u * C + v * S, z = l.z - u * S + v * C, k = this.nearest(x, z);
        if (Math.hypot(x - this.px[k], z - this.pz[k]) < this.hw[k] + 5.5 || this.solidAt(x, z, 0.7) || this.riverDist(x, z) < (this.def.river?.half ?? 0) + 4 || this.seaDist(x, z) < 12) continue; this.props.push({ type: 'crowd', x, y: this.heightAt(x, z), z, yaw: rng() * 6.283, idx: Math.floor(rng() * 1000) }); } }
  }
  /** Fileiras de árvores podadas ao longo dos jardins. */
  private gardens() {
    for (const [cx, cz, hx, hz] of this.def.lawns ?? []) for (const u of [-1, 1]) for (const r of [26.2, hx - 1.6]) for (let v = -hz + 4; v < hz - 2; v += 8.5) {
      const x = cx + u * r, z = cz + v, k = this.nearest(x, z); if (Math.hypot(x - this.px[k], z - this.pz[k]) < this.hw[k] + 7 || this.nearLandmark(x, z, 3) || this.solidAt(x, z, 2.2) || this.riverDist(x, z) < (this.def.river?.half ?? 0) + 8) continue;
      const s = Math.round(v); this.trees.push({ x, y: this.heightAt(x, z) - 0.15, z, h: 8 + hash2(s, u * r, 81) * 1.4, r: 0.22, rot: hash2(s, u * r, 82) * 6.283, kind: 1, solid: true });
    }
  }
  /** Mesas com guarda-sol diante dos prédios da rua. */
  private cafes() {
    const { n } = this; let run = 0;
    for (let i = 0; i < n; i += 4) for (const sd of [-1, 1]) {
      if (hash2(Math.floor(i / 28), sd, 91) > 0.34 || ((i - this.startIndex + n + 112) % n) < 170) continue;
      const p = this.pointAt(i, sd * (this.hw[i] + 7.7)), b = this.pointAt(i, sd * (this.hw[i] + 10.4)); if (!this.solidAt(b.x, b.z, 0) || this.solidAt(p.x, p.z, 0.9) || this.nearLandmark(p.x, p.z, 4)) continue;
      const k = this.nearest(p.x, p.z); if (Math.hypot(p.x - this.px[k], p.z - this.pz[k]) < this.hw[k] + 6.5) continue;
      this.trees = this.trees.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) > 2.2); this.props.push({ type: 'cafe', ...p, idx: run++, dir: sd }); this.solids.push({ x: p.x, y: p.y - 0.5, z: p.z, hx: 0.95, hy: 0.7, hz: 0.95, yaw: p.yaw, tip: false });
    }
  }
  /** Uma árvore deste lado taparia um monumento próximo? */
  private hidesView(i: number, sd: number) {
    for (const l of this.landmarks) { const dx = l.x - this.px[i], dz = l.z - this.pz[i], d = Math.hypot(dx, dz) - LANDMARKS[l.type].hx * l.s; if (d < 110 && (dx * this.tz[i] - dz * this.tx[i]) * sd > 0) return true; }
    return false;
  }
  /** Placas marrons de turismo antes de cada monumento. */
  private signs() {
    const done = new Set<string>();
    this.landmarks.forEach((l, q) => {
      if (done.has(l.name) || l.type === 'fonte' || l.type === 'campanario' || l.type === 'rainha') return; done.add(l.name); const k = this.nearest(l.x, l.z), back = Math.round(26 + LANDMARKS[l.type].hx * l.s * 0.7);
      for (const sd of [-1, 1]) for (const extra of [0, 14, 28]) { const i = (k - back - extra + this.n * 2) % this.n, p = this.pointAt(i, sd * (this.hw[i] + 3.6)); if (this.solidAt(p.x, p.z, 1.6) || this.bridges.some((b) => i > b.from - 6 && i < b.to + 6) || this.props.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 3)) continue; this.props.push({ type: 'sign', ...p, idx: q }); return; }
    });
  }
}
void AQUEDUCT;
