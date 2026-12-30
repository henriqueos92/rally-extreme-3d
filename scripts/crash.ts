// Ensaios de contato entre dois carros: npx tsx scripts/crash.ts
import RAPIER from '@dimforge/rapier3d-compat';
import { crushPair } from '../shared/contact'; import { createWorld } from '../shared/race'; import { Track } from '../shared/track'; import { TRACKS } from '../shared/tracks'; import { getVehicleSpec, neutralInput, Vehicle } from '../shared/vehicle';
await RAPIER.init();
const t = new Track(TRACKS[0]);
const deg = (v: any) => { const f = Math.atan2(2 * (v.q.x * v.q.z + v.q.y * v.q.w), 1 - 2 * (v.q.x ** 2 + v.q.y ** 2)); return f * 57.3; };
function run(name: string, set: (a: any, b: any, p: (d: number, l: number, dy: number, v: number, vl?: number) => any) => void, inA: any, inB: any, secs = 2) {
  const w = createWorld(RAPIER, t), a = new Vehicle(RAPIER, w, getVehicleSpec('uno-mille'), t), b = new Vehicle(RAPIER, w, getVehicleSpec('uno-mille'), t);
  const s = t.startIndex - 60; const put = (v: any) => (d: number, l: number, dy: number, sp: number, vl = 0) => { const p = t.pointAt(s + d, l); v.place(p.x, p.y + 0.03, p.z, p.yaw + dy); const y = p.yaw + dy, c = Math.sin(y), z = Math.cos(y); v.body.setLinvel({ x: c * sp + z * vl, y: 0, z: z * sp - c * vl }, true); v.wheels.forEach((q: any) => (q.omega = sp / 0.295)); v.sync(); };
  set(put(a), put(b), null as any); const y0 = [deg(a), deg(b)]; let pk = 0, hits = 0, touch = 0, maxUp = 0, lift = 0, line: string[] = []; const yaw0 = deg(a);
  for (let i = 0; i < secs * 60; i++) { const va = { ...a.v }, vb = { ...b.v }; a.step({ ...neutralInput(), ...inA }); b.step({ ...neutralInput(), ...inB }); const F = crushPair(a, b); w.step(); a.sync(); b.sync(); const da = Math.hypot(a.v.x - va.x, a.v.z - va.z); maxUp = Math.max(maxUp, a.v.y, b.v.y); lift = Math.max(lift, a.p.y - t.heightAt(a.p.x, a.p.z), b.p.y - t.heightAt(b.p.x, b.p.z)); if (F) touch++; pk = Math.max(pk, F); if (da > 0.8) hits++;
    if (i % 12 === 11) line.push(`${(a.speed * 3.6) | 0}/${(b.speed * 3.6) | 0} y${(deg(a) - y0[0]) | 0}/${(deg(b) - y0[1]) | 0} d${Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z).toFixed(1)}`); }
  console.log(name, 'toque', touch, 'pico kN', (pk / 1000) | 0, 'trancos', hits, 'salto', lift.toFixed(2), 'tomb', Math.min(a.upY(), b.upY()).toFixed(2), '\n   ', line.join(' | ')); w.free(); }
run('lado a lado apertando', (a, b) => { a(0, 0.9, 0, 22); b(0, -0.9, 0, 22); }, { throttle: 0.6, steer: -0.12 }, { throttle: 0.6 });
run('raspao com diferenca', (a, b) => { a(0, 0.9, 0, 27); b(2, -0.9, 0, 20); }, { throttle: 0.6, steer: -0.08 }, { throttle: 0.4 });
run('traseira 40 km/h dif', (a, b) => { a(0, 0, 0, 25); b(8, 0.0, 0, 14); }, { throttle: 0.3 }, { throttle: 0.3 });
run('toque no canto traseiro', (a, b) => { a(0, 0.7, 0, 25); b(5, -0.3, 0, 21); }, { throttle: 0.5, steer: -0.1 }, { throttle: 0.5 });
run('lateral T', (a, b) => { a(0, 0, 0, 18); b(12, 0, Math.PI / 2, 0); }, {}, {});
run('frontal meio', (a, b) => { a(0, 0.4, 0, 15); b(20, -0.4, Math.PI, 15); }, {}, {});
