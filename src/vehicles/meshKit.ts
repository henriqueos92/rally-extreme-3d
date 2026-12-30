import * as THREE from 'three';

export type P2 = [number, number];
/** Polígono com cantos arredondados -> polilinha densa. */
export function fillet(pts: [number, number, number?][], closed = true, seg = 6): P2[] {
  const n = pts.length, out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0] = pts[i]; if (!r || (!closed && (i === 0 || i === n - 1))) { out.push([x, y]); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], ux = a[0] - x, uy = a[1] - y, vx = b[0] - x, vy = b[1] - y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    const d = Math.min(r, lu * 0.49, lv * 0.49), p0 = [x + (ux / lu) * d, y + (uy / lu) * d], p1 = [x + (vx / lv) * d, y + (vy / lv) * d];
    for (let k = 0; k <= seg; k++) { const t = k / seg, m = 1 - t; out.push([m * m * p0[0] + 2 * m * t * x + t * t * p1[0], m * m * p0[1] + 2 * m * t * y + t * t * p1[1]]); }
  }
  return out;
}
/** Distância assinada a polígono: positiva dentro. */
export function sdPoly(p: P2[], x: number, y: number) {
  let d = 1e9, s = -1;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1], t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by);
    if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) s = -s;
  }
  return s * Math.sqrt(d);
}
export const sdBox = (x: number, y: number, cx: number, cy: number, hx: number, hy: number, r = 0) => { const dx = Math.abs(x - cx) - hx + r, dy = Math.abs(y - cy) - hy + r; return -(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r); };

export interface Look { color?: number; metal?: number; rough?: number; emit?: number }
const M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), va = new THREE.Vector3(), col = new THREE.Color();

/** Acumula malhas em um único buffer, com cor e propriedades PBR por vértice. */
export class MeshKit {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; m: number[] = [];
  tri(a: number[], b: number[], c: number[], na: number[], nb: number[], nc: number[], ua: P2, ub: P2, uc: P2, l: Look) {
    this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.uv.push(...ua, ...ub, ...uc); col.set(l.color ?? 0xffffff);
    for (let i = 0; i < 3; i++) { this.c.push(col.r, col.g, col.b); this.m.push(l.metal ?? 0, l.rough ?? 0.6, l.emit ?? 0); }
  }
  add(g: THREE.BufferGeometry, l: Look, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) {
    M.compose(va.set(...pos).clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)); return this.addM(g, l, M);
  }
  addM(g0: THREE.BufferGeometry, l: Look, mat: THREE.Matrix4) {
    const g = g0.index ? g0.toNonIndexed() : g0, P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'); N3.getNormalMatrix(mat); col.set(l.color ?? 0xffffff); const flip = mat.determinant() < 0;
    const push = (i: number) => { va.fromBufferAttribute(P, i).applyMatrix4(mat); this.p.push(va.x, va.y, va.z); va.fromBufferAttribute(N, i).applyMatrix3(N3).normalize(); this.n.push(va.x, va.y, va.z); this.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); this.c.push(col.r, col.g, col.b); this.m.push(l.metal ?? 0, l.rough ?? 0.6, l.emit ?? 0); };
    for (let i = 0; i < P.count; i += 3) { push(i); push(flip ? i + 2 : i + 1); push(flip ? i + 1 : i + 2); } return this;
  }
  tube(pts: [number, number, number][], r: number, l: Look, seg = 6, curve = false) {
    if (curve) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); return this.add(new THREE.TubeGeometry(c, pts.length * 5, r, seg), l); }
    for (let i = 1; i < pts.length; i++) { const a = new THREE.Vector3(...pts[i - 1]), b = new THREE.Vector3(...pts[i]), d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); this.addM(g, l, new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); }
    return this;
  }
  /**
   * Superfície paramétrica f(u,v) recortada onde sdf(u,v) < 0. As bordas do recorte
   * ganham um lábio (dobra da chapa) com deslocamento `lip`.
   */
  sheet(o: { u: [number, number, number]; v: [number, number, number]; f: (u: number, v: number) => number[]; sdf?: (u: number, v: number) => number; uv?: (u: number, v: number) => P2; lip?: (p: number[], n: number[]) => number[]; flip?: boolean; look: Look; lipLook?: Look }) {
    const [u0, u1, nu] = o.u, [v0, v1, nv] = o.v, e = 0.004, sg = o.flip ? -1 : 1, uvf = o.uv ?? ((u, v) => [u, v] as P2);
    type Vt = { u: number; v: number; d: number; p?: number[]; n?: number[] };
    const ev = (q: Vt) => { if (q.p) return; q.p = o.f(q.u, q.v); const a = o.f(q.u + e, q.v), b = o.f(q.u - e, q.v), c = o.f(q.u, q.v + e), d = o.f(q.u, q.v - e), ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = sg / (Math.hypot(x, y, z) || 1); q.n = [x * l, y * l, z * l]; };
    const G: Vt[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = u0 + ((u1 - u0) * i) / nu, v = v0 + ((v1 - v0) * j) / nv; let d = o.sdf ? o.sdf(u, v) : 1; if (Math.abs(d) < 1e-5) d = 1e-5; G.push({ u, v, d }); }
    const emit = (t: Vt[]) => {
      const poly: Vt[] = [], cut: Vt[] = [];
      for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3]; if (a.d > 0) poly.push(a); if (a.d > 0 !== b.d > 0) { let k = a.d / (a.d - b.d); const q: Vt = { u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k, d: 0 }; if (o.sdf) { const r = o.sdf(q.u, q.v); k += (a.d > 0 ? 1 : -1) * r / Math.max(0.004, Math.hypot(b.u - a.u, b.v - a.v)) * 0.8; k = Math.max(0, Math.min(1, k)); q.u = a.u + (b.u - a.u) * k; q.v = a.v + (b.v - a.v) * k; } poly.push(q); cut.push(q); } }
      if (poly.length < 3) return; poly.forEach(ev);
      for (let i = 1; i + 1 < poly.length; i++) { const [a, b, c] = o.flip ? [poly[0], poly[i + 1], poly[i]] : [poly[0], poly[i], poly[i + 1]]; this.tri(a.p!, b.p!, c.p!, a.n!, b.n!, c.n!, uvf(a.u, a.v), uvf(b.u, b.v), uvf(c.u, c.v), o.look); }
      if (o.lip && cut.length === 2) {
        const [a, b] = cut, la = o.lip(a.p!, a.n!), lb = o.lip(b.p!, b.n!), A = a.p!, B = b.p!, C = A.map((x, i) => x + la[i]), D = B.map((x, i) => x + lb[i]);
        const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; let n = [e1[1] * la[2] - e1[2] * la[1], e1[2] * la[0] - e1[0] * la[2], e1[0] * la[1] - e1[1] * la[0]]; const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((x) => x / l); const m = n.map((x) => -x), K = o.lipLook ?? o.look, z: P2 = la[3] && lb[3] ? uvf((a.u + b.u) / 2, (a.v + b.v) / 2) : [0.001, 0.001]; // 4º valor: dobra na cor da chapa, não no preto do canto da textura
        this.tri(A, C, B, m, m, m, z, z, z, K); this.tri(B, C, D, m, m, m, z, z, z, K); this.tri(A, B, C, n, n, n, z, z, z, K); this.tri(B, D, C, n, n, n, z, z, z, K);
      }
    };
    const W = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = G[j * W + i], b = G[j * W + i + 1], c = G[(j + 1) * W + i], d = G[(j + 1) * W + i + 1]; if (a.d <= 0 && b.d <= 0 && c.d <= 0 && d.d <= 0) continue; emit([a, b, d]); emit([a, d, c]); }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aMR', new THREE.Float32BufferAttribute(this.m, 3)); return g;
  }
}
