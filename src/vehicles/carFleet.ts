import * as THREE from 'three';
import type { CarView } from '../gameplay/session';
import type { NoiseSet } from '../graphics/textures';
import { buildUno, LADDER_PIVOT, NUM_COLS, NUM_ROWS } from './fiatUno';
import { BODY_COLORS, makeLivery, makeNumbers } from './livery';

const MAX = 32, PARTS = ['paint', 'trim', 'glass', 'number', 'wheel', 'ladder'] as const;
type Part = (typeof PARTS)[number];
interface Shake { y: number; vy: number; p: number; vp: number; r: number; vr: number; pv: THREE.Vector3; dirt: number }

/** Todos os carros em lotes instanciados por peça e nível de detalhe: ~18 chamadas para 30 Unos. */
export class CarFleet {
  group = new THREE.Group(); private meshes: Record<Part, THREE.InstancedMesh>[] = []; private states: THREE.InstancedBufferAttribute[] = []; private shakes = new Map<number, Shake>(); private mats: THREE.Material[] = []; private tex: THREE.Texture[] = [];
  lodScale = 1; lights = false; snow = 0.5; drawn = 0;
  constructor(noise: NoiseSet, physical: boolean, texSize: number) {
    const lv = makeLivery(texSize), nums = makeNumbers(); this.tex.push(lv.map, lv.normal, nums);
    const common = `attribute vec4 aState; varying vec4 vSt; varying vec3 vOP; varying vec3 vON;`, setv = `vSt = aState; vOP = position; vON = normal;`;
    const paint: THREE.MeshStandardMaterial = physical ? new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.045, specularIntensity: 0.35 }) : new THREE.MeshStandardMaterial({ roughness: 0.22 });
    paint.map = lv.map; paint.normalMap = lv.normal; paint.normalScale.set(0.9, 0.9);
    const grime = `uniform sampler2D tN; varying vec4 vSt; varying vec3 vOP; varying vec3 vON; float gG;
      float grime(){ vec4 a = texture2D(tN, vOP.zy*0.55), b = texture2D(tN, vOP.xz*0.9+vOP.y); float wh = max(exp(-pow((vOP.z+1.62)*2.6,2.0)), exp(-pow((vOP.z-0.62)*2.4,2.0))); float lo = smoothstep(0.98, 0.30, vOP.y + (a.b-0.5)*0.75 - wh*0.16); float back = smoothstep(-1.55,-1.75,vOP.z)*smoothstep(1.35,0.5,vOP.y)*0.8; float s = max(lo, back) * smoothstep(0.25,0.62, a.a*0.55+b.b*0.55+lo*0.25); float up = smoothstep(0.75,0.95,vON.y)*smoothstep(0.60,0.74,b.b)*0.75; return clamp((s*0.9+up)*vSt.w, 0.0, 0.94); }`;
    paint.onBeforeCompile = (s) => {
      s.uniforms.tN = { value: noise.lumps }; s.uniforms.tF = { value: noise.fine };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${common}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${setv}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tF;\n${grime}`).replace('#include <map_fragment>', '')
        .replace('#include <color_fragment>', `#include <color_fragment>\n { vec4 t = texture2D(map, vMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, t.a); gG = grime(); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70,0.745,0.80), gG); }`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(roughness + (texture2D(tF, vOP.zy*2.0+vOP.x).b-0.5)*0.10, 0.92, gG);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { vec2 pe = texture2D(tN, vOP.zy*5.0+vOP.x*3.0).xy-0.5; normal = normalize(normal + (viewMatrix*vec4(0.0, pe.y, pe.x, 0.0)).xyz*(0.010+gG*0.5)); }`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n #ifdef USE_CLEARCOAT\n material.clearcoat *= 1.0-gG;\n #endif`);
    };
    const trim = new THREE.MeshStandardMaterial({ vertexColors: true });
    const trimPatch = (withState: boolean) => (s: THREE.WebGLProgramParametersWithUniforms) => {
      s.uniforms.tN = { value: noise.lumps };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aMR; varying vec3 vMR; ${common}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvMR = aMR; ${setv}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vMR;\n${grime}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n gG = ${withState ? '(vOP.y < 1.0 && abs(vOP.x) > 0.60 || vOP.z > 1.80 && vMR.z < 0.5 || vOP.z < -1.76) ? grime()*0.85*step(vMR.z,1.5) : 0.0' : 'smoothstep(0.60,0.72,texture2D(tN, vOP.yz*2.6+vOP.x).b)*0.5'}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66,0.71,0.77), gG);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMR.y, 0.92, gG);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.x*(1.0-gG);')
        .replace('#include <emissivemap_fragment>', `{ float e = vMR.z; float k = e > 1.5 ? (0.35*vSt.y + vSt.x*5.0) : e > 0.5 ? e*vSt.y*7.0 : e; totalEmissiveRadiance += vColor.rgb*k; }`);
    };
    trim.onBeforeCompile = trimPatch(true); const plain = new THREE.MeshStandardMaterial({ vertexColors: true }); plain.onBeforeCompile = trimPatch(false); plain.customProgramCacheKey = () => 'plain'; plain.side = THREE.FrontSide;
    const glass = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.04, metalness: 0, opacity: 0.36, depthWrite: false, envMapIntensity: 1.25 });
    glass.onBeforeCompile = (s) => {
      s.uniforms.tN = { value: noise.lumps };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${common}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${setv}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tN; varying vec4 vSt; varying vec3 vOP; float gF;')
        .replace('#include <roughnessmap_fragment>', 'vec4 fr = texture2D(tN, vOP.zy*1.3+vOP.x*0.7); gF = smoothstep(0.075,0.0,vOP.y-0.985-(fr.b-0.5)*0.12)*vSt.w*0.85; float roughnessFactor = mix(roughness, 0.9, gF); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8,0.86,0.92), gF);')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = clamp(max(diffuseColor.a, gF) + dot(totalSpecular, vec3(0.5)), 0.0, 1.0);\n#include <opaque_fragment>');
    };
    const number = new THREE.MeshStandardMaterial({ map: nums, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -1 });
    number.onBeforeCompile = (s) => {
      s.uniforms.tN = { value: noise.lumps }; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${common}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${setv}`).replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = (uv + vec2(mod(aState.z, ${NUM_COLS}.0), ${NUM_ROWS - 1}.0 - floor(aState.z/${NUM_COLS}.0))) / vec2(${NUM_COLS}.0, ${NUM_ROWS}.0);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${grime}`).replace('#include <color_fragment>', '#include <color_fragment>\n gG = grime(); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70,0.745,0.80), gG);');
    };
    this.mats.push(paint, trim, plain, glass, number); const mat: Record<Part, THREE.Material> = { paint, trim, glass, number, wheel: plain, ladder: plain };
    for (const lod of [0, 1, 2] as const) {
      const g = buildUno(lod), st = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), set = {} as Record<Part, THREE.InstancedMesh>; this.states.push(st);
      for (const p of PARTS) {
        const n = p === 'wheel' ? MAX * 4 : MAX, m = new THREE.InstancedMesh(g[p], mat[p], n); if (p !== 'wheel' && p !== 'ladder') g[p].setAttribute('aState', st);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = p !== 'glass' && p !== 'number'; m.receiveShadow = p !== 'glass'; m.count = 0; if (p === 'glass') m.renderOrder = 8;
        if (p === 'paint') { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage); } set[p] = m; this.group.add(m);
      }
      this.meshes.push(set);
    }
  }
  private static B = new THREE.Matrix4(); private static T = new THREE.Matrix4(); private static Q = new THREE.Quaternion(); private static P = new THREE.Vector3(); private static ONE = new THREE.Vector3(1, 1, 1); private static E = new THREE.Euler(); private static C = new THREE.Color();
  /** `hideLocal` oculta só a pintura externa na visão do cockpit quando necessário. */
  update(cars: Iterable<CarView>, cam: THREE.Camera, dt: number, frustum: THREE.Frustum, localId: number) {
    const { B, T, Q, P, ONE, E, C } = CarFleet, cp = cam.position, cnt = [0, 0, 0], wc = [0, 0, 0]; this.drawn = 0;
    // no pelotão, só os mais próximos usam os modelos caros
    const near = [...cars].map((c) => ({ c, d: Math.hypot(c.x - cp.x, c.y - cp.y, c.z - cp.z) })).sort((a, b) => a.d - b.d), k = this.lodScale; let hi = k >= 0.9 ? 2 : k >= 0.7 ? 1 : 0, mid = k >= 0.9 ? 10 : k >= 0.7 ? 6 : 4;
    for (const { c, d } of near) {
      P.set(c.x, c.y + 0.02, c.z);
      if (d > 30 && !frustum.intersectsSphere(new THREE.Sphere(P, 4)) || d > 900) continue;
      const l = c.id === localId || (d < 10 * k && hi-- > 0) ? 0 : d < 42 * k && mid-- > 0 ? 1 : 2, m = this.meshes[l], i = cnt[l]++; this.drawn++;
      Q.set(c.qx, c.qy, c.qz, c.qw); B.compose(P, Q, ONE); for (const p of ['paint', 'trim', 'glass', 'number'] as const) m[p].setMatrixAt(i, B);
      m.paint.setColorAt(i, C.set(BODY_COLORS[c.color % BODY_COLORS.length])); const sh = this.shake(c, dt, d);
      this.states[l].setXYZW(i, c.braking ? 1 : 0, this.lights ? 1 : 0.0, c.id % 32, sh.dirt);
      E.set(sh.p, 0, sh.r); T.makeRotationFromEuler(E); T.setPosition(LADDER_PIVOT.x, LADDER_PIVOT.y + sh.y, LADDER_PIVOT.z); m.ladder.setMatrixAt(i, T.premultiply(B));
      const s = c.spec, stat = (s.mass * 9.81) / 4 / s.spring;
      for (let w = 0; w < 4; w++) { const L = w % 2 === 0; E.set(L ? c.spin[w] : -c.spin[w], (L ? 0 : Math.PI) + (w < 2 ? c.steer : 0), 0, 'YXZ'); T.makeRotationFromEuler(E); T.setPosition((L ? 1 : -1) * s.trackW / 2, s.radius + c.comp[w] - stat - 0.02, w < 2 ? s.wheelBase / 2 : -s.wheelBase / 2); m.wheel.setMatrixAt(wc[l]++, T.premultiply(B)); } E.order = 'XYZ';
    }
    this.meshes.forEach((m, l) => { for (const p of PARTS) { m[p].count = p === 'wheel' ? wc[l] : cnt[l]; m[p].visible = m[p].count > 0; m[p].instanceMatrix.needsUpdate = true; } m.paint.instanceColor!.needsUpdate = true; this.states[l].needsUpdate = true; });
  }
  /** Escada: três osciladores amortecidos excitados pela aceleração do chassi. */
  private shake(c: CarView, dt: number, d: number): Shake {
    let s = this.shakes.get(c.id); if (!s) this.shakes.set(c.id, (s = { y: 0, vy: 0, p: 0, vp: 0, r: 0, vr: 0, pv: new THREE.Vector3(c.vx, c.vy, c.vz), dirt: this.snow * 0.55 }));
    const v = c.speed; s.dirt = Math.min(1, s.dirt + (v > 5 && c.grounded ? dt * 0.006 : 0)); if (d > 70 || dt <= 0) return s;
    const h = Math.min(dt, 0.033), ax = THREE.MathUtils.clamp((c.vx - s.pv.x) / h, -60, 60), ay = THREE.MathUtils.clamp((c.vy - s.pv.y) / h, -60, 60), az = THREE.MathUtils.clamp((c.vz - s.pv.z) / h, -60, 60); s.pv.set(c.vx, c.vy, c.vz);
    const fx = 2 * (c.qx * c.qz + c.qy * c.qw), fz = 1 - 2 * (c.qx ** 2 + c.qy ** 2), lon = ax * fx + az * fz, lat = ax * fz - az * fx, buzz = Math.min(1, v / 25) * (c.grounded ? 1 : 0.15), j = () => (Math.random() - 0.5) * buzz;
    for (let k = 0; k < 2; k++) { const q = h / 2; s.vy += (-2600 * s.y - 9 * s.vy - ay * 0.55 + j() * 30) * q; s.y += s.vy * q; s.vp += (-1900 * s.p - 7 * s.vp + lon * 0.16 - ay * 0.22 + j() * 22) * q; s.p += s.vp * q; s.vr += (-2300 * s.r - 8 * s.vr - lat * 0.22 + j() * 16) * q; s.r += s.vr * q; }
    s.y = THREE.MathUtils.clamp(s.y, -0.004, 0.03); s.p = THREE.MathUtils.clamp(s.p, -0.02, 0.02); s.r = THREE.MathUtils.clamp(s.r, -0.02, 0.02); return s;
  }
  setCastLod(max: number) { this.meshes.forEach((m, l) => { for (const p of ['paint', 'trim', 'wheel', 'ladder'] as const) m[p].castShadow = l <= max; }); }
  dispose() { for (const m of this.meshes) for (const p of PARTS) { m[p].geometry.dispose(); m[p].dispose(); } this.mats.forEach((m) => m.dispose()); this.tex.forEach((t) => t.dispose()); }
}
