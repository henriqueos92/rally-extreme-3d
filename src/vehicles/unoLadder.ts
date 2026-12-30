import * as THREE from 'three';
import { glyphs } from './glyphs';
import { MeshKit, type Look } from './meshKit';
import { ALU, BLACK, soft, STEEL } from './unoBody';

export const RACK_Z = [-0.10, -1.10] as const, RACK_Y = 1.489;
/** Escada extensível de alumínio, dois lances; origem no apoio do bagageiro (LADDER_PIVOT). */
export function buildLadder(lod: number) {
  const k = new MeshKit(), hi = lod === 0, L = 2.95, FOOT: Look = { color: 0x141516, rough: 0.85 }, RUNG: Look = { ...ALU, rough: 0.44 }, YEL: Look = { color: 0xe8b400, rough: 0.55 };
  for (const [y, w, z0, len, up] of [[0.034, 0.205, 0.08, L, 0], [0.096, 0.172, -0.02, L - 0.16, 1]] as const) {
    for (const g of [1, -1]) {
      if (lod < 2) { // montante em C: alma, abas e dobras de reforço
        k.add(new THREE.BoxGeometry(0.0032, 0.058, len), ALU, [g * w, y, z0]); for (const h of [1, -1]) { k.add(new THREE.BoxGeometry(0.024, 0.0032, len), ALU, [g * (w - 0.0105), y + h * 0.0275, z0]); if (hi) k.add(new THREE.BoxGeometry(0.0028, 0.009, len), ALU, [g * (w - 0.0212), y + h * 0.0236, z0]); }
        if (hi) k.add(new THREE.BoxGeometry(0.0012, 0.012, len - 0.02), { ...ALU, rough: 0.22 }, [g * (w + 0.0018), y, z0]);
      } else k.add(new THREE.BoxGeometry(0.022, 0.058, len), ALU, [g * (w - 0.010), y, z0]);
      for (const e of [1, -1]) if (hi) k.add(soft(0.036, 0.068, 0.056, 0.35, 12, 8), up ? BLACK : FOOT, [g * (w - 0.010), y, z0 + (e * len) / 2]); else if (lod < 2) k.add(new THREE.BoxGeometry(0.034, 0.064, 0.05), FOOT, [g * (w - 0.010), y, z0 + (e * len) / 2]);
    }
    const n = 11; for (let i = 0; i < n; i++) {
      const z = z0 - len / 2 + 0.15 + (i * (len - 0.30)) / (n - 1); k.add(new THREE.CylinderGeometry(0.0145, 0.0145, w * 2 - 0.004, [12, 6, 4][lod]), RUNG, [0, y, z], [0, 0, Math.PI / 2], [1, 1, 1.12]);
      if (hi) for (const g of [1, -1]) { k.add(new THREE.CylinderGeometry(0.0195, 0.0195, 0.003, 14), ALU, [g * (w + 0.0024), y, z], [0, 0, Math.PI / 2]); k.add(new THREE.CylinderGeometry(0.0205, 0.0165, 0.006, 14), RUNG, [g * (w - 0.006), y, z], [0, 0, Math.PI / 2]); }
    }
  }
  if (lod < 2) { // guias entre os lances, travas de degrau e parafusos
    for (const z of [1.25, -1.22]) for (const g of [1, -1]) { k.add(new THREE.BoxGeometry(0.005, 0.090, 0.040), STEEL, [g * 0.2095, 0.070, z]); k.add(new THREE.BoxGeometry(0.036, 0.004, 0.040), STEEL, [g * 0.193, 0.115, z]); if (hi) for (const h of [0.040, 0.092]) k.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 6), STEEL, [g * 0.2145, h, z], [0, 0, Math.PI / 2]); }
    for (const g of [1, -1]) { k.add(new THREE.BoxGeometry(0.010, 0.062, 0.026), STEEL, [g * 0.150, 0.066, -1.02]); k.add(new THREE.BoxGeometry(0.012, 0.018, 0.052), YEL, [g * 0.150, 0.042, -1.00]); }
    // grampos do bagageiro: chapa em L por fora do montante, com borboleta
    RACK_Z.forEach((z0) => { const z = z0 + 0.55; for (const g of [1, -1]) { k.add(new THREE.BoxGeometry(0.004, 0.078, 0.046), STEEL, [g * 0.2125, 0.022, z]); k.add(new THREE.BoxGeometry(0.030, 0.004, 0.046), STEEL, [g * 0.199, 0.0635, z]); k.add(new THREE.BoxGeometry(0.044, 0.004, 0.046), STEEL, [g * 0.232, -0.0145, z]); k.add(new THREE.CylinderGeometry(0.005, 0.005, 0.030, 8), STEEL, [g * 0.236, -0.004, z]); if (hi) { k.add(new THREE.CylinderGeometry(0.009, 0.010, 0.010, 10), STEEL, [g * 0.236, 0.010, z]); for (const e of [1, -1]) k.add(soft(0.020, 0.014, 0.005, 0.6, 8, 6), STEEL, [g * 0.236 + e * 0.013, 0.018, z], [0, 0, e * 0.4]); } } });
  }
  // cintas com catraca, presas à travessa
  for (const z0 of RACK_Z) { const z = z0 + 0.55 + 0.075, o: Look = { color: 0xd9560e, rough: 0.82 }, p = [[-0.300, -0.024], [-0.226, 0.066], [-0.186, 0.1275], [0.186, 0.1275], [0.226, 0.066], [0.300, -0.024]], z2 = 0.016; for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], l = Math.hypot(x1 - x0, y1 - y0); k.add(new THREE.BoxGeometry(l + 0.002, 0.0025, z2 * 2), o, [(x0 + x1) / 2, (y0 + y1) / 2, z], [0, 0, Math.atan2(y1 - y0, x1 - x0)]); } if (lod < 2) { k.add(new THREE.BoxGeometry(0.082, 0.016, 0.044), STEEL, [0.085, 0.137, z]); k.add(new THREE.CylinderGeometry(0.009, 0.009, 0.056, 10), STEEL, [0.062, 0.145, z], [Math.PI / 2, 0, 0]); k.add(new THREE.BoxGeometry(0.050, 0.007, 0.038), BLACK, [0.112, 0.149, z], [0, 0, 0.12]); } }
  if (hi) { // etiqueta e corda do lance móvel
    for (const g of [1, -1]) { k.add(new THREE.BoxGeometry(0.0010, 0.034, 0.200), YEL, [g * 0.2082, 0.034, 0.72]); glyphs(k, 'FORTE RETA', 0.014, (u, v) => [g * 0.2090, 0.034 + v, 0.72 - g * u], { color: 0x111111, rough: 0.6 }, 0.0024); }
    k.tube([[0.02, 0.118, 1.18], [0.03, 0.112, 0.6], [0.015, 0.113, 0.0], [0.03, 0.112, -0.7], [0.02, 0.116, -1.20]], 0.0045, { color: 0xcfc9b4, rough: 0.95 }, 5, true);
  }
  // bandeirola na ponta que passa do carro
  const cloth = (flip: boolean) => k.sheet({ u: [0, 0.20, lod ? 3 : 8], v: [-0.08, 0.08, lod ? 2 : 6], f: (u, v) => [v + Math.sin(u * 18) * 0.010, 0.02 - u * 0.85, -L / 2 + 0.05 - Math.sin(u * 13 + v * 9) * 0.016 - u * 0.25 - (flip ? 0.001 : 0)], flip, look: { color: 0xc4120e, rough: 0.9 } }); cloth(false); cloth(true);
  return k.build();
}
