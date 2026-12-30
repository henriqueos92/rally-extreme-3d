import { describe, expect, it } from 'vitest';
import { Lifecycle, NEXT, type Stage } from '../../shared/lifecycle';

const all = Object.keys(NEXT) as Stage[];
describe('estados da corrida', () => {
  it('percorre a prova completa na ordem e registra cada mudança', () => {
    const log: string[] = [], l = new Lifecycle((to, from) => log.push(`${from}>${to}`)); const path: Stage[] = ['COUNTDOWN', 'RACING', 'FINISHING', 'FINISHED', 'RESULTS', 'RETURNING', 'WAITING'];
    path.forEach((s, i) => { expect(l.go(s, i * 10)).toBe(true); expect(l.since).toBe(i * 10); }); expect(log).toHaveLength(7); expect(log[0]).toBe('WAITING>COUNTDOWN');
  });
  it('recusa qualquer salto fora das regras, sem mudar de estado', () => {
    for (const from of all) for (const to of all) { const l = new Lifecycle(); l.stage = from; expect(l.go(to, 5)).toBe(NEXT[from].includes(to)); expect(l.stage).toBe(NEXT[from].includes(to) ? to : from); }
  });
  it('só dá para cancelar com a prova em curso, e todo estado leva de volta à sala', () => {
    for (const s of all) { const l = new Lifecycle(); l.stage = s; expect(l.can('CANCELLED')).toBe(l.running); }
    for (const s of all) { const seen = new Set<Stage>([s]), q = [s]; while (q.length) for (const n of NEXT[q.pop()!]) if (!seen.has(n)) { seen.add(n); q.push(n); } expect(seen.has('WAITING')).toBe(true); }
  });
});
