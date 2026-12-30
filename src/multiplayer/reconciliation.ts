import type RAPIER from '@dimforge/rapier3d-compat';
import { DT } from '../../shared/config';
import { createWorld } from '../../shared/race';
import type { Track } from '../../shared/track';
import { getVehicleSpec, STATE_FLOATS, Vehicle, type CarInput, type Rapier } from '../../shared/vehicle';
import type { Pose } from './interpolation';

interface Hist { seq: number; input: CarInput; frozen: boolean; state: Float32Array }

/** Predição local do próprio carro com a mesma física do servidor, corrigida por snapshot. */
export class Predictor {
  world: RAPIER.World; car: Vehicle; hist: Hist[] = []; seq = 0;
  /** Deslocamento visual que esconde a correção e decai. */
  ex = 0; ey = 0; ez = 0;
  stats = { snapshots: 0, corrections: 0, hard: 0, replayed: 0, maxErr: 0, sumErr: 0 };
  private proxies = new Map<number, RAPIER.RigidBody>(); private poses = new Map<number, Pose>(); private synced = false;

  constructor(private R: Rapier, track: Track, vehicleId: string) {
    this.world = createWorld(R, track); this.car = new Vehicle(R, this.world, getVehicleSpec(vehicleId), track);
  }
  /** Carros próximos participam da colisão prevista. */
  setNeighbors(l: Map<number, Pose>) {
    this.poses = l;
    for (const [id, b] of this.proxies) if (!l.has(id)) { this.world.removeRigidBody(b); this.proxies.delete(id); }
    for (const id of l.keys()) if (!this.proxies.has(id)) {
      const b = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setGravityScale(0).setCanSleep(false).setAdditionalMassProperties(900, { x: 0, y: 0.47, z: 0.1 }, { x: 1050, y: 1180, z: 330 }, { x: 0, y: 0, z: 0, w: 1 }));
      for (const d of Vehicle.hull(this.R)) this.world.createCollider(d.setDensity(0).setFriction(0.28).setRestitution(0.12).setCollisionGroups(((2 << 16) | 2) >>> 0), b);
      this.proxies.set(id, b);
    }
  }
  private placeProxies() {
    for (const [id, b] of this.proxies) { const p = this.poses.get(id)!; b.setTranslation(p, true); b.setRotation({ x: p.qx, y: p.qy, z: p.qz, w: p.qw }, true); b.setLinvel({ x: p.vx, y: p.vy, z: p.vz }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  }
  private advance(i: CarInput, frozen: boolean) { this.placeProxies(); this.car.step(i, frozen); this.world.step(); this.car.sync(); }

  predict(input: CarInput, frozen: boolean) {
    this.seq++; this.advance(input, frozen);
    this.hist.push({ seq: this.seq, input, frozen, state: this.car.save(new Float32Array(STATE_FLOATS)) });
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
    for (const e of this.hist) { this.advance(e.input, e.frozen); this.car.save(e.state); this.stats.replayed++; }
    const dx = x - this.car.p.x, dy = y - this.car.p.y, dz = z - this.car.p.z, d = Math.hypot(dx, dy, dz);
    if (d > 4) { this.ex = this.ey = this.ez = 0; this.stats.hard++; } else { this.ex += dx; this.ey += dy; this.ez += dz; }
  }
  decay(dt: number) { const k = Math.exp(-dt * 8); this.ex *= k; this.ey *= k; this.ez *= k; }
  resync() { this.hist.length = 0; this.synced = false; }
  dispose() { this.world.free(); }
}
void DT;
