import * as THREE from 'three';
import { glyphs } from './glyphs';
import { fillet, MeshKit, sdPoly, type Look, type P2 } from './meshKit';
import * as S from './unoShape';

export const BLACK: Look = { color: 0x0b0c0d, rough: 0.72 }, PLASTIC: Look = { color: 0x1c1e20, rough: 0.58 }, STEEL: Look = { color: 0x8d9296, metal: 1, rough: 0.36 }, ALU: Look = { color: 0xc3c8cc, metal: 1, rough: 0.34 }, DARK: Look = { color: 0x050506, rough: 0.95 };
export const CHROME: Look = { color: 0xe4e7ea, metal: 1, rough: 0.10 }, RUBBER: Look = { color: 0x0a0a0b, rough: 0.82 };
/** Nas malhas de vidro, o canal de metal guarda a opacidade própria da peça (0 = a do material). */
const lens = (color: number, alpha: number, rough = 0.04): Look => ({ color, rough, metal: alpha });
const PAINT: Look = { color: 0xffffff, rough: 0.32 };

/** Caixa de cantos macios (superelipsoide), para peças injetadas e estofados. */
export function soft(w: number, h: number, d: number, pow = 0.35, nu = 20, nv = 12) {
  const g = new THREE.SphereGeometry(1, nu, nv), P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute, q = (v: number) => Math.sign(v) * Math.abs(v) ** pow, e = 2 / pow - 1, n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z) || 1e-6, X = q(x / r) * q(r), Y = q(y), Z = q(z / r) * q(r); P.setXYZ(i, X * w / 2, Y * h / 2, Z * d / 2); const s = (v: number) => Math.sign(v) * Math.abs(v) ** e; n.set(s(X) / w, s(Y) / h, s(Z) / d); if (n.lengthSq() < 1e-12) n.set(x, y, z); n.normalize(); N.setXYZ(i, n.x, n.y, n.z); }
  return g;
}
/** Tira escura por trás de um corte da chapa, para o vão ter fundo. */
function gapBack(k: MeshKit, pts: P2[], f: (u: number, v: number) => number[], close: boolean, hw: number, flip: boolean, map: P2 = [1, 1], keep?: (p: P2) => boolean) {
  const n = pts.length; for (let i = 0; i < (close ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n]; if (keep && !(keep(a) && keep(b))) continue; const dx = (b[0] - a[0]) * map[0], dy = (b[1] - a[1]) * map[1], l = Math.hypot(dx, dy); if (l < 1e-5) continue; const nx = (-dy / l) * hw / map[0], ny = (dx / l) * hw / map[1];
    const p = [f(a[0] - nx, a[1] - ny), f(b[0] - nx, b[1] - ny), f(b[0] + nx, b[1] + ny), f(a[0] + nx, a[1] + ny)], z: P2 = [0, 0], N = [0, 1, 0]; const t = (i0: number, i1: number, i2: number) => (flip ? k.tri(p[i0], p[i2], p[i1], N, N, N, z, z, z, DARK) : k.tri(p[i0], p[i1], p[i2], N, N, N, z, z, z, DARK)); t(0, 1, 2); t(0, 2, 3);
  }
}

export interface Kits { paint: MeshKit; trim: MeshKit; glass: MeshKit; num: MeshKit }

export function buildBody(k: Kits, lod: 0 | 1 | 2) {
  const { paint, trim, glass, num } = k, cell = [0.026, 0.055, 0.105][lod], hi = lod === 0, mid = lod < 2, N = (len: number, c = cell) => Math.max(2, Math.round(len / c));
  const gap = hi ? 0.0032 : 0.003;
  for (const left of [true, false]) {
    const g = left ? 1 : -1, f = (z: number, y: number) => [g * S.side(z, y), y, z], out = (z: number, y: number, o: number) => [g * (S.W(z, y) + o), y, z];
    const fillD = (z: number, y: number) => 0.062 - Math.hypot(z - S.FILLER[0], y - S.FILLER[1]);
    const base = (z: number, y: number) => Math.min(sdPoly(S.SIL, z, y), -S.winSd(z, y), -S.archSd(z, y) * -1, y - 0.258, -S.lampSide(z, y), z > S.AX ? y - S.BUMP_F : z < -S.AX ? y - S.BUMP_R : 1, left && mid ? -fillD(z, y) : 1);
    const lip = (p: number[]) => (sdPoly(S.SIL, p[2], p[1]) < 0.004 ? [-g * 0.016, 0, 0, 1] : Math.abs(S.archSd(p[2], p[1])) < 0.012 ? [-g * 0.055, 0, 0] : p[1] > 0.95 && S.winSd(p[2], p[1]) > -0.02 ? [-g * 0.022, 0, 0] : [-g * 0.016, 0, 0]), uv = (z: number, y: number) => S.uvSide(z, y, left);
    if (hi) {
      // colunas e molduras são estreitas: acima da linha de cintura a malha é duas vezes mais fina
      const fine = cell * 0.55, BANDS = [[0.235, 0.97, cell], [0.97, 1.46, fine]] as const;
      for (const [y0, y1, q] of BANDS) paint.sheet({ u: [-1.80, 1.80, N(3.6, q)], v: [y0, y1, N(y1 - y0, q)], f, flip: left, look: PAINT, uv, lip, sdf: (z, y) => Math.min(base(z, y), -S.doorSd[0](z, y) - gap, -S.doorSd[1](z, y) - gap) });
      S.doorSd.forEach((sd, i) => { const [a, b] = i ? [-1.08, -0.28] : [-0.30, 0.79]; for (const [y0, y1, q] of BANDS) paint.sheet({ u: [a, b, N(b - a, q)], v: [Math.max(0.295, y0), y1, N(y1 - Math.max(0.295, y0), q)], f, flip: left, look: PAINT, uv, lip, sdf: (z, y) => Math.min(base(z, y), sd(z, y) - gap) }); gapBack(trim, S.DOORS[i], (z, y) => [g * (S.side(z, y) - 0.012), y, z], true, 0.007, left, [1, 1], ([z, y]) => sdPoly(S.SIL, z, y) > 0.012); });
    } else for (const [y0, y1, q] of [[0.235, 0.97, cell], [0.97, 1.46, cell * 0.5]]) paint.sheet({ u: [-1.80, 1.80, N(3.6, q)], v: [y0, y1, N(y1 - y0, q)], f, flip: left, look: PAINT, uv, lip: mid ? lip : undefined, sdf: base });
    if (hi) paint.sheet({ u: [0.0, 0.90, N(0.9, cell)], v: [0.95, 1.44, N(0.49, cell)], f: (z, y) => [g * (S.side(z, y) - 0.016), y, z], flip: left, look: PAINT, uv: () => S.uvSide(0.9, 0.9, left), sdf: (z, y) => Math.min(sdPoly(S.SIL, z, y) - 0.002, -S.winSd(z, y) - 0.012) }); // reforço interno da coluna
    // vidros laterais recuados, com vedação de borracha e a moldura escura da coluna
    S.WIN.forEach((w) => { const zs = w.map((q) => q[0]), a = Math.min(...zs) - 0.01, b = Math.max(...zs) + 0.01, nn = Math.max(4, N(b - a, cell * 2.4)); glass.sheet({ u: [a, b, nn], v: [0.97, 1.37, Math.max(4, N(0.4, cell * 2.4))], f: (z, y) => out(z, y, -0.013), flip: left, look: { color: 0x10181a, rough: 0.04 }, sdf: (z, y) => sdPoly(w, z, y) + 0.004 }); });
    if (mid) {
      trim.sheet({ u: [-1.52, 0.71, N(2.23)], v: [0.965, 1.375, N(0.41)], f: (z, y) => out(z, y, -0.008), flip: left, look: { ...RUBBER, rough: 0.55 }, sdf: (z, y) => { const d = S.winSd(z, y); return Math.min(d + 0.012, 0.015 - d); } });
      // pingadeira/lambe-lambe na base dos vidros
      for (const [a, b] of [[-0.250, 0.665], [-1.018, -0.336]]) trim.sheet({ u: [a, b, N(b - a, 0.09)], v: [-1, 1, 3], f: (z, t) => { const y = 0.984 + t * 0.008; return out(z, y, 0.004 * (1 - t * t) + 0.001); }, flip: left, look: BLACK });
      // friso lateral em três trechos, cortado nos vãos
      for (const [a, b] of [[0.722, 0.852], [-0.284, 0.700], [-0.845, -0.300]]) trim.sheet({ u: [a, b, N(b - a, cell * 2)], v: [-1, 1, 6], f: (z, t) => { const y = 0.590 + t * 0.021; return out(z, y, 0.012 * Math.sqrt(Math.max(0, 1 - t ** 4))); }, flip: left, look: PLASTIC });
      // maçanetas embutidas: concha escura, alça e fechadura
      for (const [z, y] of [[-0.205, 0.897], [-0.948, 0.905]]) {
        trim.sheet({ u: [z - 0.062, z + 0.062, hi ? 16 : 5], v: [y - 0.026, y + 0.026, hi ? 8 : 3], f: (a, b) => { const u = (a - z) / 0.062, v = (b - y) / 0.026; return out(a, b, 0.003 - 0.0 * (u + v)); }, flip: left, look: { color: 0x101113, rough: 0.6 }, sdf: (a, b) => 0.026 - Math.max(0, Math.hypot(Math.max(0, Math.abs(a - z) - 0.040), b - y)) });
        trim.add(hi ? soft(0.014, 0.020, 0.098, 0.4, 12, 8) : new THREE.BoxGeometry(0.012, 0.018, 0.095), PLASTIC, [g * (S.W(z, y) + 0.010), y + 0.007, z]);
        if (hi && z > -0.5) trim.add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 12), STEEL, [g * (S.W(z, y) + 0.005), y - 0.042, z - 0.02], [0, 0, Math.PI / 2]);
      }
      trim.add(hi ? soft(0.012, 0.026, 0.052, 0.5, 12, 8) : new THREE.BoxGeometry(0.012, 0.024, 0.05), { color: 0xff8a1c, rough: 0.18, emit: 0.06 }, [g * (S.W(0.815, 0.69) + 0.002), 0.690, 0.815]);
      // tampa de abastecimento redonda, do lado esquerdo
      if (left) { const [z, y] = S.FILLER, x = S.W(z, y); trim.add(new THREE.CylinderGeometry(0.060, 0.060, 0.012, hi ? 32 : 12), PLASTIC, [x - 0.004, y, z], [0, 0, Math.PI / 2]); trim.add(new THREE.TorusGeometry(0.055, 0.0045, 6, hi ? 32 : 12), BLACK, [x + 0.002, y, z], [0, Math.PI / 2, 0]); trim.add(soft(0.014, 0.020, 0.064, 0.5, 10, 6), BLACK, [x + 0.004, y, z]); }
    }
    // caixas de roda
    for (const s of [S.AX, -S.AX]) { trim.sheet({ u: [-0.35, Math.PI + 0.35, mid ? 16 : 8], v: [0.44, 0.726, 1], f: (a, x) => [g * x, S.AY + Math.sin(a) * (S.AR + 0.006), s + Math.cos(a) * (S.AR + 0.006)], flip: !left, look: DARK }); trim.add(new THREE.CircleGeometry(S.AR + 0.008, mid ? 20 : 10, -0.35, Math.PI + 0.7), DARK, [g * 0.442, S.AY, s], [0, g * Math.PI / 2, 0]); }
    // para-barros curtos de borracha
    for (const s of [S.AX, -S.AX]) trim.add(new THREE.BoxGeometry(0.180, 0.17, 0.006), { color: 0x0e0f10, rough: 0.9 }, [g * 0.668, 0.215, s - 0.362], [0.10, 0, 0]);
    // retrovisores: carcaça afilada, espelho e base no triângulo da porta
    const mz = 0.560, my = 1.030, mx = S.W(mz, my);
    if (hi) {
      const sh = soft(0.200, 0.118, 0.088, 0.42, 24, 16), P = sh.getAttribute('position'); for (let i = 0; i < P.count; i++) { const t = P.getX(i) / 0.200 + 0.5, z = P.getZ(i); P.setXYZ(i, P.getX(i) * g, P.getY(i) * (0.82 + 0.18 * t), z > 0 ? z * (1 - 0.25 * t) : z); } if (g < 0) { const ix = sh.index!; for (let i = 0; i < ix.count; i += 3) { const q = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, q); } } sh.computeVertexNormals();
      trim.add(sh, PLASTIC, [g * (mx + 0.125), my + 0.020, mz]); trim.add(soft(0.075, 0.050, 0.055, 0.5, 12, 8), PLASTIC, [g * (mx + 0.022), my - 0.010, mz + 0.004]); trim.add(new THREE.PlaneGeometry(0.158, 0.084), { color: 0xdde4ea, metal: 1, rough: 0.03 }, [g * (mx + 0.128), my + 0.020, mz - 0.0452], [0, Math.PI, 0]);
      trim.sheet({ u: [0.42, 0.70, 12], v: [0.985, 1.12, 8], f: (z, y) => out(z, y, -0.004), flip: left, look: PLASTIC, sdf: (z, y) => Math.min(S.winSd(z, y), z - 0.535 - (y - 0.985) * 0.1) });
    } else trim.add(new THREE.BoxGeometry(0.19, 0.11, 0.07), PLASTIC, [g * (mx + 0.115), my + 0.015, mz]);
    // forração interna das portas e colunas
    if (hi) for (const [v0, v1, nu, nv] of [[0.38, 0.97, 40, 12], [0.97, 1.42, 104, 24]]) trim.sheet({ u: [-1.56, 0.84, nu], v: [v0, v1, nv], f: (z, y) => [g * (Math.min(S.side(z, y), S.W(z, y) - 0.01) - 0.034), y, z], flip: !left, look: { color: 0x3a3d41, rough: 0.95 }, sdf: (z, y) => Math.min(sdPoly(S.SIL, z, y) - 0.006, -S.winSd(z, y), S.archSd(z, y) - 0.01) });
    num.sheet({ u: [-0.215, 0.215, lod ? 4 : 10], v: [0.655, 0.913, lod ? 3 : 8], f: (z, y) => [g * (S.W(z + 0.235, y) + 0.0032), y, z + 0.235], flip: left, look: PAINT, uv: (z, y) => [left ? 1 - (z + 0.215) / 0.43 : (z + 0.215) / 0.43, (y - 0.655) / 0.258] });
    corners(k, g, lod);
  }
  // casca central: capô, colunas e teto, tampa traseira
  const nK = Math.round(1.5 / (cell * 1.35)), cut = (s: number, k0: number) => Math.min(-S.wsSd(s, k0), -S.hgSd(s, k0), -S.tailStrip(s, k0), s - S.S_LIP, S.S_END - s), lip = (_p: number[], n: number[]) => n.map((x) => -x * 0.022);
  const shell = (a: number, b: number, sdf: (s: number, q: number) => number) => paint.sheet({ u: [a, b, N(b - a)], v: [-1, 1, nK], f: S.strip, flip: true, look: PAINT, uv: S.uvTop, lip: mid ? lip : undefined, sdf });
  if (hi) {
    shell(0, S.SL, (s, q) => Math.min(cut(s, q), -S.hoodSd(s, q) - gap, -S.hatchSd(s, q) - gap)); shell(S.S_LIP - 0.01, S.S_COWL + 0.01, (s, q) => Math.min(cut(s, q), S.hoodSd(s, q) - gap)); shell(S.S_HATCH - 0.01, S.S_END + 0.01, (s, q) => Math.min(cut(s, q), S.hatchSd(s, q) - gap));
    const st = (s: number, q: number) => S.strip(s, q, -0.010), y1 = S.S_HG1 + 0.055; gapBack(trim, [[S.S_LIP + 0.04, -S.HOOD_K], [S.S_COWL, -S.HOOD_K], [S.S_COWL, S.HOOD_K], [S.S_LIP + 0.04, S.HOOD_K]].flatMap((p, i, l) => (i < 3 ? Array.from({ length: 24 }, (_, j) => [p[0] + ((l[i + 1][0] - p[0]) * j) / 24, p[1] + ((l[i + 1][1] - p[1]) * j) / 24] as P2) : [p as P2])), st, false, 0.012, true, [1, 0.7]);
    gapBack(trim, [[y1, -S.HATCH_K], [S.S_HATCH, -S.HATCH_K], [S.S_HATCH, S.HATCH_K], [y1, S.HATCH_K]].flatMap((p, i, l) => (i < 3 ? Array.from({ length: 16 }, (_, j) => [p[0] + ((l[i + 1][0] - p[0]) * j) / 16, p[1] + ((l[i + 1][1] - p[1]) * j) / 16] as P2) : [p as P2])), st, false, 0.012, true, [1, 0.62]);
  } else shell(0, S.SL, cut);
  const gs = Math.max(6, Math.round(0.8 / (cell * 2.6)));
  glass.sheet({ u: [S.S_WS0, S.S_WS1, gs], v: [-0.99, 0.99, gs + 4], f: (s, q) => S.strip(s, q, -0.007), flip: true, look: { color: 0x0d1517, rough: 0.03 }, sdf: (s, q) => S.wsSd(s, q) + 0.006 });
  glass.sheet({ u: [S.S_HG0 - 0.01, S.S_HG1, gs], v: [-0.99, 0.99, gs + 2], f: (s, q) => S.strip(s, q, -0.006), flip: true, look: { color: 0x0b1012, rough: 0.04, metal: 0.62 }, sdf: (s, q) => S.hgSd(s, q) + 0.006 });
  if (mid) {
    // borracha e faixa serigrafada preta em volta dos vidros
    for (const [sd, a, b, band] of [[S.wsSd, S.S_WS0, S.S_WS1, 0.026], [S.hgSd, S.S_HG0, S.S_HG1, 0.034]] as const) { trim.sheet({ u: [a - 0.03, b + 0.03, N(b - a)], v: [-1, 1, nK], f: (s, q) => S.strip(s, q, -0.001), flip: true, look: { ...RUBBER, rough: 0.5 }, sdf: (s, q) => { const d = sd(s, q); return Math.min(d + 0.012, 0.010 - d); } }); trim.sheet({ u: [a - 0.01, b + 0.01, N(b - a)], v: [-1, 1, nK], f: (s, q) => S.strip(s, q, -0.0085), flip: true, look: { color: 0x060607, rough: 0.35 }, sdf: (s, q) => { const d = sd(s, q); return Math.min(d, band - d); } }); }
    // desembaçador: filetes no vidro traseiro
    if (hi) for (let i = 0; i < 9; i++) { const s = S.S_HG0 + 0.075 + i * 0.036, h = S.halfAt(s); trim.sheet({ u: [s, s + 0.0014, 1], v: [-(h - 0.135) / h, (h - 0.135) / h, 14], f: (a, q) => S.strip(a, q, -0.009), flip: true, look: { color: 0x5b4630, rough: 0.5 } }); }
    // grelha preta entre o capô e o para-brisa
    trim.sheet({ u: [S.S_COWL + 0.004, S.S_WS0 + 0.040, 6], v: [-0.955, 0.955, 26], f: (s, q) => S.strip(s, q, 0.0015), flip: true, look: PLASTIC }); if (hi) for (let i = 0; i < 30; i++) { const q = -0.66 + (i % 15) * 0.030 + (i > 14 ? 0.88 : 0); trim.sheet({ u: [S.S_COWL + 0.018, S.S_WS0 - 0.012, 1], v: [q, q + 0.014, 1], f: (s, v) => S.strip(s, v, 0.0022), flip: true, look: DARK }); }
    // calhas do teto com moldura preta, marca do Uno
    for (const q of [-1, 1]) trim.sheet({ u: [S.S_WS1 - 0.02, S.S_HATCH - 0.012, hi ? 40 : 12], v: [-1, 1, 4], f: (s, v) => S.strip(s, q * 0.948 + v * 0.013, 0.0035 * (1 - v * v) + 0.0005), flip: true, look: BLACK });
    if (hi) trim.sheet({ u: [S.S_WS1 - 0.03, S.S_HG0 + 0.01, 24], v: [-0.97, 0.97, 14], f: (s, q) => S.strip(s, q, -0.028), look: { color: 0x77797a, rough: 0.98 } });
  }
  front(k, lod); rear(k, lod);
  trim.add(new THREE.BoxGeometry(1.36, 0.03, 3.24), DARK, [0, 0.268, 0.0]);
}

/** Peças que dobram a quina: para-choques, faróis e lanternas. */
function corners({ trim, glass }: Kits, g: number, lod: number) {
  const hi = lod === 0, mid = lod < 2, R = (fr: number) => (a: number, y: number, o: number) => { const p = S.ring(fr, a, y, o); return [g * p[0], p[1], p[2]]; }, F = R(1), B = R(-1), fF = g < 0, fB = g > 0, n = (q: number) => Math.max(3, Math.round(q * [1, 0.5, 0.28][lod]));
  const bz = (fr: number, a: number, y: number) => S.ring(fr, a, y)[2];
  // para-choque dianteiro com a moldura da grade; o recorte segue farol, grade, tomada de ar e caixa de roda
  trim.sheet({
    u: [0, 1.42, n(78)], v: [0.232, 0.782, n(42)], f: (a, y) => F(a, y, S.bumpOut(1, a, y)), flip: fF, look: PLASTIC, lip: mid ? (_p, q) => q.map((x) => -x * 0.030) : undefined, lipLook: BLACK,
    sdf: (a, y) => { const top = Math.max(S.BUMP_F - 0.002 - y, 0.386 - a + (y - 0.614) * 0.23), arch = a > 0.8 ? S.archSd(bz(1, a, y), y) : 1; return Math.min(top, 0.766 - y, -sdPoly(S.GRILLE, a, y), -sdPoly(S.INTAKE, a, y), arch, y - 0.236); },
  });
  trim.sheet({ u: [0, 1.42, n(60)], v: [0.240, 0.587, n(26)], f: (a, y) => B(a, y, S.bumpOut(-1, a, y)), flip: fB, look: PLASTIC, sdf: (a, y) => Math.min(a > 0.8 ? S.archSd(bz(-1, a, y), y) : 1, y - 0.244), lip: mid ? (_p, q) => q.map((x) => -x * 0.030) : undefined, lipLook: BLACK });
  // farol: caixa cromada, parábola principal, câmara da seta com lâmpada âmbar e lente que envolve o canto
  const box = (o: number, look: Look, sdf: (a: number, y: number) => number) => trim.sheet({ u: [0.37, 0.89, n(26)], v: [0.60, 0.785, n(12)], f: (a, y) => F(a, y, o), flip: fF, look, sdf });
  const wall = (fr: number, poly: P2[], o0: number, o1: number, look: Look) => { const q = fr > 0 ? F : B; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], p = [q(a[0], a[1], o0), q(b[0], b[1], o0), q(b[0], b[1], o1), q(a[0], a[1], o1)], u = p[1].map((x, j) => x - p[0][j]), v = p[3].map((x, j) => x - p[0][j]); let m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...m) || 1; m = m.map((x) => x / l); const w = m.map((x) => -x), z: P2 = [0, 0]; trim.tri(p[0], p[1], p[2], m, m, m, z, z, z, look); trim.tri(p[0], p[2], p[3], m, m, m, z, z, z, look); trim.tri(p[0], p[2], p[1], w, w, w, z, z, z, look); trim.tri(p[0], p[3], p[2], w, w, w, z, z, z, look); } };
  const SIL: Look = { color: 0xb9bec3, metal: 0.9, rough: 0.22 };
  if (mid) {
    box(-0.052, SIL, (a, y) => S.lampSd(1, a, y) + 0.004); wall(1, S.LAMP, 0.0, -0.054, { color: 0x9aa0a5, metal: 0.8, rough: 0.3 });
    const look = (a: number, y: number, o: number) => { const p = F(a, y, o), q = F(a, y, o + 0.02), m = new THREE.Matrix4(), d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(); d.lerp(new THREE.Vector3(0, 0, 1), 0.55).normalize(); m.lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); m.setPosition(p[0], p[1], p[2]); return m; };
    const bowl = (r: number, d: number, seg: number, fl: boolean) => { const pr = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return new THREE.Vector2(Math.max(0.0001, r * t), d * t * t); }), q = new THREE.LatheGeometry(pr, seg); q.rotateX(Math.PI / 2); const m = fl ? q.toNonIndexed() : q; if (fl) m.computeVertexNormals(); return m; };
    // a parábola abre para fora: gira o torno e inverte as faces para mostrar o lado de dentro
    const inner = (q: THREE.BufferGeometry) => { const m = q.index ? q.toNonIndexed() : q, P = m.getAttribute('position'), Nn = m.getAttribute('normal'); let s = 0; for (let i = 0; i < P.count; i++) s += Nn.getZ(i); if (s < 0) { for (let i = 0; i < P.count; i += 3) { const a = [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)]; P.setXYZ(i + 1, P.getX(i + 2), P.getY(i + 2), P.getZ(i + 2)); P.setXYZ(i + 2, a[0], a[1], a[2]); } m.computeVertexNormals(); } return m; };
    trim.addM(inner(bowl(0.070, 0.044, hi ? 28 : 12, hi)), { ...CHROME, emit: 0.6 }, look(0.535, 0.690, -0.050)); trim.addM(inner(bowl(0.046, 0.032, hi ? 18 : 10, hi)), { ...CHROME, rough: 0.14 }, look(0.700, 0.692, -0.046));
    if (hi) { const p = F(0.535, 0.690, -0.026), q = F(0.700, 0.692, -0.026); trim.add(new THREE.SphereGeometry(0.013, 12, 8), { color: 0xfff6e0, rough: 0.15, emit: 1 }, [p[0], p[1], p[2]]); trim.add(new THREE.SphereGeometry(0.0135, 12, 8), { color: 0xff8c1a, rough: 0.15, emit: 0.10 }, [q[0], q[1], q[2]]); trim.add(new THREE.CylinderGeometry(0.017, 0.017, 0.010, 14), CHROME, [p[0], p[1], p[2] + 0.010], [Math.PI / 2, 0, 0]); }
    // divisória entre as câmaras e nervuras verticais do refletor
    trim.sheet({ u: [0.618, 0.630, 1], v: [0.617, 0.766, 4], f: (a, y) => F(a, y, -0.012), flip: fF, look: SIL }); if (hi) for (const [a0, m] of [[0.440, 6], [0.742, 8]] as const) for (let i = 0; i < m; i++) trim.sheet({ u: [a0 + i * 0.0105 - 0.004, a0 + i * 0.0105 + 0.004, 2], v: [0.622, 0.762, 3], f: (a, y) => F(a, y, -0.040 + 0.006 * Math.cos(((a - a0 - i * 0.0105) / 0.004) * 1.4)), flip: fF, look: SIL, sdf: (a, y) => S.lampSd(1, a, y) - 0.006 });
    glass.sheet({ u: [0.37, 0.89, n(30)], v: [0.60, 0.785, n(12)], f: (a, y) => F(a, y, 0.002), flip: fF, look: lens(0xdfe7ec, 0.10, 0.03), sdf: (a, y) => S.lampSd(1, a, y) - 0.002 });
  } else { box(-0.004, { ...CHROME, rough: 0.2, emit: 0.6 }, (a, y) => Math.min(S.lampSd(1, a, y), 0.63 - a)); box(-0.004, { color: 0xc9b79a, rough: 0.2 }, (a, y) => Math.min(S.lampSd(1, a, y), a - 0.63)); }
  // lanterna: metade de cima clara com nervuras, metade de baixo vermelha
  const T = (o: number, look: Look, sdf: (a: number, y: number) => number, kit = trim) => kit.sheet({ u: [0.45, 0.88, n(24)], v: [0.58, 0.895, n(18)], f: (a, y) => B(a, y, o), flip: fB, look, sdf }), tl = (a: number, y: number) => S.lampSd(-1, a, y), sp = S.TAIL_SPLIT;
  if (mid) {
    wall(-1, S.TAIL, 0.001, -0.036, { color: 0x74201a, rough: 0.5 });
    T(-0.034, { color: 0x9c0a07, rough: 0.35, emit: 2 }, (a, y) => Math.min(tl(a, y) + 0.003, sp - y)); T(-0.034, { color: 0xc3c6c8, metal: 0.6, rough: 0.28 }, (a, y) => Math.min(tl(a, y) + 0.003, y - sp));
    if (hi) {
      for (let i = 0; i < 10; i++) { const y0 = sp + 0.010 + i * 0.0142; T(-0.010, { color: 0xd9dcde, rough: 0.3 }, (a, y) => Math.min(tl(a, y) - 0.012, 0.0022 - Math.abs(y - y0))); }
      for (const a0 of [0.545, 0.625, 0.700]) T(-0.016, { color: 0x8c9094, metal: 0.4, rough: 0.35 }, (a, y) => Math.min(tl(a, y) - 0.010, 0.003 - Math.abs(a - a0), y - sp)); for (const [a0, c] of [[0.585, 0xf0f0ea], [0.665, 0xff8c1a]] as const) { const p = B(a0, 0.800, -0.022); trim.add(new THREE.SphereGeometry(0.014, 12, 8), { color: c, rough: 0.2, emit: 0.05 }, [p[0], p[1], p[2]]); }
      for (let i = 0; i < 9; i++) { const y0 = 0.604 + i * 0.0136; T(-0.012, { color: 0x7d0906, rough: 0.3, emit: 2 }, (a, y) => Math.min(tl(a, y) - 0.012, 0.0016 - Math.abs(y - y0))); }
    }
    T(0.002, lens(0x7d0806, 0.72, 0.05), (a, y) => Math.min(tl(a, y) - 0.002, sp - y), glass); T(0.002, lens(0xe6dfda, 0.24, 0.05), (a, y) => Math.min(tl(a, y) - 0.011, y - sp), glass); T(0.002, lens(0x8e0b07, 0.80, 0.05), (a, y) => Math.min(tl(a, y) - 0.002, 0.011 - tl(a, y), y - sp), glass);
  } else { T(0.0, { color: 0xa50d09, rough: 0.2, emit: 2 }, (a, y) => Math.min(tl(a, y), sp - y)); T(0.0, { color: 0xc2b5ae, rough: 0.25 }, (a, y) => Math.min(tl(a, y), y - sp)); }
}

/** Emblema redondo: aro cromado, disco azul e letras. */
function roundel(trim: MeshKit, m: THREE.Matrix4, r: number, hi: boolean) {
  const T = (x: number, y: number, z: number) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)); const n = hi ? 36 : 12;
  trim.addM(new THREE.TorusGeometry(r * 0.88, r * 0.12, hi ? 8 : 4, n), CHROME, T(0, 0, 0.003)); trim.addM(new THREE.CircleGeometry(r * 0.86, n), { color: 0x16315f, rough: 0.25, metal: 0.3 }, T(0, 0, 0.004)); if (!hi) return;
  trim.addM(new THREE.TorusGeometry(r * 0.66, r * 0.035, 6, n), CHROME, T(0, 0, 0.005)); const q = new THREE.Vector3(); glyphs(trim, 'FIAT', r * 0.62, (u, v) => { q.set(u * 0.60, v * 0.9, 0.0068).applyMatrix4(m); return [q.x, q.y, q.z]; }, CHROME, r * 0.13);
}
function plate(trim: MeshKit, y: number, z: number, fr: number, tilt: number, hi: boolean) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, fr > 0 ? 0 : Math.PI, 0, 'YXZ')); m.setPosition(0, y, z); const q = new THREE.Vector3(), P = (g: THREE.BufferGeometry, l: Look, x: number, v: number, d: number) => trim.addM(g, l, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, v, d)));
  P(new THREE.BoxGeometry(0.414, 0.140, 0.008), BLACK, 0, 0, -0.004); P(new THREE.BoxGeometry(0.400, 0.128, 0.006), { color: 0xaeb2b5, rough: 0.42, metal: 0.25 }, 0, 0, 0); if (!hi) { P(new THREE.BoxGeometry(0.30, 0.050, 0.002), { color: 0x3a3c3f, rough: 0.6 }, 0, -0.012, 0.004); return; }
  glyphs(trim, 'UNO-1000', 0.066, (u, v) => { q.set(u * 0.76, v - 0.014, 0.0042).applyMatrix4(m); return [q.x, q.y, q.z]; }, { color: 0x0f1012, rough: 0.5 }, 0.0095); glyphs(trim, 'SC-RALLYE', 0.014, (u, v) => { q.set(u, v + 0.045, 0.0042).applyMatrix4(m); return [q.x, q.y, q.z]; }, { color: 0x0f1012, rough: 0.5 }, 0.0022);
  for (const x of [-0.17, 0.17]) P(new THREE.CylinderGeometry(0.005, 0.005, 0.004, 8).rotateX(Math.PI / 2), STEEL, x, 0.045, 0.004);
}

function front({ trim }: Kits, lod: number) {
  const hi = lod === 0, X = (x: number, y: number, o: number) => { const p = S.ring(1, Math.abs(x), y, o); return [Math.sign(x || 1) * p[0], p[1], p[2]]; }, SL: Look = { color: 0x25282b, rough: 0.5 };
  trim.sheet({ u: [-0.43, 0.43, 8], v: [0.31, 0.775, 8], f: (x, y) => X(x, y, -0.030), look: DARK });
  // réguas da grade: cada uma inclinada, com quina à frente
  const bar = (y0: number, h: number, sd: (x: number, y: number) => number, w: number, o: number) => { trim.sheet({ u: [-w, w, hi ? 32 : 10], v: [0, 1, hi ? 4 : 1], f: (x, t) => X(x, y0 + t * h, o - t * 0.022 + 0.004 * Math.sin(t * Math.PI)), look: SL, sdf: (x, t) => sd(x, y0 + t * h) + 0.004 }); if (hi) trim.sheet({ u: [-w, w, 32], v: [0, 1, 1], f: (x, t) => X(x, y0 - t * 0.003, o - t * 0.024), flip: true, look: SL, sdf: (x) => sd(x, y0 + 0.004) + 0.004 }); };
  for (let i = 0; i < (lod < 2 ? 5 : 3); i++) bar(0.600 + i * (lod < 2 ? 0.0335 : 0.056), lod < 2 ? 0.024 : 0.034, (x, y) => sdPoly(S.GRILLE, x, y), 0.41, 0.006); if (lod < 2) for (let i = 0; i < 2; i++) bar(0.348 + i * 0.030, 0.016, (x, y) => sdPoly(S.INTAKE, x, y), 0.35, 0.036);
  const e = X(0, 0.690, 0.012); roundel(trim, new THREE.Matrix4().makeTranslation(e[0], e[1], e[2]), 0.043, hi);
  const p = X(0, 0.490, S.bumpOut(1, 0, 0.49) + 0.010); plate(trim, 0.490, p[2], 1, -0.05, hi);
  if (hi) { // engate de reboque, exigido em rali, e parafusos do para-choque
    trim.add(new THREE.TorusGeometry(0.026, 0.007, 8, 18), { color: 0xb51d14, rough: 0.5 }, [-0.40, 0.300, X(0.40, 0.30, 0.055)[2]], [0, 0.5, 0]); for (const x of [-0.50, 0.50]) for (const y of [0.300]) { const q = X(x, y, S.bumpOut(1, 0.5, y)); trim.add(new THREE.CylinderGeometry(0.007, 0.007, 0.005, 8), STEEL, [q[0], q[1], q[2]], [Math.PI / 2, 0, 0]); }
  }
}

function rear({ trim }: Kits, lod: number) {
  const hi = lod === 0, X = (x: number, y: number, o: number) => { const p = S.ring(-1, Math.abs(x), y, o); return [Math.sign(x || 1) * p[0], p[1], p[2]]; };
  const p = X(0, 0.440, S.bumpOut(-1, 0, 0.44) + 0.010); plate(trim, 0.440, p[2], -1, -0.04, hi); if (lod === 2) return;
  // emblema, fechadura e nome na tampa
  const tilt = -Math.atan2(S.faceZ(-1, 0.93) - S.faceZ(-1, 0.85), 0.08), rm = (x: number, y: number, o: number) => { const q = X(x, y, o), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, Math.PI, 0, 'YXZ')); m.setPosition(q[0], q[1], q[2]); return m; };
  roundel(trim, rm(0, 0.868, 0.006), 0.036, hi); trim.addM(new THREE.CylinderGeometry(0.011, 0.012, 0.010, 14).rotateX(Math.PI / 2), STEEL, rm(0, 0.795, 0.004)); if (!hi) return; trim.addM(new THREE.BoxGeometry(0.002, 0.009, 0.004), DARK, rm(0, 0.795, 0.009));
  const badge = (s: string, h: number, x0: number, y0: number, sl: number, w: number) => glyphs(trim, s, h, (u, v) => X(x0 - u, y0 + v, 0.0035), { color: 0x8f959b, metal: 0.9, rough: 0.22 }, w, sl); badge('Mille', 0.034, 0.500, 0.918, 0.28, 0.0062); badge('FIRE', 0.015, 0.455, 0.888, 0.28, 0.0030); badge('FLEX', 0.017, -0.520, 0.915, 0.28, 0.0032);
  // dobradiças da tampa, luz de placa
  for (const x of [-0.36, 0.36]) { const q = S.strip(S.S_HATCH - 0.004, x / S.halfAt(S.S_HATCH), 0.004); trim.add(soft(0.055, 0.012, 0.030, 0.5, 10, 6), BLACK, [q[0], q[1], q[2]]); } for (const x of [-0.13, 0.13]) { const q = X(x, 0.524, S.bumpOut(-1, 0, 0.524) + 0.003); trim.add(new THREE.BoxGeometry(0.036, 0.010, 0.008), { color: 0xe8e6da, rough: 0.3 }, [q[0], q[1], q[2]]); }
}
