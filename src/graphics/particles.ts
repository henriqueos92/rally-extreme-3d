import * as THREE from 'three';
import type { CarView } from '../gameplay/session';
import { ASPHALT, DIRT, ICE, POWDER } from '../../shared/surfaces';
import type { Track } from '../../shared/track';
import { EXHAUST } from '../vehicles/fiatUno';
import type { Lighting } from './lighting';

/** 0 pó de neve, 1 torrões/grãos, 2 fumaça, 3 lascas de gelo, 4 poeira, 5 faísca */
const KIND = { PUFF: 0, CHUNK: 1, SMOKE: 2, ICE: 3, DUST: 4, SPARK: 5 };

/** Reservatório fixo de partículas: sem alocação durante a corrida. */
export class Particles {
  mesh: THREE.Mesh; max: number; private n = 0; private p: Float32Array; private v: Float32Array; private d: Float32Array; private aP: THREE.InstancedBufferAttribute; private aD: THREE.InstancedBufferAttribute; private debt = new Map<number, number>(); private geo: THREE.InstancedBufferGeometry; budget = 1;
  constructor(max: number, L: Lighting, private track: Track, puff: number[] = [0.93, 0.95, 0.98], dust: number[] = [0.34, 0.26, 0.19]) {
    this.max = max; this.p = new Float32Array(max * 4); this.v = new Float32Array(max * 4); this.d = new Float32Array(max * 4);
    const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aD = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.aP); g.setAttribute('aD', this.aD); g.instanceCount = 0;
    const k = L.look, amb = new THREE.Color(...k.horizon).multiplyScalar(0.80), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAmb: { value: amb }, uSun: { value: new THREE.Color(...k.sun).multiplyScalar(k.sunI) }, uDir: { value: L.sunDir }, uPuff: { value: new THREE.Vector3(...puff) }, uDust: { value: new THREE.Vector3(...dust) } }]),
      vertexShader: `attribute vec4 aP, aD; varying vec2 vQ; varying vec4 vD; varying vec3 vW;
#include <fog_pars_vertex>
void main(){ vQ = position.xy; vD = aD; float a = aD.z; vec2 q = vec2(position.x*cos(a)-position.y*sin(a), position.x*sin(a)+position.y*cos(a))*aP.w; vec4 mvPosition = viewMatrix*vec4(aP.xyz,1.0); mvPosition.xy += q; vW = aP.xyz - cameraPosition; vD.x *= smoothstep(0.35, 1.8, -mvPosition.z); gl_Position = projectionMatrix*mvPosition;
#include <fog_vertex>
}`, fragmentShader: `uniform vec3 uAmb, uSun, uDir, uPuff, uDust; varying vec2 vQ; varying vec4 vD; varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ float r = length(vQ), k = vD.y, a; vec3 alb = uPuff; if (k > 4.5) { gl_FragColor = vec4(mix(vec3(5.0,1.5,0.25), vec3(9.0,6.0,3.0), smoothstep(0.7,0.0,r))*vD.x, smoothstep(1.0,0.2,r)); return; } if (r > 1.0) discard; float mu = max(0.0, dot(normalize(vW), uDir)); float ph = 0.16 + 0.75*pow(mu,5.0); vec3 lit;
 if (k < 0.5 || (k > 1.5 && k < 2.5) || k > 3.5) { float nz = n(vQ*2.2+vD.w*17.0)*0.6 + n(vQ*5.5+vD.w*31.0)*0.4; a = smoothstep(1.0, 0.15, r + (nz-0.5)*0.75); a *= a; if (k > 3.5) alb = uDust; else if (k > 1.5) alb = vec3(0.60,0.62,0.66); float top = 0.72 + 0.28*clamp(vQ.y+nz-0.4,-1.0,1.0); lit = alb*(uAmb*top + uSun*ph*top); }
 else { a = smoothstep(1.0,0.72,r+0.35*n(vQ*3.0+vD.w*9.0)-0.15); lit = alb*(uAmb*0.8+uSun*(0.12+0.10*vQ.y)); if (k > 2.5) { lit = mix(lit*vec3(0.62,0.82,0.92), uSun*0.9, pow(mu,3.0)*0.6); } }
 gl_FragColor = vec4(lit, a*vD.x); if (gl_FragColor.a < 0.004) discard;
#include <fog_fragment>
}` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  spawn(k: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number) {
    if (this.n >= this.max * this.budget) return; const i = this.n++ * 4; this.p.set([x, y, z, size], i); this.v.set([vx, vy, vz, life], i); this.d.set([alpha, k + Math.random() * 0.001, Math.random() * 6.28, life], i);
  }
  /** Emissão por roda, proporcional a escorregamento, velocidade e superfície; menor para carros distantes. */
  emit(c: CarView, dt: number, dist: number) {
    if (dist > 110 || dt <= 0) return; const v = c.speed, s = c.spec, near = dist < 14 ? 1 : dist < 45 ? 0.45 : 0.18, R = Math.random, lx = 1 - 2 * (c.qy ** 2 + c.qz ** 2), lz = 2 * (c.qx * c.qz - c.qy * c.qw), fx = 2 * (c.qx * c.qz + c.qy * c.qw), fz = 1 - 2 * (c.qx ** 2 + c.qy ** 2);
    let debt = this.debt.get(c.id) ?? 0;
    for (let i = 0; i < 4; i++) {
      if (!c.contact[i]) continue; const sl = Math.min(14, c.wslip[i]), sf = c.surface[i], act = (sf === POWDER ? 1.9 : sf === ICE ? 0.45 : sf === ASPHALT ? 0.30 : 1) * (sl * 0.85 + Math.max(0, v - 5) * 0.34); debt += act * dt * 6.5 * near;
      const ox = i % 2 ? -s.trackW / 2 : s.trackW / 2, oz = i < 2 ? s.wheelBase / 2 : -s.wheelBase / 2, x = c.x + lx * ox + fx * (oz - 0.2), z = c.z + lz * ox + fz * (oz - 0.2);
      while (debt > 1) { debt--; const y = this.track.heightAt(x, z) + 0.06, sd = i % 2 ? -1 : 1, back = Math.max(1, Math.min(9, Math.abs(c.omega[i]) * 0.295 * 0.22 + sl * 0.35)), side = (R() - 0.35) * sd * (1.1 + sl * 0.16), up = 0.5 + R() * (1.1 + sl * 0.18 + v * 0.045), dir = c.omega[i] >= 0 ? -1 : 1, wx = c.vx * 0.42 + fx * back * dir * 0.7 + lx * side + (R() - 0.5), wz = c.vz * 0.42 + fz * back * dir * 0.7 + lz * side + (R() - 0.5);
        const q = R(); if (sf === DIRT && q < 0.45) this.spawn(KIND.DUST, x, y, z, wx, up * 0.8, wz, 0.22 + R() * 0.2, 1.1 + R(), 0.24); else if (sf === ICE && q < 0.6) this.spawn(KIND.ICE, x, y, z, wx * 1.2, up * 1.6, wz * 1.2, 0.010 + R() * 0.02, 0.6 + R() * 0.5, 0.95); else if (q < 0.42) this.spawn(KIND.CHUNK, x, y, z, wx * 1.25, up * 1.5 + R() * 1.4, wz * 1.25, 0.012 + R() * R() * 0.045, 0.7 + R() * 0.6, 0.95); else this.spawn(KIND.PUFF, x + (R() - 0.5) * 0.2, y + 0.05, z + (R() - 0.5) * 0.2, wx, up * 0.85, wz, 0.16 + R() * 0.24, 0.8 + R() * 1.3, 0.16 + Math.min(0.34, sl * 0.022 + v * 0.006)); }
    }
    this.debt.set(c.id, debt);
    if (dist < 40 && R() < dt * (c.throttle ? 26 : 12) * near) { const e = EXHAUST, x = c.x + lx * e[0] + fx * e[2], z = c.z + lz * e[0] + fz * e[2]; this.spawn(KIND.SMOKE, x, c.y + e[1], z, c.vx * 0.55 - fx * 1.2, 0.25 + R() * 0.3, c.vz * 0.55 - fz * 1.2, 0.05, 0.9 + R() * 0.9, 0.16); }
  }
  burst(x: number, y: number, z: number, vx: number, vz: number, power: number) { const n = Math.min(70, 10 + power * 7), R = Math.random; for (let i = 0; i < n; i++) { const a = R() * 6.28, s = R() * power * 0.55; this.spawn(R() < 0.55 ? KIND.CHUNK : KIND.PUFF, x + (R() - 0.5), y + R() * 0.8, z + (R() - 0.5), vx * 0.4 + Math.cos(a) * s, 1 + R() * power * 0.4, vz * 0.4 + Math.sin(a) * s, R() < 0.55 ? 0.02 + R() * 0.05 : 0.3 + R() * 0.4, 0.8 + R(), 0.5); } }
  /** Faíscas de lata raspando: saem no sentido do deslizamento. */
  sparks(x: number, y: number, z: number, vx: number, vz: number, n: number) { const R = Math.random; for (let i = 0; i < n; i++) this.spawn(KIND.SPARK, x + (R() - 0.5) * 0.25, y + (R() - 0.5) * 0.4, z + (R() - 0.5) * 0.25, vx * (0.45 + R() * 0.5) + (R() - 0.5) * 3, 0.5 + R() * 2.6, vz * (0.45 + R() * 0.5) + (R() - 0.5) * 3, 0.010 + R() * 0.014, 0.18 + R() * 0.35, 1); }
  /** Lascas de tinta, vidro de farol e poeira no ponto da batida. */
  crash(x: number, y: number, z: number, vx: number, vz: number, power: number) { const R = Math.random, n = Math.min(46, 6 + power * 4); for (let i = 0; i < n; i++) { const a = R() * 6.28, s = R() * power * 0.4; if (R() < 0.6) this.spawn(R() < 0.4 ? KIND.ICE : KIND.CHUNK, x, y + (R() - 0.5) * 0.4, z, vx * 0.6 + Math.cos(a) * s, 0.8 + R() * power * 0.3, vz * 0.6 + Math.sin(a) * s, 0.012 + R() * 0.024, 0.7 + R() * 0.7, 0.95); else this.spawn(KIND.DUST, x, y, z, vx * 0.5 + Math.cos(a) * s * 0.5, 0.4 + R(), vz * 0.5 + Math.sin(a) * s * 0.5, 0.2 + R() * 0.3, 0.7 + R() * 0.7, 0.22); } }
  update(dt: number, wind: number) {
    const { p, v, d } = this, A = this.aP.array as Float32Array, D = this.aD.array as Float32Array;
    for (let k = 0; k < this.n; k++) {
      const i = k * 4; v[i + 3] -= dt; if (v[i + 3] <= 0) { const j = --this.n * 4; if (j !== i) { p.copyWithin(i, j, j + 4); v.copyWithin(i, j, j + 4); d.copyWithin(i, j, j + 4); } k--; continue; }
      const kind = Math.floor(d[i + 1]), hard = kind === 1 || kind === 3 || kind === 5, dr = Math.exp(-dt * (hard ? 0.5 : 2.3)); v[i] = v[i] * dr + (hard ? 0 : wind * 0.35 * dt * 2.3); v[i + 2] *= dr; v[i + 1] = v[i + 1] * dr - (hard ? 9.8 : kind === 2 ? -0.35 : 0.9) * dt; p[i] += v[i] * dt; p[i + 1] += v[i + 1] * dt; p[i + 2] += v[i + 2] * dt; if (!hard) p[i + 3] += dt * (kind === 2 ? 0.35 : 0.62);
      if (hard && v[i + 1] < 0 && p[i + 1] < this.track.heightAt(p[i], p[i + 2])) { v[i + 3] = 0; }
      const t = v[i + 3] / d[i + 3]; A[i] = p[i]; A[i + 1] = p[i + 1]; A[i + 2] = p[i + 2]; A[i + 3] = p[i + 3]; D[i] = d[i] * (hard ? Math.min(1, t * 4) : Math.min(1, (1 - t) * 9) * t); D[i + 1] = kind; D[i + 2] = d[i + 2] + (hard ? t * 9 : t * 0.7); D[i + 3] = (k * 0.137) % 1;
    }
    this.geo.instanceCount = this.n; for (const a of [this.aP, this.aD]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
  get count() { return this.n; }
  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** Flocos na GPU: caixa que se repete em torno da câmera, com rastro proporcional à velocidade. */
export class Snowfall {
  mesh: THREE.Mesh; private u: Record<string, THREE.IUniform>; private g: THREE.InstancedBufferGeometry; private max = 14000; private off = new THREE.Vector3();
  constructor(L: Lighting, private wind: number, private amount: number, private kind: 'neve' | 'chuva' | 'areia' = 'neve') {
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(this.max * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); const k = L.look;
    this.u = { uOff: { value: this.off }, uVel: { value: new THREE.Vector3() }, uT: { value: 0 }, uBox: { value: 24 }, uCol: { value: new THREE.Color(...k.horizon).multiplyScalar(1.3).add(new THREE.Color(...k.sun).multiplyScalar(k.sunI * 0.10)) } };
    if (kind === 'areia') this.u.uCol.value.copy(L.look.ground ? new THREE.Color(...L.look.fog).multiplyScalar(1.05) : this.u.uCol.value);
    const thin = kind === 'chuva' ? 0.32 : kind === 'areia' ? 0.6 : 1, al = kind === 'chuva' ? 0.38 : kind === 'areia' ? 0.55 : 1;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: `attribute vec4 aS; uniform vec3 uOff, uVel; uniform float uT, uBox; varying vec2 vQ; varying float vA;
      void main(){ vec3 b = vec3(uBox, uBox*0.6, uBox); vec3 w = aS.xyz*b + uOff*(0.8+0.4*aS.w) + vec3(sin(uT*1.1+aS.w*50.0), 0.0, cos(uT*0.9+aS.x*40.0))*${kind === 'chuva' ? '0.02' : '0.22'}; vec3 p = mod(w - cameraPosition, b) - b*0.5; float d = length(p); vec3 vp = mat3(viewMatrix)*p; vec3 vv = mat3(viewMatrix)*uVel*0.013; vec2 st = vv.xy - vp.xy/max(0.5,-vp.z)*vv.z*-1.0; float l = length(st); vec2 dir = l > 0.0004 ? st/l : vec2(0.0,1.0); float r = max(0.007+0.010*aS.w, d*0.0011)*${thin.toFixed(2)}; vec2 q = dir*position.y*(r+min(l*0.5,0.28)) + vec2(dir.y,-dir.x)*position.x*r; vQ = position.xy; vA = smoothstep(0.6,1.6,-vp.z)*smoothstep(uBox*0.5,uBox*0.28,d)*mix(1.0, 0.6, clamp(l*4.0,0.0,1.0))*${al.toFixed(2)}; vp.xy += q; gl_Position = projectionMatrix*vec4(vp,1.0); }`,
      fragmentShader: `uniform vec3 uCol; varying vec2 vQ; varying float vA; void main(){ float a = smoothstep(1.0,0.1,length(vQ))*vA; if (a < 0.01) discard; gl_FragColor = vec4(uCol, a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 11; this.setQuality(1);
  }
  setQuality(q: number) { this.g.instanceCount = Math.round(this.max * this.amount * q); this.mesh.visible = this.g.instanceCount > 10; }
  update(dt: number, camVel: THREE.Vector3) { this.u.uT.value += dt; this.off.x += this.wind * dt; const fall = this.kind === 'chuva' ? 9.5 : this.kind === 'areia' ? 0.25 : 1.3 + this.wind * 0.12; this.off.y -= fall * dt; this.off.z += this.wind * 0.35 * dt; (this.u.uVel.value as THREE.Vector3).set(this.wind - camVel.x, (this.kind === 'chuva' ? -9.5 : this.kind === 'areia' ? -0.3 : -1.5) - camVel.y, this.wind * 0.35 - camVel.z); }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
