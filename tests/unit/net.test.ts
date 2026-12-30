import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeCar, decodeInputs, decodeSnapshot, encodeCar, encodeInputs, encodeSnapshot, isRoomCode, quantizeInput, sanitizeName, CAR_BYTES } from '../../shared/protocol';
import { createWorld } from '../../shared/race';
import { Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
import { getVehicleSpec, neutralInput, Vehicle } from '../../shared/vehicle';
import { InputBuffer } from '../../server/src/inputBuffer';
import { RateLimiter, validColor, validLaps, validTrack, validVehicle, validWeather } from '../../server/src/validation';
import { FrameGovernor, PROFILES } from '../../src/graphics/qualityManager';
beforeAll(() => RAPIER.init());
describe('protocolo', () => {
  it('entradas sobrevivem ao fio exatamente como previstas', () => { const l = [{ throttle: 0.7, brake: 0, steer: -0.33, handbrake: true, reset: false }, { throttle: 0, brake: 1, steer: 1, handbrake: false, reset: true }]; expect(decodeInputs(encodeInputs(99, l))).toEqual({ seq: 99, list: l.map(quantizeInput) }); });
  it('rejeita pacotes malformados', () => { for (const b of [new Uint8Array(0), new Uint8Array([1, 0, 0, 0, 0]), new Uint8Array([200, ...Array(804).fill(0)]), new Uint8Array([0, 0, 0, 0, 0]), 'x' as any, null as any]) expect(decodeInputs(b)).toBeNull(); });
  it('carro em 28 bytes com erro de milímetros', () => { const t = new Track(TRACKS[1]), v = new Vehicle(RAPIER, createWorld(RAPIER, t), getVehicleSpec('uno-mille'), t), g = t.gridSlot(4); v.place(g.x, g.y, g.z, g.yaw); const b = new Uint8Array(CAR_BYTES); encodeCar(7, v, new DataView(b.buffer), 0); const r = decodeCar(new DataView(b.buffer), 0); expect(r.id).toBe(7); expect(Math.hypot(r.x - v.p.x, r.y - v.p.y, r.z - v.p.z)).toBeLessThan(0.001); expect(Math.abs(r.qx * v.q.x + r.qy * v.q.y + r.qz * v.q.z + r.qw * v.q.w)).toBeGreaterThan(0.999999); const s = decodeSnapshot(encodeSnapshot(5, 3, -2, new Float32Array(25).fill(1.5), [b, b])); expect([s.tick, s.ack, s.buffered, s.cars.length, s.self![24]]).toEqual([5, 3, -2, 2, 1.5]); });
  it('higieniza apelidos e valida códigos', () => { expect(sanitizeName('<b>Zé</b>')).toBe('bZéb'); expect(sanitizeName('   ')).toBe('Piloto'); expect(sanitizeName({} as any)).toBe('Piloto'); expect(sanitizeName('a'.repeat(50))).toHaveLength(16); expect(isRoomCode('K7PXM')).toBe(true); expect(isRoomCode('k7pxm')).toBe(false); expect(isRoomCode('K7PXO')).toBe(false); });
});
describe('proteções do servidor', () => {
  it('consome no máximo uma entrada por tick e ignora repetidas', () => { const b = new InputBuffer(), i = { ...neutralInput(), throttle: 1 }; b.push(1, [i, i, i]); b.push(2, [i, i]); expect(b.length).toBe(3); b.next(); expect(b.ack).toBe(1); b.push(4, Array(12).fill(i)); b.push(16, Array(12).fill(i)); expect(b.length).toBeLessThanOrEqual(14); expect(b.dropped).toBeGreaterThan(0); });
  it('solta os pedais após meio segundo sem dados', () => { const b = new InputBuffer(); b.push(1, [{ ...neutralInput(), throttle: 1 }]); b.next(); for (let k = 0; k < 20; k++) expect(b.next().throttle).toBe(1); for (let k = 0; k < 15; k++) b.next(); expect(b.next().throttle).toBe(0); });
  it('limita a taxa de mensagens', () => { const r = new RateLimiter(10, 5, 0); let n = 0; for (let i = 0; i < 50; i++) if (r.take(0)) n++; expect(n).toBe(5); expect(r.take(1000)).toBe(true); });
  it('só aceita valores conhecidos', () => { expect(validTrack('../x')).toBe(false); expect(validTrack(TRACKS[0].id)).toBe(true); expect(validVehicle('tanque')).toBe(false); expect(validColor(8)).toBe(false); expect(validColor(1.5)).toBe(false); expect(validLaps(0)).toBe(false); expect(validLaps(11)).toBe(false); expect(validWeather('chuva')).toBe(false); });
});
describe('qualidade adaptativa', () => {
  const run = (g: FrameGovernor, fps: () => number, s: number) => { for (let t = 0; t < s; ) { const d = 1 / fps(); g.tick(d); t += d; } };
  it('reduz a escala sob carga, recupera depois e para no alvo', () => { const g = new FrameGovernor(true); run(g, () => 34 + (1 - g.scale) * 90 + g.step * 4, 40); expect(g.scale).toBeLessThan(0.9); expect(g.fps).toBeGreaterThan(50); const s = g.scale; run(g, () => 62, 240); expect(g.scale).toBeGreaterThan(s); });
  it('reconhece um teto do monitor e devolve a qualidade', () => { const g = new FrameGovernor(true); run(g, () => 30, 40); expect(g.capped).toBeGreaterThan(25); expect(g.scale).toBe(1); expect(g.step).toBe(0); });
  it('máquina quente (quadros irregulares) não é confundida com teto do monitor', () => { const g = new FrameGovernor(true); let k = 0; run(g, () => (k++ % 9 ? 34 : 11), 40); expect(g.capped).toBe(0); expect(g.scale).toBeLessThan(0.9); });
  it('perfis ficam mais leves do alto para o baixo e o corte máximo desliga os efeitos caros', () => { const { baixo: b, medio: m, alto: a } = PROFILES; expect(b.shadow < m.shadow && m.shadow < a.shadow).toBe(true); expect(b.particles < m.particles && m.particles < a.particles).toBe(true); const g = new FrameGovernor(true); g.step = 5; const q = g.apply(a); expect([q.vol, q.ao, q.motion, q.reflection]).toEqual([0, 0, 0, 0]); });
});
