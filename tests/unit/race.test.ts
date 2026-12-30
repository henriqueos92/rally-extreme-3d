import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS, POINTS } from '../../shared/config';
import { RaceSim, type RaceEvent } from '../../shared/race';
import { Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
let track: Track; beforeAll(async () => { await RAPIER.init(); track = new Track(TRACKS[1]); });
const drive = (s: RaceSim, secs: number, stop?: () => boolean) => { const ev: RaceEvent[] = []; for (let i = 0; i < secs * 60 && !stop?.(); i++) { s.step(); ev.push(...s.events.splice(0)); } return ev; };
describe('regras de corrida', () => {
  it('segura os carros na contagem e larga todos no mesmo tick', () => { const s = new RaceSim(RAPIER, track, 1); for (let i = 0; i < 6; i++) s.addCar(i, `c${i}`, 'uno-mille', 0, 'dificil'); drive(s, 1); const p = [...s.cars.values()].map((c) => c.vehicle.p.z); s.startCountdown(); drive(s, COUNTDOWN_SECONDS - 0.1); [...s.cars.values()].forEach((c, i) => expect(Math.abs(c.vehicle.p.z - p[i])).toBeLessThan(0.1)); expect(s.phase).toBe('countdown'); drive(s, 0.2); expect(s.phase).toBe('racing'); drive(s, 2); for (const c of s.cars.values()) expect(c.vehicle.speed).toBeGreaterThan(1.5); s.dispose(); });
  it('completa a prova com checkpoints em ordem, classificação, pontos e reinício', () => {
    const s = new RaceSim(RAPIER, track, 1); for (let i = 0; i < 5; i++) s.addCar(i, `c${i}`, 'uno-4x4', 0, 'medio'); s.startCountdown(); const ev = drive(s, 260, () => s.phase === 'finished'); expect(s.phase).toBe('finished');
    const cps = ev.filter((e): e is Extract<RaceEvent, { type: 'checkpoint' }> => e.type === 'checkpoint' && e.id === 0).map((e) => e.cp); expect(cps).toEqual(Array.from({ length: 12 }, (_, i) => i));
    const l = [...s.cars.values()].sort((a, b) => a.rank - b.rank); expect(l.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]); for (let i = 1; i < 5; i++) expect(l[i].finishTick).toBeGreaterThanOrEqual(l[i - 1].finishTick); expect(l[0].points).toBe(POINTS[0]); expect(l[0].bestLap).toBeGreaterThan(30 * 60);
    s.resetToGrid(); expect(s.phase).toBe('grid'); for (const c of s.cars.values()) { expect(c.lap).toBe(0); expect(c.finishTick).toBe(-1); const g = track.gridSlot(c.slot); expect(Math.hypot(c.vehicle.p.x - g.x, c.vehicle.p.z - g.z)).toBeLessThan(0.1); } expect(l[0].points).toBe(POINTS[0]); s.dispose();
  });
  it('quem abandona não segura a prova e fica no fim da classificação', () => {
    const s = new RaceSim(RAPIER, track, 1), a = s.addCar(0, 'a', 'uno-mille', 0), b = s.addCar(1, 'b', 'uno-mille', 0); s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 1); s.abandon(1); drive(s, 1); expect(s.phase).toBe('racing');
    a.lap = 1; a.nextCp = 0; const p = track.pointAt(track.startIndex + 2, 0); a.vehicle.place(p.x, p.y + 0.1, p.z, p.yaw); a.idx = track.nearest(p.x, p.z); drive(s, 0.2); expect(a.finishTick).toBeGreaterThan(0); expect(s.phase).toBe('finished'); expect([a.rank, b.rank]).toEqual([1, 2]); expect(b.retired).toBe(true); expect(b.points).toBe(0); s.resetToGrid(); expect(s.cars.size).toBe(1); s.dispose();
  });
  it('quem cai vira fantasma, é recolhido e volta com volta, checkpoint e tempo', () => {
    const s = new RaceSim(RAPIER, track, 2), a = s.addCar(0, 'a', 'uno-mille', 0, 'medio'), b = s.addCar(1, 'b', 'uno-mille', 0, 'medio'); s.parkAfter = 4; s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 25); const lap = b.lap, cp = b.nextCp, at = b.progress; expect(cp).toBeGreaterThan(1);
    s.drop(1); b.ai = null; drive(s, 3); expect(b.vehicle.ghost).toBeGreaterThan(0); expect(b.parked).toBe(false); drive(s, 1.5); expect(b.parked).toBe(true); expect(b.vehicle.body.isEnabled()).toBe(false); const x = b.vehicle.p.x; drive(s, 5); expect(b.vehicle.p.x).toBe(x); expect(s.phase).toBe('racing'); expect(a.progress).toBeGreaterThan(at);
    s.comeBack(1); expect(b.parked).toBe(false); expect(b.vehicle.body.isEnabled()).toBe(true); expect(b.lap).toBe(lap); expect(b.nextCp).toBeGreaterThanOrEqual(cp); expect(b.nextCp).toBeLessThanOrEqual(cp + 1); expect(b.vehicle.ghost).toBeGreaterThan(0); expect(Math.abs(track.lateralAt(b.vehicle.p.x, b.vehicle.p.z, b.idx))).toBeLessThan(track.hw[b.idx]); b.input.throttle = 1; drive(s, 4); expect(b.vehicle.speed).toBeGreaterThan(4); s.dispose();
  });
  it('depois do prazo do vencedor, quem não chegou fica sem tempo e sem pontos', () => {
    const s = new RaceSim(RAPIER, track, 1), a = s.addCar(0, 'a', 'uno-mille', 0), b = s.addCar(1, 'b', 'uno-mille', 0); s.grace = 5; s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 1); a.lap = 1; a.nextCp = 0; const p = track.pointAt(track.startIndex + 2, 0); a.vehicle.place(p.x, p.y + 0.1, p.z, p.yaw); a.idx = track.nearest(p.x, p.z);
    drive(s, 1); expect(a.finishTick).toBeGreaterThan(0); expect(s.phase).toBe('racing'); expect(s.graceLeft()).toBeGreaterThan(3); drive(s, 5); expect(s.phase).toBe('finished'); expect(b.finishTick).toBe(-1); expect([a.points, b.points]).toEqual([POINTS[0], 0]);
    // a prova nova não herda nada
    s.resetToGrid(); s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 1); expect([a.finishTick, a.bestLap, s.firstFinish, s.phase]).toEqual([-1, 0, -1, 'racing']); s.dispose();
  });
  it('o limite total encerra a prova mesmo sem nenhuma chegada', () => { const s = new RaceSim(RAPIER, track, 1); s.addCar(0, 'a', 'uno-mille', 0); s.limit = 6; s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 4); expect(s.phase).toBe('racing'); expect(s.graceLeft()).toBeGreaterThan(0); drive(s, 3); expect(s.phase).toBe('finished'); s.dispose(); });
  it('atalho pelo meio não valida checkpoints nem soma progresso', () => { const s = new RaceSim(RAPIER, track, 1), c = s.addCar(0, 'x', 'uno-mille', 0); s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 0.2); const p = track.pointAt(track.startIndex + track.n * 0.7, 0); c.vehicle.place(p.x, p.y + 0.1, p.z, p.yaw); drive(s, 1); expect(c.lap).toBe(0); expect(c.progress).toBeLessThanOrEqual(0); s.dispose(); });
  it('reposiciona na pista quem cai do mundo', () => { const s = new RaceSim(RAPIER, track, 1), c = s.addCar(0, 'x', 'uno-mille', 0); s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 0.2); c.vehicle.place(0, -80, 0, 0); drive(s, 0.5); const i = track.nearest(c.vehicle.p.x, c.vehicle.p.z); expect(Math.abs(track.lateralAt(c.vehicle.p.x, c.vehicle.p.z, i))).toBeLessThan(track.hw[i]); s.dispose(); });
  it('piloto da IA que cai do mundo em alta velocidade volta inteiro', () => {
    const s = new RaceSim(RAPIER, track, 1), c = s.addCar(0, 'x', 'uno-mille', 0, 'medio'); s.startCountdown(); drive(s, COUNTDOWN_SECONDS + 6); expect(c.vehicle.speed).toBeGreaterThan(5);
    c.vehicle.body.setTranslation({ x: c.vehicle.p.x, y: -80, z: c.vehicle.p.z }, true); drive(s, 6); expect(Number.isFinite(c.input.steer)).toBe(true); expect(c.vehicle.wheels.every((w) => Number.isFinite(w.omega))).toBe(true); expect(c.vehicle.speed).toBeGreaterThan(3); s.dispose();
  });
  it('30 carros cabem com folga no orçamento de 16,7 ms por tick', () => { const s = new RaceSim(RAPIER, track, 1); for (let i = 0; i < 30; i++) s.addCar(i, `c${i}`, 'uno-mille', 0, 'medio'); s.startCountdown(); drive(s, 6); const t = performance.now(); drive(s, 8); expect((performance.now() - t) / 480).toBeLessThan(8); s.dispose(); });
});
