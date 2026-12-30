import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { crushPair, SHELL } from '../../shared/contact';
import { quantizeInput } from '../../shared/protocol';
import { createWorld, RaceSim } from '../../shared/race';
import { Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
import { getVehicleSpec, neutralInput, STATE_FLOATS, Vehicle, type CarInput } from '../../shared/vehicle';
import type { Pose } from '../../src/multiplayer/interpolation';
import { Predictor } from '../../src/multiplayer/reconciliation';

let snow: Track, paris: Track; beforeAll(async () => { await RAPIER.init(); snow = new Track(TRACKS[0]); paris = new Track(TRACKS[2]); });
/** Partida de cada carro: avanço (m), lateral (m), rumo relativo à pista e velocidade (m/s). */
type Start = [number, number, number, number];
const yawOf = (v: Vehicle) => Math.atan2(2 * (v.q.x * v.q.z + v.q.y * v.q.w), 1 - 2 * (v.q.x ** 2 + v.q.y ** 2)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const put = (w: RAPIER.World, t: Track, [d, lat, dy, v]: Start, base = t.startIndex - 60) => { const c = new Vehicle(RAPIER, w, getVehicleSpec('uno-mille'), t), p = t.pointAt(base + d, lat), y = p.yaw + dy; c.place(p.x, p.y + 0.03, p.z, y); c.body.setLinvel({ x: Math.sin(y) * v, y: 0, z: Math.cos(y) * v }, true); c.wheels.forEach((q) => (q.omega = v / 0.295)); c.sync(); return c; };
/** Quanto o centro de um carro entrou no contorno do outro: 0 = só encostou. */
const depth = (a: Vehicle, b: Vehicle) => { let m = 0; for (const [p, q] of [[a, b], [b, a]] as const) { const y = yawOf(q), s = Math.sin(y), c = Math.cos(y), ya = yawOf(p), sa = Math.sin(ya), ca = Math.cos(ya); for (const lx of [-0.7, 0, 0.7]) for (const lz of [-1.7, -0.9, 0, 0.9, 1.75]) { const X = p.p.x + ca * lx + sa * lz - q.p.x, Z = p.p.z - sa * lx + ca * lz - q.p.z, x = X * c - Z * s, z = X * s + Z * c - SHELL.cz; m = Math.max(m, Math.min(SHELL.hx - Math.abs(x), SHELL.hz - Math.abs(z))); } } return m; };
const pair = (a: Start, b: Start, secs: number, ia: Partial<CarInput> = {}, ib: Partial<CarInput> = {}) => {
  const w = createWorld(RAPIER, snow), l = [put(w, snow, a), put(w, snow, b)], m0 = l.map((c) => ({ ...c.v })), y0 = l.map(yawOf); let force = 0, lift = 0, deep = 0, touch = 0, momentum = 0; const M = l[0].body.mass(), p0 = [m0[0].x + m0[1].x, m0[0].z + m0[1].z];
  for (let k = 0; k < secs * 60; k++) { l[0].step({ ...neutralInput(), ...ia }); l[1].step({ ...neutralInput(), ...ib }); const f = crushPair(l[0], l[1]); if (f > 0) { touch++; force = Math.max(force, f); } w.step(); l.forEach((c) => { c.sync(); lift = Math.max(lift, c.p.y - snow.heightAt(c.p.x, c.p.z)); }); deep = Math.max(deep, depth(l[0], l[1])); if (touch && !momentum) momentum = 1e-9; if (touch === 6) momentum = Math.hypot(l[0].v.x + l[1].v.x - p0[0], l[0].v.z + l[1].v.z - p0[1]); }
  const r = { a: l[0], b: l[1], force, lift, deep, touch, momentum, M, turnA: wrap(yawOf(l[0]) - y0[0]), turnB: wrap(yawOf(l[1]) - y0[1]), ok: l.every((c) => Number.isFinite(c.p.x + c.v.x) && c.upY() > 0.7) }; w.free(); return r;
};

describe('colisões entre carros', () => {
  it('a reação cresce com a velocidade relativa', () => { const f = [4, 10, 20].map((dv) => pair([0, 0, 0, 10 + dv], [6, 0, 0, 10], 1).force); expect(f[1]).toBeGreaterThan(f[0] * 1.3); expect(f[2]).toBeGreaterThan(f[1] * 1.3); });
  it('no choque os dois carros trocam movimento sem criar energia', () => { const r = pair([0, 0, 0, 26], [6, 0, 0, 12], 0.6); expect(r.momentum).toBeLessThan(2.5); expect(r.a.speed).toBeLessThan(21); expect(r.b.speed).toBeGreaterThan(16); });
  it('encostada lateral leve não derruba a velocidade nem joga ninguém para fora', () => { const r = pair([0, 1.0, -0.05, 20], [0, -0.9, 0, 20], 1); expect(r.touch).toBeGreaterThan(3); expect(Math.min(r.a.speed, r.b.speed)).toBeGreaterThan(18); expect(Math.abs(r.turnB)).toBeLessThan(0.35); expect(r.deep).toBeLessThan(0.3); });
  it('ultrapassagem com contato: os dois seguem viagem e quem passa continua mais rápido', () => { const r = pair([0, 1.45, -0.045, 26], [5, -0.1, 0, 20], 1.2, { throttle: 0.7 }, { throttle: 0.5 }); expect(r.touch).toBeGreaterThan(2); expect(r.ok).toBe(true); expect(r.a.speed).toBeGreaterThan(19); expect(r.a.speed).toBeGreaterThan(r.b.speed - 1); expect(r.deep).toBeLessThan(0.3); });
  it('batida em ângulo desvia e gira os dois carros', () => { const r = pair([0, 3.0, -0.35, 20], [4.5, 0, 0, 11], 1.1); expect(r.touch).toBeGreaterThan(1); expect(Math.abs(r.turnA) + Math.abs(r.turnB)).toBeGreaterThan(0.12); expect(r.ok).toBe(true); expect(r.lift).toBeLessThan(0.25); });
  it('batida fora de centro gira mais do que a batida em cheio', () => { const full = pair([0, 0, 0, 22], [6, 0, 0, 8], 1), off = pair([0, 0.95, 0, 22], [6, 0, 0, 8], 1); expect(Math.abs(off.turnB)).toBeGreaterThan(Math.abs(full.turnB) + 0.05); });
  it.each([['traseira', [0, 0, 0, 45], [10, 0, 0, 5]], ['frontal', [0, 0.2, 0, 40], [30, -0.2, Math.PI, 40]], ['lateral', [0, 0, 0, 42], [14, 0, Math.PI / 2, 0]]] as [string, Start, Start][])('alta velocidade, %s: não atravessa, não decola e não diverge', (_n, a, b) => { const r = pair(a, b, 1.5); expect(r.touch).toBeGreaterThan(0); expect(r.deep).toBeLessThan(0.62); expect(r.lift).toBeLessThan(0.9); expect(Number.isFinite(r.a.p.x + r.b.p.x)).toBe(true); expect(Math.max(r.a.speed, r.b.speed)).toBeLessThan(46); });
  it('o carro atravessado balança na suspensão ao levar a pancada', () => { const w = createWorld(RAPIER, snow), a = put(w, snow, [0, 0, 0, 14]), b = put(w, snow, [8, 0, Math.PI / 2, 0]); let lo = 9, hi = 0; for (let k = 0; k < 90; k++) { a.step(neutralInput()); b.step(neutralInput()); crushPair(a, b); w.step(); a.sync(); b.sync(); if (k > 5) for (const q of b.wheels) { lo = Math.min(lo, q.comp); hi = Math.max(hi, q.comp); } } expect(hi - lo).toBeGreaterThan(0.03); w.free(); });
});

describe('colisões com o cenário', () => {
  const hit = (t: Track, x: number, z: number, yaw: number, v: number, secs = 1.5) => { const w = createWorld(RAPIER, t), c = new Vehicle(RAPIER, w, getVehicleSpec('uno-mille'), t); c.place(x, t.heightAt(x, z) + 0.05, z, yaw); c.body.setLinvel({ x: Math.sin(yaw) * v, y: 0, z: Math.cos(yaw) * v }, true); c.wheels.forEach((q) => (q.omega = v / 0.295)); c.sync(); let jolt = 0, lift = 0; const path: [number, number][] = []; for (let k = 0; k < secs * 60; k++) { const { x: a, z: b } = c.v; c.step(neutralInput()); w.step(); c.sync(); jolt = Math.max(jolt, Math.hypot(c.v.x - a, c.v.z - b)); lift = Math.max(lift, c.p.y - t.heightAt(c.p.x, c.p.z)); path.push([c.p.x, c.p.z]); } const o = { c, jolt, lift, path, speed: c.speed, up: c.upY() }; w.free(); return o; };
  const barrier = () => snow.barriers.find((b) => { const i = snow.nearest(b.x, b.z); return b.kind === 1 && Math.abs(snow.curv[i]) < 0.004; })!;
  const against = (deg: number, v: number) => { const b = barrier(), i = snow.nearest(b.x, b.z), sd = Math.sign(snow.lateralAt(b.x, b.z, i)), a = (deg * Math.PI) / 180, yaw = Math.atan2(snow.tx[i], snow.tz[i]) + sd * a, d = Math.max(5.5, 1.9 / Math.sin(a)); const r = hit(snow, b.x - Math.sin(yaw) * d, b.z - Math.cos(yaw) * d, yaw, v); return { ...r, over: Math.max(...r.path.map(([x, z]) => sd * ((x - b.x) * snow.tz[i] - (z - b.z) * snow.tx[i]))) }; };
  it.each([3, 6, 9, 12, 20])('barreira de raspão a %i°: desliza ao longo dela sem enroscar nas emendas', (g) => { const r = against(g, 24); expect(r.over).toBeLessThan(0.2); expect(r.speed).toBeGreaterThan(16); expect(r.jolt).toBeLessThan(6); expect(r.lift).toBeLessThan(0.6); });
  it('barreira de frente: para o carro, que não atravessa nem capota', () => { const r = against(90, 18); expect(r.over).toBeLessThan(0.2); expect(r.speed).toBeLessThan(6); expect(r.up).toBeGreaterThan(0.7); });
  it('barreira em alta velocidade: continua do lado de dentro', () => { for (const g of [30, 60, 90]) expect(against(g, 42).over).toBeLessThan(0.4); });
  it('árvore segura o carro', () => { const g = (t: { x: number; z: number }) => Math.abs(snow.heightAt(t.x + 8, t.z) - snow.heightAt(t.x, t.z)) < 0.5 && snow.trees.every((o) => (o.x === t.x && o.z === t.z) || Math.hypot(o.x - t.x - 4, o.z - t.z) > 4.5), t = snow.trees.find((q) => q.solid && g(q))!; expect(t).toBeTruthy(); const r = hit(snow, t.x + 6, t.z, -Math.PI / 2, 16, 1.2); expect(r.jolt).toBeGreaterThan(2); expect(Math.min(...r.path.map(([x, z]) => Math.hypot(x - t.x, z - t.z)))).toBeGreaterThan(0.75); expect(r.speed).toBeLessThan(12); });
  it('prédio segura o carro', () => { const b = paris.buildings.find((q) => q.solid)!, s = Math.sin(b.yaw), c = Math.cos(b.yaw), D = 14; const r = hit(paris, b.x + s * D, b.z + c * D, b.yaw + Math.PI, 20, 1.2); expect(r.jolt).toBeGreaterThan(3); expect(Math.min(...r.path.map(([x, z]) => (x - b.x) * s + (z - b.z) * c))).toBeGreaterThan(6.5); });
});

describe('colisão com atraso de rede', () => {
  /** Servidor e um cliente que prevê o próprio carro; entradas e estados viajam com atraso fixo. */
  const run = (delay: number) => {
    const sim = new RaceSim(RAPIER, snow, 1), me = sim.addCar(0, 'A', 'uno-mille', 0), foe = sim.addCar(1, 'B', 'uno-mille', 1), base = snow.startIndex + 40; sim.setPhase('racing');
    const set = (v: Vehicle, d: number, lat: number, s: number) => { const p = snow.pointAt(base + d, lat); v.place(p.x, p.y + 0.03, p.z, p.yaw); v.body.setLinvel({ x: Math.sin(p.yaw) * s, y: 0, z: Math.cos(p.yaw) * s }, true); v.wheels.forEach((q) => (q.omega = s / 0.295)); v.sync(); }; set(me.vehicle, 0, 0.5, 21); set(foe.vehicle, 11, 0, 11); me.idx = foe.idx = base;
    const cl = new Predictor(RAPIER, snow, 'uno-mille'); cl.car.load(me.vehicle.save(new Float32Array(STATE_FLOATS)));
    const up: CarInput[] = [], down: { at: number; ack: number; self: Float32Array; foe: Pose }[] = [], poses = new Map<number, Pose>(); let hit = 0, deep = 0, jump = 0, seen: Pose | null = null; const drive = quantizeInput({ ...neutralInput(), throttle: 0.5 });
    const pose = (v: Vehicle): Pose => ({ x: v.p.x, y: v.p.y, z: v.p.z, qx: v.q.x, qy: v.q.y, qz: v.q.z, qw: v.q.w, vx: v.v.x, vy: v.v.y, vz: v.v.z }) as Pose;
    for (let k = 0; k < 240; k++) {
      // cliente: aplica o que chegou, projeta o vizinho para o presente e prevê o próximo tick
      while (down.length && down[0].at <= k) { const s = down.shift()!; cl.reconcile(s.ack, s.self); seen = { ...s.foe }; const lag = (2 * delay) / 60; seen.x += seen.vx * lag; seen.z += seen.vz * lag; }
      if (seen) { seen.x += seen.vx / 60; seen.z += seen.vz / 60; poses.set(1, { ...seen }); cl.setNeighbors(new Map(poses)); }
      const b = { x: cl.car.p.x + cl.ex, z: cl.car.p.z + cl.ez, vx: cl.car.v.x, vz: cl.car.v.z }; cl.predict(drive, false); cl.decay(1 / 60); jump = Math.max(jump, Math.hypot(cl.car.p.x + cl.ex - b.x - b.vx / 60, cl.car.p.z + cl.ez - b.z - b.vz / 60)); up.push(drive); const px = cl.proxies.get(1); if (px) deep = Math.max(deep, depth(cl.car, px as unknown as Vehicle));
      // servidor: executa a entrada de `delay` ticks atrás
      if (k >= delay) { me.input = up[k - delay]; sim.step(); if (crushTouch(me.vehicle, foe.vehicle)) hit++; if (k % 3 === 0) down.push({ at: k + delay, ack: k - delay + 1, self: me.vehicle.save(new Float32Array(STATE_FLOATS)), foe: pose(foe.vehicle) }); }
    }
    const out = { hit, deep, jump, hard: cl.stats.hard, maxErr: cl.stats.maxErr, foe: foe.vehicle.speed }; cl.dispose(); sim.dispose(); return out;
  };
  const crushTouch = (a: Vehicle, b: Vehicle) => Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) < 3.75;
  it.each([[0, 'sem atraso'], [3, '100 ms'], [6, '200 ms'], [9, '300 ms']])('%i ticks por sentido (%s): a batida acontece, sem teletransporte nem carro dentro do outro', (d) => { const r = run(d); expect(r.hit).toBeGreaterThan(2); expect(r.foe).toBeGreaterThan(9); expect(r.hard).toBe(0); expect(r.jump).toBeLessThan(0.45); expect(r.deep).toBeLessThan(0.5); });
});
