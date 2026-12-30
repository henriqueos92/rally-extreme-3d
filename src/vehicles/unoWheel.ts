import * as THREE from 'three';
import { glyphs } from './glyphs';
import { MeshKit, type Look, type P2 } from './meshKit';
import { CHROME, DARK, STEEL } from './unoBody';

const lathe = (pr: P2[], n: number) => new THREE.LatheGeometry(pr.map(([r, x]) => new THREE.Vector2(r, x)), n);
/** Roda de aço aro 13 com calota do Mille e pneu 165/70. Na origem, face externa em +x; o raio é o da física. */
export function buildWheel(lod: number) {
  const k = new MeshKit(), R = 0.295, hi = lod === 0, n = [56, 26, 12][lod], AXIS: [number, number, number] = [0, 0, -Math.PI / 2], TYRE: Look = { color: 0x101011, rough: 0.88 }, HW = 0.086;
  // carcaça: talão, flanco abaulado, ombro
  const side: P2[] = [[0.178, 0.070], [0.186, 0.082], [0.205, 0.090], [0.232, 0.0925], [0.256, 0.090], [0.274, 0.083], [0.286, 0.073]], tread = hi ? 0.2865 : R - 0.001;
  const prof: P2[] = lod === 2 ? [[0.180, -0.075], [0.235, -0.092], [0.286, -0.073], [R, -0.05], [R, 0.05], [0.286, 0.073], [0.235, 0.092], [0.180, 0.075]] : [...side.map(([r, x]) => [r, -x] as P2), [tread, -0.062], [tread, 0.062], ...[...side].reverse()];
  k.add(lathe(prof, n), TYRE, [0, 0, 0], AXIS);
  const P = (r: number, a: number, x: number) => [x, Math.cos(a) * r, Math.sin(a) * r];
  if (hi) { // banda: duas nervuras centrais, blocos de ombro e lamelas; os sulcos são o fundo da carcaça
    const N = 34, blk = (x0: number, x1: number, a0: number, a1: number, sk: number, r1 = R) => {
      const seg = 1, z: P2 = [0, 0], q = (x: number, a: number, r: number) => P(r, a + (x - x0) * sk, x), quad = (a: number[], b: number[], c: number[], d: number[], m: number[]) => { k.tri(a, b, c, m, m, m, z, z, z, TYRE); k.tri(a, c, d, m, m, m, z, z, z, TYRE); };
      for (let i = 0; i < seg; i++) { const am = (a0 + a1) / 2, up = [0, Math.cos(am), Math.sin(am)], fw = [0, -Math.sin(am), Math.cos(am)], r0 = 0.284, re = r1 - (Math.max(Math.abs(x0), Math.abs(x1)) > 0.07 ? 0.007 : 0), l = Math.abs(x0) > Math.abs(x1) ? re : r1, rr = Math.abs(x1) > Math.abs(x0) ? re : r1;
        quad(q(x0, a0, l), q(x0, a1, l), q(x1, a1, rr), q(x1, a0, rr), up); quad(q(x0, a0, r0), q(x0, a1, r0), q(x0, a1, l), q(x0, a0, l), [-1, 0, 0]); quad(q(x1, a1, r0), q(x1, a0, r0), q(x1, a0, rr), q(x1, a1, rr), [1, 0, 0]); quad(q(x0, a1, r0), q(x1, a1, r0), q(x1, a1, rr), q(x0, a1, l), fw); quad(q(x1, a0, r0), q(x0, a0, r0), q(x0, a0, l), q(x1, a0, rr), fw.map((v) => -v)); }
    };
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, s = (Math.PI * 2) / N; blk(0.042, 0.078, a, a + s * 0.80, 1.1); blk(-0.078, -0.042, a + s * 0.5, a + s * 1.30, 1.1); blk(0.006, 0.036, a + s * 0.2, a + s * 1.08, -1.6); blk(-0.036, -0.006, a + s * 0.7, a + s * 1.58, -1.6); }
    // cravos discretos, pista de neve
    for (let i = 0; i < 34; i++) { const a = ((i + 0.4) / 34) * Math.PI * 2, x = i % 2 ? 0.060 : -0.060; k.add(new THREE.CylinderGeometry(0.0022, 0.0028, 0.004, 5), STEEL, P(R + 0.001, a, x) as [number, number, number], [a, 0, 0]); }
    // letras em relevo no flanco, na cor da borracha
    const L: Look = { color: 0x2b2b2c, rough: 0.7 }; for (const [t, a0, h] of [['NEVADA', 0, 0.026], ['165/70 R13', Math.PI, 0.017], ['RADIAL', Math.PI / 2, 0.012], ['TUBELESS', -Math.PI / 2, 0.012]] as const) glyphs(k, t, h, (u, v) => { const r = 0.236 + v, x = 0.0938 - Math.abs(r - 0.234) * 0.10; return P(r, a0 - u / 0.236, x); }, L, h * 0.15);
    for (const r of [0.212, 0.262]) k.add(new THREE.TorusGeometry(r, 0.0012, 4, n), TYRE, [r > 0.24 ? 0.0885 : 0.0915, 0, 0], [0, Math.PI / 2, 0]);
  } else if (lod === 1) for (const x of [-0.034, 0, 0.034]) k.add(new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, 0.007, n, 1, true), DARK, [x, 0, 0], AXIS);
  // aro de aço
  const RIM: Look = { color: 0x9da2a6, metal: 0.85, rough: 0.38 }, BACK: Look = { color: 0x15171a, rough: 0.6, metal: 0.3 };
  k.add(lathe([[0.158, -0.072], [0.160, 0.052], [0.168, 0.074], [0.178, 0.079], [0.181, 0.073]], n), RIM, [0, 0, 0], AXIS); if (lod < 2) k.add(lathe([[0.181, 0.073], [0.178, 0.079], [0.168, 0.074], [0.160, 0.052], [0.158, -0.072]], n), BACK, [0, 0, 0], AXIS);
  k.add(new THREE.CylinderGeometry(0.159, 0.159, 0.004, n), DARK, [-0.066, 0, 0], AXIS);
  // calota: cúpula com 14 rasgos radiais, rebaixo dos parafusos e emblema
  const SIL: Look = { color: 0xb4b9bd, metal: 0.55, rough: 0.30 }, M = 14, dome = (r: number) => 0.069 + 0.016 * (1 - (r / 0.170) ** 2) - 0.014 * Math.exp(-(((r - 0.058) / 0.017) ** 2)) - (r > 0.158 ? (r - 0.158) * 0.3 : 0);
  if (lod < 2) {
    const slot = (a: number, r: number) => { const w = (Math.PI * 2) / M, m = Math.abs(((a % w) + w) % w - w / 2) * r, half = 0.0065 + 0.0085 * ((r - 0.090) / 0.06); return Math.min(half - m, r - 0.092, 0.150 - r); }, hole = (a: number, r: number) => { const w = Math.PI / 2, b = ((a % w) + w) % w - w / 2; return 0.0125 - Math.hypot(Math.sin(b) * r, Math.cos(b) * r - 0.058); };
    k.sheet({ u: [0, Math.PI * 2, hi ? 168 : 56], v: [0.0, 0.172, hi ? 20 : 7], f: (a, r) => P(Math.max(r, 0.0005), a, dome(r)), flip: true, look: SIL, sdf: (a, r) => -Math.max(slot(a, r), hi ? hole(a, r) : -1), lip: hi ? () => [-0.010, 0, 0] : undefined, lipLook: { color: 0x7c8185, metal: 0.4, rough: 0.45 } });
    k.add(lathe([[0.172, 0.064], [0.030, 0.050], [0.0005, 0.050]].reverse() as P2[], hi ? 28 : 14), BACK, [0, 0, 0], AXIS);
    if (hi) {
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; k.add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.016, 6), STEEL, P(0.058, a, 0.066) as [number, number, number], AXIS); }
      k.add(new THREE.TorusGeometry(0.024, 0.0025, 6, 28), CHROME, [0.0865, 0, 0], [0, Math.PI / 2, 0]); k.add(new THREE.CircleGeometry(0.0235, 24), { color: 0x16315f, rough: 0.25, metal: 0.3 }, [0.0868, 0, 0], [0, Math.PI / 2, 0]); glyphs(k, 'FIAT', 0.013, (u, v) => [0.0874, v, -u * 0.72], CHROME, 0.0026);
      k.add(new THREE.CylinderGeometry(0.0035, 0.0045, 0.022, 8), { color: 0x0b0b0c, rough: 0.7 }, P(0.163, 0.22, 0.082) as [number, number, number], AXIS); // bico da válvula
    }
  } else { k.add(new THREE.CircleGeometry(0.170, n), SIL, [0.080, 0, 0], [0, Math.PI / 2, 0]); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; k.add(new THREE.PlaneGeometry(0.030, 0.055), BACK, P(0.120, a, 0.082) as [number, number, number], [0, Math.PI / 2, 0].map((v, j) => (j ? v : a)) as [number, number, number]); } }
  // cubo, disco e tambor pelo lado de dentro
  if (lod < 2) { k.add(new THREE.CylinderGeometry(0.120, 0.120, 0.012, hi ? 36 : 14), { color: 0x74777a, metal: 1, rough: 0.32 }, [-0.030, 0, 0], AXIS); k.add(new THREE.CylinderGeometry(0.058, 0.066, 0.050, hi ? 24 : 10), { color: 0x3a3d40, metal: 0.7, rough: 0.55 }, [-0.012, 0, 0], AXIS); }
  return k.build();
}
