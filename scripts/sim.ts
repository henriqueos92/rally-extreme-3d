import RAPIER from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { TRACKS } from '../shared/tracks'; import { Track, GRID } from '../shared/track'; import { RaceSim } from '../shared/race';
await RAPIER.init();
const def = TRACKS[Number(process.argv[2] ?? 0)], nb = Number(process.argv[3] ?? 10), lv = (process.argv[4] ?? 'medio') as any, out = process.argv[5];
let t0 = performance.now(); const tr = new Track(def); console.log(def.id, 'gen ms', (performance.now() - t0) | 0, 'len', tr.length | 0, 'trees', tr.trees.length, 'solid', tr.trees.filter(t => t.solid).length, 'rocks', tr.rocks.length, 'barriers', tr.barriers.length, 'props', tr.props.length);
let km = 0, ki = 0; tr.curv.forEach((k, i) => { if (Math.abs(k) > km) { km = Math.abs(k); ki = i; } }); console.log('raio min', (1 / km).toFixed(1), 'em', (ki / tr.n).toFixed(3));
const sim = new RaceSim(RAPIER, tr, 1); const ids = ['uno-mille', 'uno-4x4', 'uno-traseira'];
for (let i = 0; i < nb; i++) sim.addCar(i, 'b' + i, ids[i % 3], 0, lv);
sim.startCountdown(); const path: number[][] = []; let maxV = 0, resets = 0; t0 = performance.now(); const T = 60 * Number(process.env.SECS ?? 260);
let i = 0, vs = 0, vc = 0; for (; i < T && sim.phase !== 'finished'; i++) { sim.step(); for (const c of sim.cars.values()) { if (sim.phase === 'racing') { vs += c.vehicle.speed; vc++; } maxV = Math.max(maxV, c.vehicle.speed); if (i % 6 === 0) path.push([c.vehicle.p.x, c.vehicle.p.z, c.id]); }
  for (const e of sim.events) if (e.type === 'reset') { resets++; const c = sim.cars.get(e.id)!; if (process.env.V) console.log('reset', e.id, (sim.rel(c.idx) / tr.n).toFixed(3)); } sim.events.length = 0; }
console.log('ms/tick', ((performance.now() - t0) / i).toFixed(3), 'ticks', i, 'vmax km/h', (maxV * 3.6) | 0, 'vmed', (vs / vc * 3.6) | 0, 'resets', resets);
for (const c of sim.rankCars()) console.log(c.rank, c.name, c.vehicle.spec.drive, c.finishTick / 60, c.progress | 0);
if (out) { const S = 1025, px = Buffer.alloc((S * 3 + 1) * S); for (let j = 0; j < S; j++) for (let k = 0; k < S; k++) { const q = j * (GRID + 1) + k, o = j * (S * 3 + 1) + 1 + k * 3, m = tr.mask; const sh = Math.max(0, Math.min(255, 140 + (tr.heights[q] - tr.heights[Math.min(q + 1, 1050624)]) * 110)); px[o] = sh * (1 - m[q * 4 + 1] / 400); px[o + 1] = sh; px[o + 2] = sh; if (m[q * 4 + 2] > 80) { px[o] = px[o + 1] = px[o + 2] = 40; } if (m[q * 4 + 3] > 80) { px[o + 2] = 40; } if (m[q*4]>120) px[o+2]=Math.min(255,sh*.6); }
  const put = (x: number, z: number, c: number[]) => { const a = Math.round((x + 640) / 1.25), b = Math.round((z + 640) / 1.25), o = b * (S * 3 + 1) + 1 + a * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; };
  for (const b of tr.solids) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); for (let u = -b.hx; u <= b.hx; u += 1) for (let v = -b.hz; v <= b.hz; v += 1) put(b.x + u * c + v * s, b.z - u * s + v * c, [230, 150, 30]); }
  for (const t of tr.trees) put(t.x, t.z, [20, 90, 30]); for (const b of tr.barriers) put(b.x, b.z, [255, 0, 255]); for (const p of path) put(p[0], p[1], [255, 40, 0]);
  const ch = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(S, 0); ih.writeUInt32BE(S, 4); ih[8] = 8; ih[9] = 2; writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(px)), ch('IEND', Buffer.alloc(0))])); }
