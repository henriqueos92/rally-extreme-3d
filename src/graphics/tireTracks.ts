import * as THREE from 'three';
import type { CarView } from '../gameplay/session';
import { ASPHALT, ICE, POWDER } from '../../shared/surfaces';

/**
 * Marcas de pneus: textura toroidal que acompanha a câmera. Cada roda "carimba" um sulco
 * com bordas elevadas; faixas recém-expostas são apagadas à medida que a janela se move.
 */
export class TireTracks {
  static readonly WORLD = 112; rt: THREE.WebGLRenderTarget; center = new THREE.Vector2(1e9, 1e9);
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1); private geo = new THREE.BufferGeometry(); private pos: Float32Array; private att: Float32Array; private n = 0; private max = 1400;
  private last = new Map<number, Float32Array>(); private cell: number; private lastClear = new THREE.Vector2(1e9, 1e9);
  constructor(public size: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.cell = TireTracks.WORLD / size; this.pos = new Float32Array(this.max * 6 * 3); this.att = new Float32Array(this.max * 6 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('aData', new THREE.BufferAttribute(this.att, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aData; varying vec3 vA; void main(){ vA = aData; gl_Position = projectionMatrix * vec4(position, 1.0); }`,
      // R: profundidade do sulco, G: borda elevada, B: raspagem (escorregamento)
      fragmentShader: `varying vec3 vA; void main(){ float x = abs(vA.x); float groove = 1.0 - smoothstep(0.52, 0.70, x); float tread = 0.72 + 0.28*step(0.35, fract(vA.y*9.0 + abs(vA.x)*1.4)); float rim = smoothstep(0.58, 0.72, x)*(1.0-smoothstep(0.78, 1.0, x)); gl_FragColor = vec4(groove*tread*fract(vA.z), rim*fract(vA.z)*0.9, groove*floor(vA.z)/8.0, 1.0); }`,
    });
    const me = new THREE.Mesh(this.geo, m); me.frustumCulled = false; this.scene.add(me);
  }
  private quad(ax: number, az: number, bx: number, bz: number, w: number, v0: number, v1: number, data: number) {
    const W = TireTracks.WORLD, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, px = (-dz / l) * w, pz = (dx / l) * w;
    const ox = Math.floor(ax / W) * W, oz = Math.floor(az / W) * W;
    // replica nas bordas da janela toroidal
    for (const sx of [0, -1, 1]) for (const sz of [0, -1, 1]) {
      const x0 = ax - ox + sx * W, z0 = az - oz + sz * W; if (x0 < -3 || x0 > W + 3 || z0 < -3 || z0 > W + 3 || this.n >= this.max) continue;
      const x1 = x0 + dx, z1 = z0 + dz, o = this.n++ * 18, P = this.pos, A = this.att;
      const v = [x0 - px, z0 - pz, x0 + px, z0 + pz, x1 + px, z1 + pz, x0 - px, z0 - pz, x1 + px, z1 + pz, x1 - px, z1 - pz], s = [-1, 1, 1, -1, 1, -1], t = [v0, v0, v1, v0, v1, v1];
      for (let k = 0; k < 6; k++) { P[o + k * 3] = v[k * 2] / W; P[o + k * 3 + 1] = v[k * 2 + 1] / W; P[o + k * 3 + 2] = 0; A[o + k * 3] = s[k]; A[o + k * 3 + 1] = t[k]; A[o + k * 3 + 2] = data; }
    }
  }
  update(r: THREE.WebGLRenderer, cx: number, cz: number, cars: Iterable<CarView>) {
    const W = TireTracks.WORLD, H = W / 2 - 4;
    for (const c of cars) {
      if (Math.abs(c.x - cx) > H || Math.abs(c.z - cz) > H) { this.last.delete(c.id); continue; }
      let L = this.last.get(c.id); if (!L) this.last.set(c.id, (L = new Float32Array(12).fill(NaN)));
      const s = c.spec, lx = 1 - 2 * (c.qy ** 2 + c.qz ** 2), lz = 2 * (c.qx * c.qz - c.qy * c.qw), fx = 2 * (c.qx * c.qz + c.qy * c.qw), fz = 1 - 2 * (c.qx ** 2 + c.qy ** 2);
      for (let i = 0; i < 4; i++) {
        const ox = i % 2 ? -s.trackW / 2 : s.trackW / 2, oz = i < 2 ? s.wheelBase / 2 : -s.wheelBase / 2, x = c.x + lx * ox + fx * oz, z = c.z + lz * ox + fz * oz, o = i * 3;
        if (!c.contact[i]) { L[o] = NaN; continue; }
        const d = Math.hypot(x - L[o], z - L[o + 1]);
        if (!(d < 5)) { L[o] = x; L[o + 1] = z; L[o + 2] = 0; continue; }
        if (d < 0.22) continue;
        const sf = c.surface[i], depth = sf === ICE ? 0.22 : sf === ASPHALT ? 0.18 : sf === POWDER ? 0.98 : 0.72, scr = Math.min(7, Math.floor(c.wslip[i] * 0.8));
        this.quad(L[o], L[o + 1], x, z, 0.155 + Math.min(0.1, c.wslip[i] * 0.012), L[o + 2], L[o + 2] + d, scr + Math.min(0.98, depth)); L[o] = x; L[o + 1] = z; L[o + 2] = (L[o + 2] + d) % 64;
      }
    }
    // apaga as faixas novas
    const sx = Math.round(cx / this.cell), sz = Math.round(cz / this.cell), S = this.size, old = r.getRenderTarget(), ac = r.autoClear, col = new THREE.Color(); r.getClearColor(col); const al = r.getClearAlpha();
    r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.autoClear = false;
    const dx = sx - this.lastClear.x, dz = sz - this.lastClear.y;
    if (Math.abs(dx) >= S || Math.abs(dz) >= S) r.clearColor();
    else {
      this.rt.scissorTest = true;
      const strip = (from: number, n: number, vert: boolean) => { let a = ((from % S) + S) % S, left = n; while (left > 0) { const w = Math.min(left, S - a); if (vert) this.rt.scissor.set(a, 0, w, S); else this.rt.scissor.set(0, a, S, w); r.setRenderTarget(this.rt); r.clearColor(); left -= w; a = 0; } };
      const h = S >> 1; if (dx) strip(dx > 0 ? this.lastClear.x + h : sx - h, Math.abs(dx), true); if (dz) strip(dz > 0 ? this.lastClear.y + h : sz - h, Math.abs(dz), false);
      this.rt.scissorTest = false; this.rt.scissor.set(0, 0, S, S); r.setRenderTarget(this.rt);
    }
    this.lastClear.set(sx, sz); this.center.set(sx * this.cell, sz * this.cell);
    if (this.n) { this.geo.setDrawRange(0, this.n * 6); for (const k of ['position', 'aData']) { const a = this.geo.getAttribute(k) as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 18); a.needsUpdate = true; } r.render(this.scene, this.cam); this.n = 0; }
    r.setRenderTarget(old); r.autoClear = ac; r.setClearColor(col, al);
  }
  dispose() { this.rt.dispose(); this.geo.dispose(); }
}
