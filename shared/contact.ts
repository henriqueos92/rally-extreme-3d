import type RAPIER from '@dimforge/rapier3d-compat';
import { DT } from './config';

type V3 = { x: number; y: number; z: number };
/** O mínimo que o contato precisa: um corpo com pose e velocidade em cache. */
export interface CrushBody { body: RAPIER.RigidBody; p: V3; q: V3 & { w: number }; v: V3; w: V3; ghost: number }

/** Contorno externo da lataria em planta (m): meia largura, meio comprimento, centro e raio dos cantos. */
export const SHELL = { hx: 0.77, hz: 1.83, cz: 0.06, r: 0.24 };
/** Quanto a lataria cede antes de encostar no núcleo sólido, por carro. */
export const CRUSH = 0.09;
/** Rigidez (N/m), amortecimento (N·s/m) e fração devolvida ao afastar: a chapa amassa, não quica. */
const K = 620000, C = 9000, GIVE_BACK = 0.07, MU = 0.34;

/** Pontos do contorno testados contra o outro carro. */
const RIM: [number, number][] = (() => {
  const o: [number, number][] = [], { hx, hz, cz, r } = SHELL, k = r * (1 - Math.SQRT1_2);
  for (const s of [-1, 1]) {
    for (const x of [-0.42, 0, 0.42]) o.push([x, cz + s * hz]);
    for (const z of [-1.25, -0.62, 0, 0.62, 1.25]) o.push([s * hx, cz + z]);
    for (const e of [-1, 1]) o.push([s * (hx - k), cz + e * (hz - k)]);
  }
  return o;
})();
const N = RIM.length * 2;
const cx = new Float64Array(N), cz_ = new Float64Array(N), nx = new Float64Array(N), nz = new Float64Array(N), dp = new Float64Array(N);

const yawAxis = (b: { q: V3 & { w: number } }) => { const { x, y, z, w } = b.q, fx = 2 * (x * z + y * w), fz = 1 - 2 * (x * x + y * y), l = 1 / (Math.hypot(fx, fz) || 1); return [fx * l, fz * l]; };
const upY = (b: CrushBody) => 1 - 2 * (b.q.x * b.q.x + b.q.z * b.q.z);

/** Testa o contorno de `a` dentro de `b`. A normal é sempre horizontal, então um carro não sobe no outro. */
function probe(a: { p: { x: number; z: number } }, b: { p: { x: number; z: number } }, af: number[], bf: number[], sign: number, n: number, margin = 0) {
  const cz = SHELL.cz, hx = SHELL.hx + margin, hz = SHELL.hz + margin, r = SHELL.r + margin;
  for (const [lx, lz] of RIM) {
    const X = a.p.x + af[1] * lx + af[0] * lz, Z = a.p.z - af[0] * lx + af[1] * lz;
    const dx = X - b.p.x, dz = Z - b.p.z, x = dx * bf[1] - dz * bf[0], z = dx * bf[0] + dz * bf[1] - cz;
    const qx = Math.abs(x) - hx + r, qz = Math.abs(z) - hz + r;
    const ox = Math.max(qx, 0), oz = Math.max(qz, 0), len = Math.hypot(ox, oz), d = r - len - Math.min(Math.max(qx, qz), 0);
    if (d <= 0) continue;
    let mx = 0, mz = 0;
    if (len > 1e-6) { mx = (ox / len) * Math.sign(x); mz = (oz / len) * Math.sign(z); } else if (qx > qz) mx = Math.sign(x) || 1; else mz = Math.sign(z) || 1;
    // normal apontando de b para a, sempre expressa como "empurra o primeiro carro"
    cx[n] = X; cz_[n] = Z; dp[n] = d; nx[n] = (bf[1] * mx + bf[0] * mz) * sign; nz[n] = (-bf[0] * mx + bf[1] * mz) * sign; n++;
  }
  return n;
}

/**
 * Força de deformação entre dois carros próximos: cresce com o amassado, dissipa a energia do choque
 * e arrasta a lataria de lado. Chamar uma vez por tick, antes de `world.step()`. Devolve a força (N).
 */
export function crushPair(a: CrushBody, b: CrushBody): number {
  if (a.ghost > 0 || b.ghost > 0) return 0;
  const ddx = a.p.x - b.p.x, ddz = a.p.z - b.p.z;
  if (ddx * ddx + ddz * ddz > 18 || Math.abs(a.p.y - b.p.y) > 1.1 || upY(a) < 0.55 || upY(b) < 0.55) return 0;
  const af = yawAxis(a), bf = yawAxis(b);
  const n = probe(b, a, bf, af, -1, probe(a, b, af, bf, 1, 0));
  if (!n) return 0;
  let sum = 0; const y = (a.p.y + b.p.y) / 2 + 0.5, k = K / Math.max(2, n), c = C / Math.max(2, n);
  const vel = (o: CrushBody, X: number, Z: number) => {
    // o centro de massa fica a ~0,47 m do chão, sobre a base do carro
    const rx = X - o.p.x, rz = Z - o.p.z, ry = y - o.p.y - 0.47;
    return [o.v.x + o.w.y * rz - o.w.z * ry, o.v.z + o.w.x * ry - o.w.y * rx];
  };
  for (let i = 0; i < n; i++) {
    const va = vel(a, cx[i], cz_[i]), vb = vel(b, cx[i], cz_[i]), rx = va[0] - vb[0], rz = va[1] - vb[1];
    const vn = rx * nx[i] + rz * nz[i]; // negativo: aproximando
    const load = vn < 0 ? 1 : Math.max(GIVE_BACK, 1 - vn * 1.6);
    const f = Math.min(90000, k * dp[i] * load + (vn < 0 ? -vn * c * Math.min(1, dp[i] / 0.03) : 0));
    const tx = rx - vn * nx[i], tz = rz - vn * nz[i], vt = Math.hypot(tx, tz), g = (MU * f) / (vt + 0.6);
    const ix = (nx[i] * f - tx * g) * DT, iz = (nz[i] * f - tz * g) * DT, at = { x: cx[i], y, z: cz_[i] };
    a.body.applyImpulseAtPoint({ x: ix, y: 0, z: iz }, at, true); b.body.applyImpulseAtPoint({ x: -ix, y: 0, z: -iz }, at, true);
    sum += f;
  }
  return sum;
}
/** Aplica o contato entre todos os pares próximos. */
export function crushAll(l: readonly CrushBody[]) { for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) crushPair(l[i], l[j]); }

type Placed = { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number };
/** Só para os efeitos: ponto médio e normal do contato entre dois carros desenhados. */
export function crushProbe(a: Placed, b: Placed, margin: number) {
  if (Math.abs(a.y - b.y) > 1.1) return null;
  const A = { p: a, q: { x: a.qx, y: a.qy, z: a.qz, w: a.qw } }, B = { p: b, q: { x: b.qx, y: b.qy, z: b.qz, w: b.qw } }, af = yawAxis(A), bf = yawAxis(B), n = probe(B, A, bf, af, -1, probe(A, B, af, bf, 1, 0, margin), margin);
  if (!n) return null; let x = 0, z = 0, mx = 0, mz = 0, w = 0;
  for (let i = 0; i < n; i++) { const d = dp[i]; x += cx[i] * d; z += cz_[i] * d; mx += nx[i] * d; mz += nz[i] * d; w += d; }
  const l = Math.hypot(mx, mz) || 1; return { x: x / w, z: z / w, nx: mx / l, nz: mz / l };
}
