import type RAPIER from '@dimforge/rapier3d-compat';
import { DT } from './config';
import { CRUSH, SHELL } from './contact';
import { clamp, valueNoise } from './math';
import { POWDER } from './surfaces';
import { newGroundSample, type Track } from './track';

export type Rapier = typeof RAPIER;

export interface VehicleSpec {
  id: string; name: string; tagline: string; drive: 'FWD' | 'RWD' | 'AWD';
  mass: number; com: [number, number, number]; inertia: [number, number, number];
  wheelBase: number; trackW: number; radius: number;
  /** Curso total, rigidez (N/m) e amortecimento (compressão / retorno). */
  travel: number; spring: number; bump: number; rebound: number; antiRoll: number;
  torque: number; redline: number; final: number; gears: number[]; reverse: number;
  brake: number; brakeBias: number; frontSplit: number; grip: number;
}

const base: VehicleSpec = {
  id: 'uno-mille', name: 'Uno Mille da Firma', tagline: 'Tração dianteira, leve e honesto. A escada é item de série.', drive: 'FWD',
  mass: 890, com: [0, 0.47, 0.16], inertia: [1050, 1180, 330],
  wheelBase: 2.361, trackW: 1.37, radius: 0.295,
  travel: 0.24, spring: 30000, bump: 2100, rebound: 3100, antiRoll: 7000,
  torque: 172, redline: 6900, final: 4.35, gears: [3.4, 2.15, 1.52, 1.15, 0.92], reverse: 3.6,
  brake: 1500, brakeBias: 0.62, frontSplit: 1, grip: 1,
};
export const VEHICLES: VehicleSpec[] = [
  base,
  { ...base, id: 'uno-4x4', name: 'Uno Mille 4x4', tagline: 'Tração integral. Mais pesado, sai melhor das curvas.', drive: 'AWD', mass: 985, com: [0, 0.48, 0.08], frontSplit: 0.48, torque: 168, final: 4.45, spring: 32500 },
  { ...base, id: 'uno-traseira', name: 'Uno Tração Traseira', tagline: 'Motor longitudinal e diferencial blocado. Anda de lado.', drive: 'RWD', mass: 905, com: [0, 0.46, -0.08], frontSplit: 0, torque: 180, grip: 1.03 },
];
export const getVehicleSpec = (id: string) => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];

/** Comando de um tick. steer: +1 = esquerda. */
export interface CarInput { throttle: number; brake: number; steer: number; handbrake: boolean; reset: boolean }
export const neutralInput = (): CarInput => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, reset: false });

export interface WheelState {
  omega: number; comp: number; grounded: boolean; load: number;
  slip: number; slipLat: number; surface: number; spin: number;
  cx: number; cy: number; cz: number;
}

export const GROUP_STATIC = 0x0001, GROUP_CAR = 0x0002, GROUP_GHOST = 0x0004;
const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
export const STATIC_GROUPS = groups(GROUP_STATIC, 0xffff);
const CAR_GROUPS = groups(GROUP_CAR, GROUP_STATIC | GROUP_CAR);
const GHOST_GROUPS = groups(GROUP_GHOST, 0), HULL_GROUPS = groups(GROUP_GHOST, GROUP_STATIC);
/** O núcleo de um vizinho previsto só encosta em carros. */
export const PROXY_GROUPS = groups(GROUP_CAR, GROUP_CAR);
/** Metal contra metal: raspa, dissipa e quase não devolve velocidade. */
export const CORE_FRICTION = 0.22, CORE_RESTITUTION = 0.04;

export const STATE_FLOATS = 25;

const gs = newGroundSample();

export class Vehicle {
  body: RAPIER.RigidBody;
  wheels: WheelState[] = [];
  steer = 0; gear = 1; rpm = 900; shift = 0; ghost = 0; reversing = false;
  throttleOut = 0; braking = false;
  /** Estado em cache, atualizado por `sync()` após cada passo do mundo. */
  p = { x: 0, y: 0, z: 0 }; q = { x: 0, y: 0, z: 0, w: 1 }; v = { x: 0, y: 0, z: 0 }; w = { x: 0, y: 0, z: 0 };
  /** Velocidade longitudinal (m/s). */
  speed = 0;
  /** Núcleo que só encosta em outros carros; o casco cuida do chão e dos obstáculos. */
  readonly core: RAPIER.Collider;
  private ghosted = false;

  constructor(R: Rapier, private world: RAPIER.World, public spec: VehicleSpec, private track: Track) {
    const s = spec;
    this.body = world.createRigidBody(
      R.RigidBodyDesc.dynamic().setCanSleep(false).setLinearDamping(0).setAngularDamping(0.12)
        .setAdditionalMassProperties(s.mass, { x: s.com[0], y: s.com[1], z: s.com[2] }, { x: s.inertia[0], y: s.inertia[1], z: s.inertia[2] }, { x: 0, y: 0, z: 0, w: 1 }),
    );
    for (const d of Vehicle.hull(R)) {
      d.setDensity(0).setFriction(0.28).setRestitution(0.12).setCollisionGroups(HULL_GROUPS); world.createCollider(d, this.body);
    }
    this.core = world.createCollider(Vehicle.coreShape(R).setCollisionGroups(CAR_GROUPS), this.body);
    for (let i = 0; i < 4; i++) this.wheels.push({ omega: 0, comp: 0.07, grounded: false, load: 0, slip: 0, slipLat: 0, surface: 0, spin: 0, cx: 0, cy: 0, cz: 0 });
  }

  /** Volume de colisão: monobloco inferior chanfrado e cabine. */
  static hull(R: Rapier) {
    const lo: number[] = [], hi: number[] = [];
    for (const x of [-1, 1]) {
      for (const [w, y, z] of [[0.66, 0.24, 1.72], [0.74, 0.52, 1.88], [0.72, 0.80, 1.72], [0.74, 0.95, 0.9], [0.74, 0.95, -1.62], [0.74, 0.5, -1.76], [0.66, 0.24, -1.6]]) lo.push(x * w, y, z);
      for (const [w, y, z] of [[0.72, 0.93, 0.85], [0.60, 1.40, 0.15], [0.58, 1.44, -1.40], [0.72, 0.93, -1.66]]) hi.push(x * w, y, z);
    }
    return [R.ColliderDesc.convexHull(new Float32Array(lo))!, R.ColliderDesc.convexHull(new Float32Array(hi))!];
  }

  /** Prisma de paredes verticais, recuado da lataria pela zona que amassa (ver contact.ts). */
  static coreShape(R: Rapier) {
    const p: number[] = [], x = SHELL.hx - CRUSH, z = SHELL.hz - CRUSH, k = 0.2;
    for (const y of [0.2, 1.3]) for (const s of [-1, 1]) for (const e of [-1, 1]) p.push(s * (x - k), y, SHELL.cz + e * z, s * x, y, SHELL.cz + e * (z - k));
    return R.ColliderDesc.convexHull(new Float32Array(p))!.setDensity(0).setFriction(CORE_FRICTION).setRestitution(CORE_RESTITUTION);
  }

  remove() { this.world.removeRigidBody(this.body); }

  place(x: number, y: number, z: number, yaw: number) {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) { w.omega = 0; w.comp = 0.07; }
    this.steer = 0; this.gear = 1; this.shift = 0; this.rpm = 900; this.reversing = false;
    this.sync();
  }

  setGhost(on: boolean) {
    if (on === this.ghosted) return;
    this.ghosted = on;
    this.core.setCollisionGroups(on ? GHOST_GROUPS : CAR_GROUPS);
  }

  /** Lê o corpo rígido para o cache JS. */
  sync() {
    const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel();
    this.p.x = t.x; this.p.y = t.y; this.p.z = t.z;
    this.q.x = r.x; this.q.y = r.y; this.q.z = r.z; this.q.w = r.w;
    this.v.x = v.x; this.v.y = v.y; this.v.z = v.z;
    this.w.x = w.x; this.w.y = w.y; this.w.z = w.z;
  }

  gearRatio() { return this.gear < 0 ? -this.spec.reverse * this.spec.final : this.spec.gears[this.gear - 1] * this.spec.final; }

  /** Aplica suspensão, pneus e transmissão como impulsos. Chamar antes de `world.step()`. */
  step(inp: CarInput, frozen = false) {
    const s = this.spec, { p, q, v, w } = this, W = this.wheels;
    if (this.ghost > 0) this.ghost--;
    this.setGhost(this.ghost > 0);
    // base do chassi
    const { x: qx, y: qy, z: qz, w: qw } = q;
    const lx = 1 - 2 * (qy * qy + qz * qz), ly = 2 * (qx * qy + qz * qw), lz = 2 * (qx * qz - qy * qw); // esquerda (+x)
    const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
    const fx = 2 * (qx * qz + qy * qw), fy = 2 * (qy * qz - qx * qw), fz = 1 - 2 * (qx * qx + qy * qy);
    const cgx = p.x + ux * s.com[1] + fx * s.com[2], cgy = p.y + uy * s.com[1] + fy * s.com[2], cgz = p.z + uz * s.com[1] + fz * s.com[2];
    const vf = v.x * fx + v.y * fy + v.z * fz, vl = v.x * lx + v.y * ly + v.z * lz, av = Math.abs(vf);
    this.speed = vf;

    // pedais: freio parado engata a ré
    let thr = clamp(inp.throttle, 0, 1), brk = clamp(inp.brake, 0, 1);
    if (!this.reversing && brk > 0.1 && thr < 0.1 && vf < 0.7) this.reversing = true;
    else if (this.reversing && (thr > 0.1 || brk < 0.05) && vf > -0.7) this.reversing = false;
    if (this.reversing) { const t = thr; thr = brk; brk = t; }
    if (frozen) { brk = 1; }
    this.throttleOut = thr; this.braking = brk > 0.05 && !frozen;

    // direção com limite por velocidade e contraesterço assistido
    const slipA = av > 4 ? clamp(Math.atan2(vl, av), -0.7, 0.7) : 0;
    const maxS = 0.60 / (1 + av * 0.055);
    const target = clamp(clamp(inp.steer, -1, 1) * (maxS + 0.05) + (vf > 0 ? slipA * 0.62 : 0), -0.62, 0.62);
    this.steer += clamp(target - this.steer, -3.4 * DT, 3.4 * DT);

    // câmbio automático guiado pela velocidade do veículo
    const k = 60 / (2 * Math.PI), R = s.radius;
    if (this.shift > 0) this.shift = Math.max(0, this.shift - DT);
    if (this.reversing) this.gear = -1;
    else if (this.gear < 0) this.gear = 1;
    else if (this.shift === 0) {
      const g = this.gear, rv = (r: number) => (Math.max(0, vf) / R) * r * s.final * k;
      if (g < s.gears.length && rv(s.gears[g - 1]) > s.redline * (0.62 + 0.28 * thr)) { this.gear++; this.shift = 0.2; }
      else if (g > 1 && rv(s.gears[g - 2]) < s.redline * (0.42 + 0.26 * thr)) { this.gear--; this.shift = 0.13; }
    }
    const ratio = this.gearRatio(), fs = s.frontSplit, driven = s.drive === 'AWD' ? 4 : 2;
    const wf = (W[0].omega + W[1].omega) / 2, wr = (W[2].omega + W[3].omega) / 2;
    const wd = s.drive === 'FWD' ? wf : s.drive === 'RWD' ? wr : (wf + wr) / 2;
    const rpmW = wd * ratio * k, launch = 950 + thr * 2700;
    const rpm = Math.max(rpmW, launch), want = frozen ? 950 + thr * 4200 : clamp(rpm, 900, s.redline + 150);
    this.rpm += (want - this.rpm) * (this.shift > 0 ? 0.18 : 0.35);
    let eng = 0;
    if (!frozen && this.shift === 0) {
      const x = rpm / 4300 - 1, curve = clamp(1 - 0.42 * x * x, 0.3, 1);
      eng = rpmW > s.redline ? 0 : thr * s.torque * curve;
      if (thr < 0.05 && rpmW > 1100) eng = -(7 + rpmW * 0.0052);
    }
    const axleT = eng * ratio * 0.9;

    const SF = this.track.surfaces;
    let Fx = 0, Fy = 0, Fz = 0, Tx = 0, Ty = 0, Tz = 0;
    const hb = s.wheelBase / 2, ht = s.trackW / 2;
    const stat = (s.mass * 9.81) / 4 / s.spring, top = R + s.travel - stat;
    // passo 1: contato e compressão
    for (let i = 0; i < 4; i++) {
      const wh = W[i], ox = i % 2 === 0 ? ht : -ht, oz = i < 2 ? hb : -hb;
      const ax = p.x + lx * ox + ux * top + fx * oz, ay = p.y + ly * ox + uy * top + fy * oz, az = p.z + lz * ox + uz * top + fz * oz;
      const g = this.track.sample(ax - ux * top, az - uz * top, gs);
      let bmp = 0; for (let m = 0; m < 5; m++) bmp += g.w[m] * SF[m].bump;
      const gh = g.h + (valueNoise((ax - ux * top) * 0.9, (az - uz * top) * 0.9, 991) - 0.5) * 2 * bmp;
      const un = ux * g.nx + uy * g.ny + uz * g.nz;
      wh.grounded = false; wh.load = 0;
      if (un < 0.25) { wh.comp = 0; continue; }
      const t = ((ax - (ax - ux * top)) * g.nx + (ay - gh) * g.ny + (az - (az - uz * top)) * g.nz) / un;
      const c = s.travel + R - t;
      if (c <= 0) { wh.comp = 0; continue; }
      wh.grounded = true; wh.comp = Math.min(c, s.travel + 0.05);
      const cx = ax - ux * t, cy = ay - uy * t, cz = az - uz * t;
      wh.cx = cx; wh.cy = cy; wh.cz = cz;
      // atrito local
      let mu = 0, kp = 0, ap = 0, sl = 0, rl = 0, dr = 0, bw = 0;
      for (let m = 0; m < 5; m++) { const S = SF[m], f = g.w[m]; mu += f * S.mu; kp += f * S.kPeak; ap += f * S.aPeak; sl += f * S.slide; rl += f * S.roll; dr += f * S.drag; if (f > bw) { bw = f; wh.surface = this.track.fx[m]; } }
      mu *= s.grip;
      const rx = cx - cgx, ry = cy - cgy, rz = cz - cgz;
      const pvx = v.x + w.y * rz - w.z * ry, pvy = v.y + w.z * rx - w.x * rz, pvz = v.z + w.x * ry - w.y * rx;
      const cd = -(pvx * g.nx + pvy * g.ny + pvz * g.nz) / un;
      const other = W[i ^ 1], arb = s.antiRoll * (wh.comp - other.comp);
      let load = s.spring * c + clamp(cd, -4, 4) * (cd > 0 ? s.bump : s.rebound) + arb;
      if (c > s.travel - 0.05) load += (c - s.travel + 0.05) * 160000;
      load = clamp(load, 0, s.mass * 9.81 * 3.2);
      wh.load = load;
      // direções do pneu no plano do solo
      const st = i < 2 ? this.steer : 0, cs = Math.cos(st), sn = Math.sin(st);
      let dx = fx * cs + lx * sn, dy = fy * cs + ly * sn, dz = fz * cs + lz * sn;
      const dn = dx * g.nx + dy * g.ny + dz * g.nz; dx -= dn * g.nx; dy -= dn * g.ny; dz -= dn * g.nz;
      const dl = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz); dx *= dl; dy *= dl; dz *= dl;
      const sx = g.ny * dz - g.nz * dy, sy = g.nz * dx - g.nx * dz, sz = g.nx * dy - g.ny * dx;
      const vx = pvx * dx + pvy * dy + pvz * dz, vy = pvx * sx + pvy * sy + pvz * sz;
      const den = Math.max(Math.abs(vx), 3);
      const kappa = (wh.omega * R - vx) / den, tanA = vy / den;
      const a = kappa / kp, b = tanA / ap, m = Math.sqrt(a * a + b * b);
      const f = m < 1 ? 1.5 - 0.5 * m * m : (sl + (1 - sl) / (1 + (m - 1) * 0.8)) / m; // f/m
      const cap = mu * load, lng = cap * f * a, side = -cap * f * b;
      wh.slip = wh.omega * R - vx; wh.slipLat = vy;
      const rr = -clamp(vx, -1, 1) * rl * load - vx * dr * load;
      const flong = lng + rr;
      Fx += g.nx * load + dx * flong + sx * side; Fy += g.ny * load + dy * flong + sy * side; Fz += g.nz * load + dz * flong + sz * side;
      const fxi = g.nx * load + dx * flong + sx * side, fyi = g.ny * load + dy * flong + sy * side, fzi = g.nz * load + dz * flong + sz * side;
      Tx += ry * fzi - rz * fyi; Ty += rz * fxi - rx * fzi; Tz += rx * fyi - ry * fxi;
      // guarda para a integração da roda
      wh.spin = lng; (wh as any)._k = (cap * f * R * R) / (kp * den); (wh as any)._kap = kappa / kp;
    }
    // passo 2: rotação das rodas (integração implícita, estável em 60 Hz)
    for (let i = 0; i < 4; i++) {
      const wh = W[i] as any, front = i < 2;
      const share = front ? fs : 1 - fs, isDriven = share > 0;
      const I = 0.75 + (isDriven && this.shift === 0 ? (0.09 * ratio * ratio) / driven : 0);
      let T = (axleT * share) / 2;
      const o = W[i ^ 1];
      if (isDriven) T += clamp((o.omega - wh.omega) * (s.drive === 'RWD' ? 22 : 13), -420, 420);
      if (s.drive === 'AWD') T += clamp(((front ? wr : wf) - (front ? wf : wr)) * 14, -350, 350);
      let kk = 0, lng = 0;
      if (wh.grounded) {
        kk = wh._k; lng = wh.spin;
        if (wh._kap > 2.6 && T * Math.sign(ratio) > 0) T *= 0.55; // controle de tração brando
      }
      const dn = I + DT * kk;
      wh.omega += (DT * (T - lng * R)) / dn;
      let B = brk * s.brake * (front ? s.brakeBias : 1 - s.brakeBias);
      if (wh.grounded && wh._kap < -2.2 && av > 3) B *= 0.35; // ABS
      if (inp.handbrake && !front) B = Math.max(B, 1900);
      if (frozen) B = 3000;
      const db = (DT * B) / dn;
      wh.omega = Math.abs(wh.omega) <= db ? 0 : wh.omega - Math.sign(wh.omega) * db;
      if (!wh.grounded) wh.omega *= 0.999;
      wh.spin = 0;
    }
    // aerodinâmica e amortecimento de guinada
    const sp = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z), da = 0.44 * sp;
    Fx -= da * v.x; Fy -= da * v.y; Fz -= da * v.z;
    const yr = w.x * ux + w.y * uy + w.z * uz, yd = -yr * 260; Tx += ux * yd; Ty += uy * yd; Tz += uz * yd;
    this.body.applyImpulse({ x: Fx * DT, y: Fy * DT, z: Fz * DT }, true);
    this.body.applyTorqueImpulse({ x: Tx * DT, y: Ty * DT, z: Tz * DT }, true);
  }

  /** Estado completo para predição/reconciliação do próprio jogador. */
  save(o: Float32Array, k = 0) {
    const { p, q, v, w } = this;
    o[k++] = p.x; o[k++] = p.y; o[k++] = p.z; o[k++] = q.x; o[k++] = q.y; o[k++] = q.z; o[k++] = q.w;
    o[k++] = v.x; o[k++] = v.y; o[k++] = v.z; o[k++] = w.x; o[k++] = w.y; o[k++] = w.z;
    for (let i = 0; i < 4; i++) o[k++] = this.wheels[i].omega;
    for (let i = 0; i < 4; i++) o[k++] = this.wheels[i].comp;
    o[k++] = this.steer; o[k++] = this.rpm; o[k++] = this.shift;
    o[k++] = this.gear + (this.reversing ? 16 : 0) + this.ghost * 64;
    return o;
  }

  load(o: Float32Array, k = 0) {
    this.body.setTranslation({ x: o[k], y: o[k + 1], z: o[k + 2] }, true); k += 3;
    this.body.setRotation({ x: o[k], y: o[k + 1], z: o[k + 2], w: o[k + 3] }, true); k += 4;
    this.body.setLinvel({ x: o[k], y: o[k + 1], z: o[k + 2] }, true); k += 3;
    this.body.setAngvel({ x: o[k], y: o[k + 1], z: o[k + 2] }, true); k += 3;
    for (let i = 0; i < 4; i++) this.wheels[i].omega = o[k++];
    for (let i = 0; i < 4; i++) this.wheels[i].comp = o[k++];
    this.steer = o[k++]; this.rpm = o[k++]; this.shift = o[k++];
    const f = Math.round(o[k]) + 1; // marcha vai de -1 a 5
    this.ghost = Math.floor(f / 64); const r = f - this.ghost * 64;
    this.reversing = r >= 16; this.gear = (r % 16) - 1;
    this.sync();
  }

  isGrounded() { return this.wheels.some((w) => w.grounded); }
  upY() { return 1 - 2 * (this.q.x * this.q.x + this.q.z * this.q.z); }
}
void POWDER;
