import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VEHICLES } from '../../shared/vehicle';
import { buildUno, HEADLIGHTS, LADDER_PIVOT, PARTS, STEER_POS, WIPE, WIPE_N } from '../../src/vehicles/fiatUno';
import * as S from '../../src/vehicles/unoShape';

const lods = ([0, 1, 2] as const).map((l) => buildUno(l)), tris = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };
describe('modelo do Uno Mille', () => {
  it('não tem vértice, normal nem cor inválidos em nenhum nível de detalhe', () => { for (const g of lods) for (const p of PARTS) for (const a of ['position', 'normal', 'uv', 'color', 'aMR']) expect(Array.from(g[p].getAttribute(a).array).every(Number.isFinite), `${p}/${a}`).toBe(true); });
  it('segue as medidas do carro de verdade: 3,69 × 1,55 × 1,45 m', () => { for (const g of lods.slice(0, 2)) { const a = box(g.paint).clone(), t = new THREE.Box3().copy(a).union(box(g.trim)); expect(t.max.z - t.min.z).toBeGreaterThan(3.6); expect(t.max.z - t.min.z).toBeLessThan(3.76); expect(a.max.x - a.min.x).toBeGreaterThan(1.5); expect(a.max.x - a.min.x).toBeLessThan(1.6); expect(a.max.y).toBeGreaterThan(1.43); expect(a.max.y).toBeLessThan(1.48); } });
  it('é simétrico, com exceção do bocal do tanque', () => { const b = box(lods[0].paint); expect(b.max.x).toBeCloseTo(-b.min.x, 2); });
  it('as rodas têm o raio e a posição da física, e cabem nas caixas de roda', () => { for (const v of VEHICLES) { expect(S.AX).toBeCloseTo(v.wheelBase / 2, 2); for (const g of lods) { const b = box(g.wheel); expect(b.max.y).toBeGreaterThan(v.radius - 0.004); expect(b.max.y).toBeLessThan(v.radius + 0.006); expect(b.max.y).toBeLessThan(S.AR); expect(v.trackW / 2 + b.max.x).toBeLessThan(S.W(S.AX, 0.6) + 0.02); } } });
  it('a escada fica acima do teto e abaixo dela está o bagageiro', () => { for (const g of lods) { const b = box(g.ladder); expect(LADDER_PIVOT.y + b.min.y).toBeGreaterThan(1.30); expect(b.max.z - b.min.z).toBeGreaterThan(2.8); } expect(LADDER_PIVOT.y).toBeGreaterThan(1.47); });
  it('faróis, volante e limpadores ficam onde o jogo espera', () => { for (const [x, y] of HEADLIGHTS) expect(S.lampSd(1, Math.abs(x), y)).toBeGreaterThan(0.03); expect(Math.abs(STEER_POS[0])).toBeLessThan(0.4); for (const w of WIPE) { expect(w.length).toBe(WIPE_N + 1); for (const m of w) { const e = m.elements; expect(e.every(Number.isFinite)).toBe(true); expect(m.determinant()).toBeCloseTo(1, 3); } } });
  it('cada nível de detalhe cabe no seu orçamento', () => { const t = lods.map((g) => PARTS.reduce((a, p) => a + tris(g[p]) * (p === 'wheel' ? 4 : p === 'arm' || p === 'wiper' ? 2 : 1), 0)); console.log('triângulos por carro', t.join(' / ')); expect(t[0]).toBeLessThan(260000); expect(t[1]).toBeLessThan(52000); expect(t[2]).toBeLessThan(11000); });
});
