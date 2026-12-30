import * as THREE from 'three';
import type { Track } from '../../shared/track';

const MAX = 72, LIFE = 14;
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; ax: number; ay: number; az: number; wx: number; wz: number; s: number; w: number; t: number; still: boolean }

/** Peças que se soltam numa batida: lascas de para-choque, chapa e lente. Quicam, param no chão e somem. */
export class Debris {
  mesh: THREE.InstancedMesh; private l: Bit[] = []; private next = 0; private D = new THREE.Object3D(); private C = new THREE.Color();
  constructor(private track: Track) {
    const s = new THREE.Shape(); [[-0.5, -0.22], [-0.1, -0.34], [0.52, -0.16], [0.36, 0.12], [0.44, 0.26], [-0.14, 0.32], [-0.46, 0.1]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 0.45); g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), MAX); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.setColorAt(0, this.C.set(0xffffff)); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0;
  }
  /** `colors`: cores possíveis dos pedaços; `size` em metros. */
  spawn(n: number, x: number, y: number, z: number, vx: number, vz: number, power: number, colors: number[], size = 0.16) {
    const R = Math.random; for (let i = 0; i < n; i++) {
      const k = this.next++ % MAX, a = R() * 6.28, v = 0.6 + R() * power * 0.35, s = size * (0.45 + R() * 0.8);
      this.l[k] = { x: x + (R() - 0.5) * 0.4, y: y + (R() - 0.5) * 0.3, z: z + (R() - 0.5) * 0.4, vx: vx * (0.45 + R() * 0.35) + Math.cos(a) * v, vy: 1 + R() * (1 + power * 0.22), vz: vz * (0.45 + R() * 0.35) + Math.sin(a) * v, ax: R() * 6, ay: R() * 6, az: 0, wx: (R() - 0.5) * 22, wz: (R() - 0.5) * 22, s, w: 0.6 + R() * 0.7, t: LIFE * (0.7 + R() * 0.3), still: false };
      this.mesh.setColorAt(k, this.C.set(colors[Math.floor(R() * colors.length)]));
    }
    this.mesh.count = this.l.length; this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number) {
    if (dt <= 0 || !this.l.length) return; const { D } = this; let live = false;
    this.l.forEach((b, i) => {
      b.t -= dt; if (b.t > 0) live = true;
      if (!b.still && b.t > 0) {
        b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.ax += b.wx * dt; b.az += b.wz * dt; const g = this.track.heightAt(b.x, b.z) + 0.025;
        if (b.y < g) { b.y = g; if (b.vy < -1.4) { b.vy *= -0.34; b.vx *= 0.62; b.vz *= 0.62; b.wx *= 0.5; b.wz *= 0.5; } else { b.vy = 0; const k = Math.exp(-dt * 5); b.vx *= k; b.vz *= k; b.wx = b.wz = 0; b.ax += (Math.round((b.ax - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 - b.ax) * Math.min(1, dt * 14); b.az *= Math.exp(-dt * 14); if (Math.hypot(b.vx, b.vz) < 0.05) b.still = true; } }
      }
      const s = b.t <= 0 ? 0 : b.s * Math.min(1, b.t * 1.5); D.position.set(b.x, b.y, b.z); D.rotation.set(b.ax, b.ay, b.az, 'YXZ'); D.scale.set(s, s * b.w, s); D.updateMatrix(); this.mesh.setMatrixAt(i, D.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true; if (!live) this.clear();
  }
  clear() { this.l.length = 0; this.next = 0; this.mesh.count = 0; }
  get count() { return this.l.length; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
