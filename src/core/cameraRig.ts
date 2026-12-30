import * as THREE from 'three';
import type { CarView } from '../gameplay/session';
import type { Track } from '../../shared/track';
import { COCKPIT_EYE } from '../vehicles/fiatUno';

export const CAMERAS = ['proxima', 'distante', 'cockpit', 'lateral', 'cinematica', 'geral'] as const;
export type CameraMode = (typeof CAMERAS)[number];
export const CAMERA_NAMES: Record<CameraMode, string> = { proxima: 'Terceira pessoa próxima', distante: 'Terceira pessoa distante', cockpit: 'Cockpit', lateral: 'Lateral', cinematica: 'Cinematográfica', geral: 'Geral da pista' };

export class CameraRig {
  cam = new THREE.PerspectiveCamera(58, 1, 0.12, 9000); mode: CameraMode = 'proxima'; vel = new THREE.Vector3(); cutFlag = false; lookBack = false; fovUser = 58;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private yaw = 0; private y = 0; private init = false; private sh = 0; private pv = new THREE.Vector3(); private shot = -1; private shotT = 0; private q = new THREE.Quaternion(); private prev = new THREE.Vector3(); private orbit = 0;
  constructor(private track: Track) {}
  reset() { this.init = false; this.shot = -1; }
  next() { this.mode = CAMERAS[(CAMERAS.indexOf(this.mode) + 1) % CAMERAS.length]; this.reset(); return this.mode; }
  /** `others`: carros de que a câmera de trás precisa desviar por cima. */
  update(c: CarView, dt: number, idle = false, others?: Iterable<CarView>) {
    const cam = this.cam, fx = 2 * (c.qx * c.qz + c.qy * c.qw), fz = 1 - 2 * (c.qx ** 2 + c.qy ** 2), v = c.speed, h = Math.max(dt, 1e-4); this.cutFlag = false;
    // impacto: diferença brusca de velocidade
    const jolt = Math.hypot(c.vx - this.pv.x, c.vy - this.pv.y, c.vz - this.pv.z); this.pv.set(c.vx, c.vy, c.vz); if (jolt > 1.6 && this.init) this.sh = Math.min(1, this.sh + jolt * 0.09); this.sh *= Math.exp(-dt * 5);
    const rough = c.grounded ? Math.min(1, v / 40) : 0.1, n = (s: number) => Math.sin(performance.now() * 0.001 * s), sx = (n(47) + n(83)) * 0.004 * rough + (Math.random() - 0.5) * this.sh * 0.18, sy = (n(59) + n(97)) * 0.005 * rough + (Math.random() - 0.5) * this.sh * 0.18;
    let fov = this.fovUser; const travel = v > 3 && c.forward > 0 ? Math.atan2(c.vx, c.vz) : Math.atan2(fx, fz), face = Math.atan2(fx, fz); let d = travel - face; d = Math.atan2(Math.sin(d), Math.cos(d)); const want = face + d * 0.55;
    if (idle) { // grid e telas: órbita lenta
      this.orbit += dt * 0.16; const a = face - 0.62 + Math.sin(this.orbit) * 0.42, r = 5.4; this.pos.set(c.x + Math.sin(a) * r, 0, c.z + Math.cos(a) * r); this.pos.y = Math.max(this.track.heightAt(this.pos.x, this.pos.z) + 0.55, c.y + 1.15 + Math.cos(this.orbit * 0.7) * 0.5); this.look.set(c.x, c.y + 0.78, c.z); fov = 40; this.init = false; this.put(fov, 0, 0, h); return;
    }
    if (this.mode === 'cockpit') {
      this.q.set(c.qx, c.qy, c.qz, c.qw); this.pos.set(...COCKPIT_EYE).applyQuaternion(this.q).add(new THREE.Vector3(c.x, c.y + 0.02 + sy * 0.8, c.z)); cam.position.copy(this.pos); const turn = Math.max(-0.35, Math.min(0.35, d * 0.5 + c.steer * 0.25)) + (this.lookBack ? Math.PI : 0); cam.quaternion.copy(this.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.085 + sy * 0.3, Math.PI + turn, sx * 0.3, 'YXZ'))); cam.fov = 72; cam.updateProjectionMatrix(); this.finish(h); this.init = true; return;
    }
    if (this.mode === 'geral') { this.overview(c, dt, others); return; }
    if (this.mode === 'cinematica') { this.cinematic(c, dt, v); return; }
    if (this.mode === 'lateral') { const k = 1 - Math.exp(-dt * 9); this.yaw = this.init ? this.yaw + Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw)) * k : face; const a = this.yaw + Math.PI / 2, r = 4.7; this.pos.set(c.x + Math.sin(a) * r + fx * 0.6, 0, c.z + Math.cos(a) * r + fz * 0.6); const y = Math.max(this.track.heightAt(this.pos.x, this.pos.z) + 0.45, c.y + 1.0); this.y = this.init ? this.y + (y - this.y) * k : y; this.pos.y = this.y; this.look.set(c.x + fx * 0.7, c.y + 0.75, c.z + fz * 0.7); fov = 52; this.init = true; this.put(fov, sx, sy, h); return; }
    const far = this.mode === 'distante', R = (far ? 7.9 : 5.15) + Math.min(1.1, v * 0.022), H = far ? 2.7 : 1.72, k = 1 - Math.exp(-dt * (4.2 + v * 0.10)); this.yaw = this.init ? this.yaw + Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * k : want; const a = this.yaw + (this.lookBack ? Math.PI : 0);
    this.pos.set(c.x - Math.sin(a) * R, 0, c.z - Math.cos(a) * R); let y = Math.max(c.y + H, this.track.heightAt(this.pos.x, this.pos.z) + 0.75); if (others) for (const o of others) if (o !== c) { const near = Math.hypot(o.x - this.pos.x, o.z - this.pos.z); if (near < 4.6) y = Math.max(y, o.y + H + 1.35 * Math.min(1, (4.6 - near) / 1.6)); } const ky = 1 - Math.exp(-dt * 7.5); this.y = this.init ? this.y + (y - this.y) * ky : y; this.pos.y = this.y; this.look.set(c.x + Math.sin(a) * 3.2, c.y + (far ? 1.0 : 1.08), c.z + Math.cos(a) * 3.2); fov = this.fovUser + Math.min(15, v * 0.33); this.init = true; this.put(fov, sx, sy, h);
  }
  /** Câmeras à beira da pista, escolhidas à frente do carro. */
  private cinematic(c: CarView, dt: number, v: number) {
    const t = this.track, i = t.nearest(c.x, c.z); this.shotT += dt; const d = this.shot >= 0 ? Math.hypot(this.pos.x - c.x, this.pos.z - c.z) : 1e9;
    if (this.shot < 0 || this.shotT > 9 || (d > 62 && this.shotT > 1.5)) { const ah = i + 30 + Math.min(42, v * 1.3), k = t.curv[Math.round(ah) % t.n], sd = Math.abs(k) > 0.004 ? (k > 0 ? 1 : -1) : this.shot % 2 ? 1 : -1, off = t.hw[Math.round(ah) % t.n] + 1.9 + (this.shot % 3) * 1.1, p = t.pointAt(ah, sd * off); this.pos.set(p.x, p.y + [0.7, 2.6, 1.3][Math.abs(this.shot) % 3], p.z); this.shot = Math.abs(this.shot) + 1; this.shotT = 0; this.look.set(c.x, c.y + 0.8, c.z); this.cutFlag = true; }
    this.look.lerp(new THREE.Vector3(c.x + c.vx * 0.08, c.y + 0.75, c.z + c.vz * 0.08), 1 - Math.exp(-dt * 11)); const near = Math.hypot(this.pos.x - c.x, this.pos.z - c.z), fov = Math.max(15, Math.min(58, (2 * Math.atan(3.6 / Math.max(4, near)) * 180) / Math.PI)); this.put(this.cutFlag ? fov : this.cam.fov + (fov - this.cam.fov) * (1 - Math.exp(-dt * 5)), Math.sin(performance.now() * 0.0013) * 0.012, Math.sin(performance.now() * 0.0017) * 0.010, Math.max(dt, 1e-4)); this.init = true;
  }
  /** Vista do alto, de helicóptero: acompanha o carro e abre o quadro para caber quem está por perto. */
  private overview(c: CarView, dt: number, others?: Iterable<CarView>) {
    const t = this.track, i = t.nearest(c.x, c.z), ah = t.pointAt((i + 22) % t.n, 0), l = this.look; let x = c.x, z = c.z, n = 1, r = 14;
    if (others) for (const o of others) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (o !== c && !o.parked && d < 90) { x += o.x; z += o.z; n++; r = Math.max(r, d * 0.75); } }
    x = x / n * 0.4 + c.x * 0.45 + ah.x * 0.15; z = z / n * 0.4 + c.z * 0.45 + ah.z * 0.15; const k = this.init ? 1 - Math.exp(-dt * 1.6) : 1, want = Math.atan2(t.tx[i], t.tz[i]);
    this.yaw = this.init ? this.yaw + Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw)) * (1 - Math.exp(-dt * 0.7)) : want; if (!this.init) { l.set(x, c.y, z); this.zoom = r; this.cutFlag = true; } l.x += (x - l.x) * k; l.y += (c.y - l.y) * k; l.z += (z - l.z) * k; this.zoom += (Math.min(60, r) - this.zoom) * k;
    const H = 30 + this.zoom * 0.95, B = 20 + this.zoom * 0.45; this.pos.set(l.x - Math.sin(this.yaw) * B, 0, l.z - Math.cos(this.yaw) * B); this.pos.y = Math.max(l.y + H, t.heightAt(this.pos.x, this.pos.z) + 16); this.init = true; this.put(44, 0, 0, Math.max(dt, 1e-4));
  }
  private zoom = 14;
  private put(fov: number, sx: number, sy: number, h: number) { const c = this.cam; c.position.copy(this.pos); c.position.x += sx; c.position.y += sy; c.lookAt(this.look); if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; } c.updateProjectionMatrix(); this.finish(h); }
  private finish(h: number) { const c = this.cam; if (this.cutFlag) this.vel.set(0, 0, 0); else this.vel.copy(c.position).sub(this.prev).divideScalar(h); if (this.vel.length() > 120) this.vel.set(0, 0, 0); this.prev.copy(c.position); c.updateMatrixWorld(); }
}
