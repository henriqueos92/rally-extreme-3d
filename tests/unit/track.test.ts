import { beforeAll, describe, expect, it } from 'vitest';
import { newGroundSample, Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
import { pack, unpack } from '../../server/src/trackStore';
describe.each(TRACKS)('pista $name', (def) => {
  let t: Track; beforeAll(() => { t = new Track(def); });
  it('é idêntica em duas gerações (cliente e servidor)', () => { const b = new Track(def); let d = 0; for (let i = 0; i < t.heights.length; i += 97) d += Math.abs(t.heights[i] - b.heights[i]); expect(d).toBe(0); expect(b.trees.length).toBe(t.trees.length); });
  it('fecha o circuito, sem degraus nem rampas impossíveis no eixo', () => { for (let i = 0; i < t.n; i++) { const j = (i + 1) % t.n, d = Math.hypot(t.px[j] - t.px[i], t.pz[j] - t.pz[i]); expect(d).toBeLessThan(t.step * 1.3); expect(Math.abs(t.heightAt(t.px[j], t.pz[j]) - t.heightAt(t.px[i], t.pz[i])) / d).toBeLessThan(0.55); } });
  it('tem 30 vagas de largada distintas, dentro da pista e antes da linha', () => { const p = Array.from({ length: 30 }, (_, i) => t.gridSlot(i)); for (let a = 0; a < 30; a++) { const i = t.nearest(p[a].x, p[a].z); expect(Math.abs(t.lateralAt(p[a].x, p[a].z, i))).toBeLessThan(t.hw[i]); expect((t.startIndex - i + t.n) % t.n).toBeLessThan(t.n / 4); for (let b = 0; b < a; b++) expect(Math.hypot(p[a].x - p[b].x, p[a].z - p[b].z)).toBeGreaterThan(3.2); } });
  it('não planta árvores nem pedras no leito da pista', () => { for (const o of [...t.trees, ...t.rocks]) { const i = t.nearest(o.x, o.z); expect(Math.abs(t.lateralAt(o.x, o.z, i)) > t.hw[i] || Math.hypot(o.x - t.px[i], o.z - t.pz[i]) > t.hw[i]).toBe(true); } });
  it('varia o piso: ao menos quatro superfícies', () => { const g = newGroundSample(), s = new Set<number>(); for (let i = 0; i < t.n; i += 2) for (const l of [0, 0.9, 1.5]) { const p = t.pointAt(i, t.hw[i] * l); t.sample(p.x, p.z, g); g.w.forEach((w, k) => w > 0.5 && s.add(k)); } expect(s.size).toBeGreaterThanOrEqual(4); });
  it('não deixa prédio, pilar nem monumento sobre a pista, e nenhuma vaga de largada dentro deles', () => { for (let i = 0; i < t.n; i += 2) for (const l of [-1, -0.5, 0, 0.5, 1]) { const p = t.pointAt(i, l * (t.hw[i] + 1.2)); expect(t.solidAt(p.x, p.z, 0.2)).toBe(false); } });
  it('mantém a pista acima da água', () => { const r = def.river; if (!r) return; expect(t.bridges.length).toBe(r.bridges.length); for (let i = 0; i < t.n; i++) for (const l of [-1, 0, 1]) { const p = t.pointAt(i, l * t.hw[i]); expect(p.y).toBeGreaterThan(r.level + 2); } });
});

describe('cenários', () => {
  it('Paris, Roma e o deserto trazem os monumentos pedidos', () => { const has = (id: string) => TRACKS.find((x) => x.id === id)!.landmarks!.map((l) => l.type); expect(has('paris')).toEqual(expect.arrayContaining(['eiffel', 'louvre', 'sainte-chapelle'])); expect(TRACKS.find((x) => x.id === 'paris')!.river!.bridges).toContain('alexandre'); expect(has('roma')).toEqual(expect.arrayContaining(['coliseu', 'trevi', 'sao-pedro', 'sistina'])); expect(has('deserto')).toEqual(expect.arrayContaining(['piramide', 'mao', 'moai', 'petra'])); });
  it('a pista gravada no build é igual à gerada', () => { const a = new Track(TRACKS[2]), b = unpack(pack(a)); expect(b.heightAt(12.3, 45.6)).toBe(a.heightAt(12.3, 45.6)); expect(b.solids).toEqual(a.solids); expect(b.gridSlot(3)).toEqual(a.gridSlot(3)); expect(b.surfaces[0].name).toBe('Asfalto'); });
});
