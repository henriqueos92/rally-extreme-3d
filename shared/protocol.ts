import { clamp } from './math';
import type { CarInput, Vehicle } from './vehicle';

/** Mensagens binárias (tipo Colyseus numérico) — o lobby usa mensagens nomeadas/schema. */
export const MSG = { INPUT: 1, SNAPSHOT: 2, PING: 3, PONG: 4 } as const;

// ---- entradas: cliente -> servidor --------------------------------------------------------
export const INPUT_BYTES = 4, MAX_INPUTS_PER_PACKET = 12;
/** [u8 n][u32 seq do primeiro][n × (i8 steer, u8 throttle, u8 brake, u8 flags)] */
export function encodeInputs(firstSeq: number, list: CarInput[]) {
  const b = new Uint8Array(5 + list.length * INPUT_BYTES), d = new DataView(b.buffer);
  b[0] = list.length; d.setUint32(1, firstSeq, true);
  list.forEach((i, k) => {
    const o = 5 + k * INPUT_BYTES;
    d.setInt8(o, Math.round(clamp(i.steer, -1, 1) * 127)); b[o + 1] = Math.round(clamp(i.throttle, 0, 1) * 255);
    b[o + 2] = Math.round(clamp(i.brake, 0, 1) * 255); b[o + 3] = (i.handbrake ? 1 : 0) | (i.reset ? 2 : 0);
  });
  return b;
}
/** Valida tamanho e contagem; devolve null para pacotes malformados. */
export function decodeInputs(b: Uint8Array): { seq: number; list: CarInput[] } | null {
  if (!(b instanceof Uint8Array) || b.length < 5) return null;
  const n = b[0]; if (n < 1 || n > MAX_INPUTS_PER_PACKET || b.length !== 5 + n * INPUT_BYTES) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), list: CarInput[] = [];
  for (let k = 0; k < n; k++) {
    const o = 5 + k * INPUT_BYTES;
    list.push({ steer: clamp(d.getInt8(o) / 127, -1, 1), throttle: b[o + 1] / 255, brake: b[o + 2] / 255, handbrake: (b[o + 3] & 1) > 0, reset: (b[o + 3] & 2) > 0 });
  }
  return { seq: d.getUint32(1, true), list };
}
/** Mesma quantização do fio: o cliente prevê exatamente com o que o servidor recebe. */
export function quantizeInput(i: CarInput): CarInput {
  return { steer: Math.round(clamp(i.steer, -1, 1) * 127) / 127, throttle: Math.round(clamp(i.throttle, 0, 1) * 255) / 255, brake: Math.round(clamp(i.brake, 0, 1) * 255) / 255, handbrake: i.handbrake, reset: i.reset };
}

// ---- snapshots: servidor -> cliente ---------------------------------------------------------
export interface RemoteState {
  id: number; x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number;
  vx: number; vy: number; vz: number; steer: number; rpm: number; wheel: number; slip: number;
  braking: boolean; grounded: boolean; ghost: boolean; throttle: boolean; gear: number;
}
export const CAR_BYTES = 28;
const PMAX = 8388607, PSCALE = 8192; // ±1024 m com 24 bits: ~0,12 mm

function w24(d: DataView, o: number, v: number) { const i = clamp(Math.round(v * PSCALE), -PMAX, PMAX) & 0xffffff; d.setUint16(o, i & 0xffff, true); d.setUint8(o + 2, i >>> 16); }
function r24(d: DataView, o: number) { let i = d.getUint16(o, true) | (d.getUint8(o + 2) << 16); if (i & 0x800000) i -= 0x1000000; return i / PSCALE; }

export function encodeCar(id: number, v: Vehicle, d: DataView, o: number) {
  d.setUint8(o, id);
  w24(d, o + 1, v.p.x); w24(d, o + 4, v.p.y); w24(d, o + 7, v.p.z);
  // quatérnio: três menores componentes em 15 bits
  const q = [v.q.x, v.q.y, v.q.z, v.q.w]; let m = 0; for (let i = 1; i < 4; i++) if (Math.abs(q[i]) > Math.abs(q[m])) m = i;
  const sg = q[m] < 0 ? -1 : 1; let j = 0;
  for (let i = 0; i < 4; i++) if (i !== m) { const e = Math.round((q[i] * sg * Math.SQRT2 * 0.5 + 0.5) * 32767); d.setUint16(o + 10 + j * 2, clamp(e, 0, 32767) | (j === 0 ? (m & 1) << 15 : j === 1 ? (m >> 1) << 15 : 0), true); j++; }
  d.setInt16(o + 16, clamp(v.v.x * 256, -32767, 32767), true); d.setInt16(o + 18, clamp(v.v.y * 256, -32767, 32767), true); d.setInt16(o + 20, clamp(v.v.z * 256, -32767, 32767), true);
  d.setInt8(o + 22, Math.round(clamp(v.steer / 0.65, -1, 1) * 127)); d.setUint8(o + 23, clamp(v.rpm / 32, 0, 255));
  const om = (v.wheels[0].omega + v.wheels[1].omega + v.wheels[2].omega + v.wheels[3].omega) / 4;
  d.setInt8(o + 24, clamp(om / 2, -127, 127));
  let sl = 0; for (const w of v.wheels) if (w.grounded) sl = Math.max(sl, Math.hypot(w.slip, w.slipLat));
  d.setUint8(o + 25, clamp(sl * 12, 0, 255));
  d.setUint8(o + 26, (v.braking ? 1 : 0) | (v.isGrounded() ? 2 : 0) | (v.ghost > 0 ? 4 : 0) | (v.throttleOut > 0.3 ? 8 : 0));
  d.setInt8(o + 27, v.gear);
}
export function decodeCar(d: DataView, o: number): RemoteState {
  const a = d.getUint16(o + 10, true), b = d.getUint16(o + 12, true), c = d.getUint16(o + 14, true), m = (a >>> 15) | ((b >>> 15) << 1);
  const f = (u: number) => (((u & 32767) / 32767 - 0.5) * 2) / Math.SQRT2, t = [f(a), f(b), f(c)], q = [0, 0, 0, 0];
  let j = 0, s = 0; for (let i = 0; i < 4; i++) if (i !== m) { q[i] = t[j++]; s += q[i] * q[i]; } q[m] = Math.sqrt(Math.max(0, 1 - s));
  const fl = d.getUint8(o + 26);
  return {
    id: d.getUint8(o), x: r24(d, o + 1), y: r24(d, o + 4), z: r24(d, o + 7), qx: q[0], qy: q[1], qz: q[2], qw: q[3],
    vx: d.getInt16(o + 16, true) / 256, vy: d.getInt16(o + 18, true) / 256, vz: d.getInt16(o + 20, true) / 256,
    steer: (d.getInt8(o + 22) / 127) * 0.65, rpm: d.getUint8(o + 23) * 32, wheel: d.getInt8(o + 24) * 2, slip: d.getUint8(o + 25) / 12,
    braking: (fl & 1) > 0, grounded: (fl & 2) > 0, ghost: (fl & 4) > 0, throttle: (fl & 8) > 0, gear: d.getInt8(o + 27),
  };
}

export interface Snapshot { tick: number; ack: number; buffered: number; self: Float32Array | null; cars: RemoteState[] }
export const SNAP_HEADER = 11;
/** [u32 tick][u32 ack][i8 entradas em fila][u8 tem estado próprio][u8 nCarros][f32×N próprio][28 B × carros] */
export function encodeSnapshot(tick: number, ack: number, buffered: number, self: Float32Array | null, blocks: Uint8Array[]) {
  const sb = self ? self.length * 4 : 0, b = new Uint8Array(SNAP_HEADER + sb + blocks.length * CAR_BYTES), d = new DataView(b.buffer);
  d.setUint32(0, tick, true); d.setUint32(4, ack, true); d.setInt8(8, clamp(buffered, -127, 127)); b[9] = self ? self.length : 0; b[10] = blocks.length;
  if (self) for (let i = 0; i < self.length; i++) d.setFloat32(SNAP_HEADER + i * 4, self[i], true);
  let o = SNAP_HEADER + sb; for (const k of blocks) { b.set(k, o); o += CAR_BYTES; }
  return b;
}
export function decodeSnapshot(b: Uint8Array): Snapshot {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), ns = b[9], self = ns ? new Float32Array(ns) : null;
  for (let i = 0; i < ns; i++) self![i] = d.getFloat32(SNAP_HEADER + i * 4, true);
  const cars: RemoteState[] = []; let o = SNAP_HEADER + ns * 4;
  for (let i = 0; i < b[10]; i++, o += CAR_BYTES) cars.push(decodeCar(d, o));
  return { tick: d.getUint32(0, true), ack: d.getUint32(4, true), buffered: d.getInt8(8), self, cars };
}

// ---- lobby ------------------------------------------------------------------------------------
export const sanitizeName = (s: unknown) => (typeof s === 'string' ? s : '').normalize('NFC').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Piloto';
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const isRoomCode = (s: string) => /^[A-HJKMNP-Z2-9]{5}$/.test(s);
