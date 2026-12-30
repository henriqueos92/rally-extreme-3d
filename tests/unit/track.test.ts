import { beforeAll, describe, expect, it } from 'vitest';
import { newGroundSample, Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
describe.each(TRACKS)('pista $name', (def) => {
  let t: Track; beforeAll(() => { t = new Track(def); });
  it('é idêntica em duas gerações (cliente e servidor)', () => { const b = new Track(def); let d = 0; for (let i = 0; i < t.heights.length; i += 97) d += Math.abs(t.heights[i] - b.heights[i]); expect(d).toBe(0); expect(b.trees.length).toBe(t.trees.length); });
  it('fecha o circuito, sem degraus nem rampas impossíveis no eixo', () => { for (let i = 0; i < t.n; i++) { const j = (i + 1) % t.n, d = Math.hypot(t.px[j] - t.px[i], t.pz[j] - t.pz[i]); expect(d).toBeLessThan(t.step * 1.3); expect(Math.abs(t.heightAt(t.px[j], t.pz[j]) - t.heightAt(t.px[i], t.pz[i])) / d).toBeLessThan(0.55); } });
  it('tem 30 vagas de largada distintas, dentro da pista e antes da linha', () => { const p = Array.from({ length: 30 }, (_, i) => t.gridSlot(i)); for (let a = 0; a < 30; a++) { const i = t.nearest(p[a].x, p[a].z); expect(Math.abs(t.lateralAt(p[a].x, p[a].z, i))).toBeLessThan(t.hw[i]); expect((t.startIndex - i + t.n) % t.n).toBeLessThan(t.n / 4); for (let b = 0; b < a; b++) expect(Math.hypot(p[a].x - p[b].x, p[a].z - p[b].z)).toBeGreaterThan(3.2); } });
  it('não planta árvores nem pedras no leito da pista', () => { for (const o of [...t.trees, ...t.rocks]) { const i = t.nearest(o.x, o.z); expect(Math.abs(t.lateralAt(o.x, o.z, i)) > t.hw[i] || Math.hypot(o.x - t.px[i], o.z - t.pz[i]) > t.hw[i]).toBe(true); } });
  it('oferece as cinco superfícies ou ao menos neve, gelo e asfalto', () => { const g = newGroundSample(), s = new Set<number>(); for (let i = 0; i < t.n; i += 2) for (const l of [0, 0.9, 1.5]) { const p = t.pointAt(i, t.hw[i] * l); t.sample(p.x, p.z, g); g.w.forEach((w, k) => w > 0.5 && s.add(k)); } expect(s.size).toBeGreaterThanOrEqual(4); });
});
