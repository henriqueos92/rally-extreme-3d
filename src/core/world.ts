import * as THREE from 'three';
import type { Track } from '../../shared/track';
import { Props } from '../environments/props';
import { City } from '../environments/city';
import { ART, themeLook } from '../environments/theme';
import { Terrain } from '../environments/terrain';
import { Vegetation } from '../environments/vegetation';
import type { CarView } from '../gameplay/session';
import { Contacts } from '../gameplay/contacts';
import { installFog, Lighting } from '../graphics/lighting';
import { Particles, Snowfall } from '../graphics/particles';
import { PostProcessing } from '../graphics/postProcessing';
import type { Quality } from '../graphics/qualityManager';
import { makeNoise, type NoiseSet } from '../graphics/textures';
import { TireTracks } from '../graphics/tireTracks';
import { CarFleet } from '../vehicles/carFleet';
import { HEADLIGHTS } from '../vehicles/fiatUno';

let noise: NoiseSet | null = null;

/** Cena completa de uma pista: monta, atualiza e desenha. */
export class World {
  scene = new THREE.Scene(); light!: Lighting; terrain!: Terrain; veg!: Vegetation; props!: Props; city!: City; fleet!: CarFleet; parts!: Particles; snow!: Snowfall; tires!: TireTracks; post!: PostProcessing; spot = new THREE.SpotLight(0xfff0d2, 0, 85, 0.60, 0.65, 1.3);
  private refl: THREE.WebGLRenderTarget | null = null; private vcam = new THREE.PerspectiveCamera(); private hv: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()]; private hd = new THREE.Vector3(); private lastV = new Map<number, THREE.Vector3>(); impact: ((c: CarView, power: number) => void) | null = null; crash: ((x: number, z: number, power: number) => void) | null = null; /** Raspão mais forte perto da câmera neste quadro. */ scrape = { slide: 0, dist: 99 }; readonly contacts = new Contacts(); reflecting = false;
  private constructor(private r: THREE.WebGLRenderer, public track: Track, public q: Quality) {}
  static async create(r: THREE.WebGLRenderer, track: Track, weather: string, q: Quality, progress: (p: number, t: string) => void) {
    installFog(); const w = new World(r, track, q), art = ART[track.theme], look = themeLook(track.theme, weather), step = async (p: number, t: string) => { progress(p, t); await new Promise((f) => setTimeout(f, 16)); };
    await step(0.05, art.steps[0]); noise ??= makeNoise();
    await step(0.18, art.steps[1]); w.light = new Lighting(r, w.scene, look); w.tires = new TireTracks(q.tire);
    await step(0.28, art.steps[2]); w.terrain = new Terrain(track, noise, w.light.look, w.light.sunDir, w.tires, q.terrain); w.scene.add(w.terrain.group);
    await step(0.55, art.steps[3]); w.veg = new Vegetation(r, track, w.light.sunDir, w.scene); w.veg.wind.value = 0.35 + w.light.look.wind * 0.16; w.scene.add(w.veg.group);
    await step(0.68, art.steps[4]); w.props = new Props(track, noise, w.light.look.lights); w.scene.add(w.props.group); w.city = new City(track, w.props, noise, w.light.look.lights); w.scene.add(w.city.group);
    await step(0.78, 'Amarrando as escadas'); w.fleet = new CarFleet(noise, q.physical, q.tex); w.fleet.lights = w.light.look.lights; w.fleet.snow = track.theme === 'neve' ? 0.4 + w.light.look.snow * 0.6 : track.theme === 'cidade' ? 0.18 + (look.wet ?? 0) * 0.3 : 0.5 + look.snow * 0.4; w.fleet.grimeColor.value.setRGB(art.grime[0], art.grime[1], art.grime[2], THREE.LinearSRGBColorSpace); w.scene.add(w.fleet.group);
    w.parts = new Particles(PARTICLE_MAX, w.light, track, look.wet ? [0.52, 0.56, 0.60] : art.puff, look.wet ? [0.45, 0.46, 0.46] : art.dust); w.snow = new Snowfall(w.light, w.light.look.wind, w.light.look.snow, art.fall); w.scene.add(w.parts.mesh, w.snow.mesh); w.scene.add(w.spot, w.spot.target); w.post = new PostProcessing(r, q, w.light); w.applyQuality(q); return w;
  }
  applyQuality(q: Quality) {
    this.q = q; this.light.setShadow(q.shadow, q.shadowFar, true); this.veg.near = q.near; this.veg.mid = q.mid; this.veg.far = q.far; this.veg.density = q.density; this.veg.setShadows(q.midShadow); this.terrain.lodBias = 1 / Math.max(0.5, q.lod); this.fleet.lodScale = q.lod; this.fleet.setCastLod(q.lod < 0.8 ? 1 : 2); this.parts.budget = Math.min(1, q.particles / PARTICLE_MAX); this.snow.setQuality(q.snow); this.props.setDetail(q.crowdShadow); this.post.setOptions(q);
    if (!q.reflection) { this.refl?.dispose(); this.refl = null; this.terrain.uniforms.uRefl.value = 0; }
  }
  resize(w: number, h: number) { this.post.resize(w, h); }
  /** Compila os programas antes da largada para evitar engasgos. */
  async warm(cam: THREE.PerspectiveCamera) { await this.r.compileAsync(this.scene, cam); }

  render(cars: Map<number, CarView>, localId: number, cam: THREE.PerspectiveCamera, camVel: THREE.Vector3, dt: number, sdt: number) {
    const { r } = this, me = cars.get(localId), fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.light.time.value += sdt; this.terrain.update(cam.position); this.veg.update(cam, fr, sdt); this.props.update(sdt, cam.position); this.city.update(sdt);
    const touching = new Set<number>(); this.scrape.slide = 0;
    for (const t of this.contacts.update([...cars.values()], cam.position, sdt)) {
      touching.add(t.a.id).add(t.b.id); const d = Math.hypot(t.x - cam.position.x, t.z - cam.position.z), vx = (t.a.vx + t.b.vx) / 2, vz = (t.a.vz + t.b.vz) / 2;
      if (t.hit > 0.7) { const k = Math.min(0.75, (t.hit - 0.5) * 0.055); this.fleet.dent(t.a, t.x, t.z, k); this.fleet.dent(t.b, t.x, t.z, k); this.crash?.(t.x, t.z, t.hit); if (d < 90) { this.parts.crash(t.x, t.y, t.z, vx, vz, Math.min(10, t.hit)); if (t.hit > 2.5) this.parts.sparks(t.x, t.y, t.z, vx, vz, Math.min(26, t.hit * 3)); } }
      if (t.slide > 1) { const w = Math.min(1, t.slide / 12) * sdt; this.fleet.dent(t.a, t.x, t.z, w * 0.10); this.fleet.dent(t.b, t.x, t.z, w * 0.10); if (d < 60 && Math.random() < sdt * 60 * Math.min(0.9, t.slide * 0.09)) this.parts.sparks(t.x, t.y - 0.1, t.z, vx, vz, 1 + Math.floor(Math.random() * 3)); if (t.slide / Math.max(8, d) > this.scrape.slide / Math.max(8, this.scrape.dist)) { this.scrape.slide = t.slide; this.scrape.dist = d; } }
    }
    for (const c of cars.values()) {
      const d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); if (sdt > 0) this.parts.emit(c, sdt, d);
      let v = this.lastV.get(c.id); if (!v) this.lastV.set(c.id, (v = new THREE.Vector3(c.vx, c.vy, c.vz))); const j = Math.hypot(c.vx - v.x, c.vz - v.z), jy = Math.abs(c.vy - v.y); v.set(c.vx, c.vy, c.vz); if (!touching.has(c.id) && d < 80 && (j > 2.2 || jy > 3.2) && j < 30 && sdt > 0) { const p = Math.max(j, jy * 0.6); this.parts.burst(c.x, c.y + 0.2, c.z, c.vx, c.vz, Math.min(9, p)); this.impact?.(c, p); }
    }
    this.parts.update(sdt, this.light.look.wind); this.snow.update(sdt, camVel); this.fleet.update(cars.values(), cam, sdt, fr, localId);
    const lit = this.fleet.lights && !!me; let inv = new THREE.Matrix4().makeTranslation(0, -9999, 0);
    if (me) { const q = new THREE.Quaternion(me.qx, me.qy, me.qz, me.qw), p = new THREE.Vector3(me.x, me.y, me.z); inv = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)).invert(); HEADLIGHTS.forEach((h, i) => this.hv[i].set(...h).applyQuaternion(q).add(p)); this.hd.set(0, -0.05, 1).normalize().applyQuaternion(q); this.spot.position.copy(this.hv[0]).add(this.hv[1]).multiplyScalar(0.5).addScaledVector(this.hd, 0.35); this.spot.target.position.copy(this.spot.position).addScaledVector(this.hd, 12); this.spot.target.updateMatrixWorld(); }
    this.spot.intensity = lit ? 190 : 0;
    this.tires.update(r, cam.position.x, cam.position.z, sdt > 0 ? cars.values() : []); (this.terrain.uniforms.uTire.value as THREE.Vector4).set(this.tires.center.x, this.tires.center.y, TireTracks.WORLD, 1 / this.tires.size);
    this.reflection(cam); this.post.speed = me ? me.speed : 0; this.post.render(this.scene, cam, dt, inv, { p: this.hv, d: this.hd, on: lit });
  }
  /** Reflexo plano seletivo: só quando o lago está perto e visível. */
  private reflection(cam: THREE.PerspectiveCamera) {
    const k = this.track.def.lake, u = this.terrain.uniforms; this.reflecting = false; if (!k || !this.q.reflection) { u.uRefl.value = 0; return; }
    const d = Math.max(0, Math.hypot(cam.position.x - k.x, cam.position.z - k.z) - Math.max(k.rx, k.rz)), h = cam.position.y - k.level, f = new THREE.Vector3(); cam.getWorldDirection(f); const facing = f.x * (k.x - cam.position.x) + f.z * (k.z - cam.position.z); if (d > 170 || h < 0.1 || h > 60 || (d > 25 && facing < 0)) { u.uRefl.value = 0; return; }
    const W = Math.round(this.post.scene.width * this.q.reflection), H = Math.round(this.post.scene.height * this.q.reflection); if (!this.refl || this.refl.width !== W || this.refl.height !== H) { this.refl?.dispose(); this.refl = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }); }
    const v = this.vcam; v.position.copy(cam.position); v.position.y = 2 * k.level - cam.position.y; const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), t = cam.position.clone().add(f); t.y = 2 * k.level - t.y; up.y *= -1; v.up.copy(up); v.lookAt(t); v.near = cam.near; v.far = cam.far; v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    (u.uReflM.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const a = this.r.shadowMap.autoUpdate, hide = [this.snow.mesh, this.parts.mesh], vis = hide.map((m) => m.visible); hide.forEach((m) => (m.visible = false)); u.uRefl.value = 0; u.tRefl.value = null; this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.refl); this.r.clear(); this.r.render(this.scene, v); this.r.setRenderTarget(null); this.r.shadowMap.autoUpdate = a; hide.forEach((m, i) => (m.visible = vis[i])); u.tRefl.value = this.refl.texture; u.uRefl.value = 1 - THREE.MathUtils.smoothstep(d, 110, 170); this.reflecting = true;
  }
  dispose() { this.light.dispose(); this.terrain.dispose(); this.veg.dispose(); this.props.dispose(); this.city.dispose(); this.fleet.dispose(); this.parts.dispose(); this.snow.dispose(); this.tires.dispose(); this.post.dispose(); this.refl?.dispose(); this.spot.dispose(); this.scene.clear(); }
}
const PARTICLE_MAX = 3600;
