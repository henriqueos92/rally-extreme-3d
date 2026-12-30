import type RAPIER from '@dimforge/rapier3d-compat';
import { DT } from '../../shared/config';
import { crushPair, type CrushBody } from '../../shared/contact';
import { createWorld } from '../../shared/race';
import type { Track } from '../../shared/track';
import { getVehicleSpec, PROXY_GROUPS, STATE_FLOATS, Vehicle, type CarInput, type Rapier } from '../../shared/vehicle';
import type { Pose } from './interpolation';

interface Near { id: number; to: Pose; state: number[] }
interface Hist { seq: number; input: CarInput; frozen: boolean; state: Float32Array; near: Near[] }

/**
 * Carro vizinho dentro da predição. Segue a pose recebida da rede, mas reage à batida na hora:
 * depois de um contato fica solto por instantes, até o servidor confirmar o resultado.
 */
class Proxy implements CrushBody {
  p = { x: 0, y: 0, z: 0 }; q = { x: 0, y: 0, z: 0, w: 1 }; v = { x: 0, y: 0, z: 0 }; w = { x: 0, y: 0, z: 0 }; ghost = 0;
  /** 1 logo após o contato, decai até 0. */
  free = 0; to: Pose | null = null; private on = true;
  constructor(public body: RAPIER.RigidBody) {}
  enable(on: boolean) { if (on !== this.on) { this.on = on; this.body.setEnabled(on); } }
  sync() { const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel(); Object.assign(this.p, { x: t.x, y: t.y, z: t.z }); Object.assign(this.q, { x: r.x, y: r.y, z: r.z, w: r.w }); Object.assign(this.v, { x: v.x, y: v.y, z: v.z }); Object.assign(this.w, { x: w.x, y: w.y, z: w.z }); }
  private put(p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }, v: { x: number; y: number; z: number }, w: { x: number; y: number; z: number }) { const b = this.body; b.setTranslation(p, true); b.setRotation(q, true); b.setLinvel(v, true); b.setAngvel(w, true); this.sync(); }
  save(): number[] { const { p, q, v, w } = this; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z, this.free]; }
  load(s: number[]) { this.put({ x: s[0], y: s[1], z: s[2] }, { x: s[3], y: s[4], z: s[5], w: s[6] }, { x: s[7], y: s[8], z: s[9] }, { x: s[10], y: s[11], z: s[12] }); this.free = s[13]; }
  follow(t: Pose) {
    const { p, q, v, w } = this, ex = t.x - p.x, ey = t.y - p.y, ez = t.z - p.z;
    if (!this.to || Math.hypot(ex, ey, ez) > 2.5) { this.to = t; this.free = 0; this.put(t, { x: t.qx, y: t.qy, z: t.qz, w: t.qw }, { x: t.vx, y: t.vy, z: t.vz }, { x: 0, y: 0, z: 0 }); return; }
    this.to = t; const k = 0.03 + 0.32 * (1 - this.free), pull = 9 * (1 - this.free);
    // rotação que falta até a pose da rede (vetor de rotação aproximado)
    const s = (t.qx * q.x + t.qy * q.y + t.qz * q.z + t.qw * q.w < 0 ? -2 : 2) * pull, rx = (t.qx * q.w - t.qw * q.x - t.qy * q.z + t.qz * q.y) * s, ry = (t.qy * q.w - t.qw * q.y - t.qz * q.x + t.qx * q.z) * s, rz = (t.qz * q.w - t.qw * q.z - t.qx * q.y + t.qy * q.x) * s;
    this.body.setLinvel({ x: v.x + (t.vx + ex * pull - v.x) * k, y: t.vy + ey * 9, z: v.z + (t.vz + ez * pull - v.z) * k }, true);
    this.body.setAngvel({ x: w.x + (rx - w.x) * 0.35, y: w.y + (ry - w.y) * k, z: w.z + (rz - w.z) * 0.35 }, true);
    this.sync(); this.free *= 0.955;
  }
}

/** Predição local do próprio carro com a mesma física do servidor, corrigida por snapshot. */
export class Predictor {
  world: RAPIER.World; car: Vehicle; hist: Hist[] = []; seq = 0;
  /** Deslocamento visual que esconde a correção e decai. */
  ex = 0; ey = 0; ez = 0;
  stats = { snapshots: 0, corrections: 0, hard: 0, replayed: 0, maxErr: 0, sumErr: 0 };
  readonly proxies = new Map<number, Proxy>(); private poses = new Map<number, Pose>(); private synced = false;

  constructor(private R: Rapier, track: Track, vehicleId: string) {
    this.world = createWorld(R, track); this.car = new Vehicle(R, this.world, getVehicleSpec(vehicleId), track);
  }
  /** Carros próximos participam da colisão prevista. */
  setNeighbors(l: Map<number, Pose>) {
    this.poses = l;
    for (const [id, b] of this.proxies) if (!l.has(id)) { this.world.removeRigidBody(b.body); this.proxies.delete(id); }
    for (const id of l.keys()) if (!this.proxies.has(id)) {
      const b = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setGravityScale(0).setCanSleep(false).setAdditionalMassProperties(900, { x: 0, y: 0.47, z: 0.1 }, { x: 1050, y: 1180, z: 330 }, { x: 0, y: 0, z: 0, w: 1 }));
      this.world.createCollider(Vehicle.coreShape(this.R).setCollisionGroups(PROXY_GROUPS), b); this.proxies.set(id, new Proxy(b));
    }
  }
  private advance(i: CarInput, frozen: boolean, near: Near[]) {
    for (const n of near) { const x = this.proxies.get(n.id); if (!x) continue; x.enable(true); x.follow(n.to); n.state = x.save(); }
    this.car.step(i, frozen);
    for (const n of near) { const x = this.proxies.get(n.id); if (x && crushPair(this.car, x) > 0) x.free = 1; }
    this.world.step(); this.car.sync(); for (const n of near) this.proxies.get(n.id)?.sync();
  }

  predict(input: CarInput, frozen: boolean) {
    this.seq++; const near: Near[] = [...this.poses].map(([id, to]) => ({ id, to, state: [] })); this.advance(input, frozen, near);
    this.hist.push({ seq: this.seq, input, frozen, state: this.car.save(new Float32Array(STATE_FLOATS)), near });
    if (this.hist.length > 75) this.hist.shift();
  }

  /** Compara o estado oficial com o previsto no mesmo `seq`; se divergir, volta e repete. */
  reconcile(ack: number, s: Float32Array) {
    this.stats.snapshots++;
    let k = this.hist.findIndex((h) => h.seq === ack);
    const h = k >= 0 ? this.hist[k] : null;
    if (h) this.hist.splice(0, k + 1); else if (this.hist.length && ack > 0) this.hist = this.hist.filter((x) => x.seq > ack);
    let ok = false;
    if (h) {
      const p = h.state, ep = Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]), ev = Math.hypot(p[7] - s[7], p[8] - s[8], p[9] - s[9]);
      const dq = 1 - Math.abs(p[3] * s[3] + p[4] * s[4] + p[5] * s[5] + p[6] * s[6]);
      this.stats.sumErr += ep; this.stats.maxErr = Math.max(this.stats.maxErr, ep); ok = ep < 0.03 && ev < 0.12 && dq < 2e-5;
    }
    if (ok && this.synced) return;
    this.synced = true; this.stats.corrections++;
    const { x, y, z } = this.car.p;
    this.car.load(s);
    // os vizinhos também voltam ao instante do snapshot; quem não estava por perto fica de fora
    const first = this.hist[0]?.near; if (first) for (const [id, x] of this.proxies) { const n = first.find((q) => q.id === id); x.enable(!!n); if (n) x.load(n.state); }
    for (const e of this.hist) { this.advance(e.input, e.frozen, e.near); this.car.save(e.state); this.stats.replayed++; }
    const dx = x - this.car.p.x, dy = y - this.car.p.y, dz = z - this.car.p.z, d = Math.hypot(dx, dy, dz);
    if (d > 4) { this.ex = this.ey = this.ez = 0; this.stats.hard++; } else { this.ex += dx; this.ey += dy; this.ez += dz; }
  }
  decay(dt: number) { const k = Math.exp(-dt * 8); this.ex *= k; this.ey *= k; this.ez *= k; }
  resync() { this.hist.length = 0; this.synced = false; }
  dispose() { this.world.free(); }
}
void DT;
