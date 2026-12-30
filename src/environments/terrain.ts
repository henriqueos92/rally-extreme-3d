import * as THREE from 'three';
import { ridged, fbm, smoothstep } from '../../shared/math';
import { CELL, GRID, WORLD_SIZE, type Track } from '../../shared/track';
import type { NoiseSet } from '../graphics/textures';
import { TireTracks } from '../graphics/tireTracks';
import type { Theme } from '../../shared/surfaces';
import { SUN_AZ, type WeatherLook } from '../graphics/lighting';

const V = GRID + 1, CH = 64, NC = GRID / CH, HALF = WORLD_SIZE / 2;

/** Sombra solar distante e oclusão pré-calculadas (relevo + copas), em baixa frequência. */
function bakeLight(track: Track, elev: number) {
  // altura do que faz sombra: relevo mais prédios e monumentos
  const ON = 640, oc = new Float32Array(ON * ON), ocell = WORLD_SIZE / ON; let built = track.solids.length > 0;
  if (built) for (const b of track.solids) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), R = Math.hypot(b.hx, b.hz), a = (v: number) => Math.max(0, Math.min(ON - 1, Math.round((v + HALF) / ocell))); for (let j = a(b.z - R); j <= a(b.z + R); j++) for (let i = a(b.x - R); i <= a(b.x + R); i++) { const dx = i * ocell - HALF - b.x, dz = j * ocell - HALF - b.z, u = Math.abs(dx * c - dz * s) / b.hx, v = Math.abs(dx * s + dz * c) / b.hz; if (u <= 1 && v <= 1) oc[j * ON + i] = Math.max(oc[j * ON + i], b.y + 2 * b.hy * (b.tip ? 1 - Math.max(u, v) : 1)); } }
  const topAt = (x: number, z: number) => { const h = track.heightAt(x, z); if (!built) return h; return Math.max(h, oc[Math.min(ON - 1, Math.round((z + HALF) / ocell)) * ON + Math.min(ON - 1, Math.round((x + HALF) / ocell))]); };
  const N = 512, out = new Uint8Array(N * N * 2), cell = WORLD_SIZE / N, tan = Math.tan((elev * Math.PI) / 180), sx = Math.sin(SUN_AZ), sz = Math.cos(SUN_AZ), sh = new Float32Array(N * N).fill(1), ao = new Float32Array(N * N).fill(1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -HALF + (i + 0.5) * cell, z = -HALF + (j + 0.5) * cell, h = track.heightAt(x, z) + 0.5; let s = 1;
    for (let d = 6; d < 420; d *= 1.35) { const X = x + sx * d, Z = z + sz * d; if (Math.abs(X) > HALF || Math.abs(Z) > HALF) break; s = Math.min(s, 0.5 + ((h + d * tan - topAt(X, Z)) / d) * 9); if (s <= 0) break; }
    sh[j * N + i] = Math.max(0, Math.min(1, s));
  }
  for (const t of track.trees) {
    const L = Math.min(34, (t.h * 0.72) / tan), steps = Math.ceil(L / (cell * 0.9));
    for (let k = 0; k <= steps; k++) { const f = k / steps, r = t.h * (track.theme === 'neve' ? 0.20 : 0.26) * (1 - f * 0.85), i = Math.round((t.x - sx * L * f + HALF) / cell - 0.5), j = Math.round((t.z - sz * L * f + HALF) / cell - 0.5); if (i < 0 || j < 0 || i >= N || j >= N) continue; sh[j * N + i] *= 1 - Math.min(0.85, r / cell); }
    const i = Math.round((t.x + HALF) / cell - 0.5), j = Math.round((t.z + HALF) / cell - 0.5); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < N && q < N) ao[q * N + p] *= a || b ? 0.94 : 0.80; }
  }
  for (let q = 0; q < N * N; q++) { out[q * 2] = sh[q] * 255; out[q * 2 + 1] = ao[q] * 255; }
  const t = new THREE.DataTexture(out, N, N, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Altura do relevo além da área jogável. */
export function farHeight(track: Track, x: number, z: number) {
  const th = track.theme, amp = th === 'neve' ? [90, 620, 35] : th === 'cidade' ? [0, 90, 7] : [30, 210, 14], sd = track.def.seed, r = Math.max(Math.abs(x), Math.abs(z)), a = smoothstep(th === 'cidade' ? 1500 : 610, th === 'cidade' ? 3600 : 2300, r), base = th === 'cidade' ? 24 : 30;
  let y = r < 700 ? -60 + smoothstep(600, 700, r) * (60 + base) : base + a * (amp[0] + amp[1] * ridged(x * 0.00095, z * 0.00095, sd, 6)) + amp[2] * fbm(x * 0.006, z * 0.006, sd + 4, 3);
  const sea = track.def.sea; if (sea && x > 560) { const c = (sea.z0 + sea.z1) / 2, w = (sea.z1 - sea.z0) / 2 + 40 + (x - 600) * 0.55; y += (sea.level - 40 - y) * (1 - smoothstep(w, w * 1.35 + 60, Math.abs(z - c))); }
  return y;
}
export interface TerrainUniforms { [k: string]: THREE.IUniform }

export class Terrain {
  group = new THREE.Group(); material: THREE.MeshStandardMaterial; uniforms: TerrainUniforms; private chunks: { m: THREE.Mesh; x: number; z: number; lod: number }[] = []; private idx: THREE.BufferAttribute[] = []; private res: { dispose(): void }[] = [];
  lodBias = 1;
  constructor(track: Track, noise: NoiseSet, look: WeatherLook, sunDir: THREE.Vector3, tracks: TireTracks, detailLevel: number) {
    const mask = new THREE.DataTexture(track.mask, V, V); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
    const half = new Uint16Array(V * V); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(track.lateral[i]);
    const lat = new THREE.DataTexture(half, V, V, THREE.RedFormat, THREE.HalfFloatType); lat.magFilter = lat.minFilter = THREE.LinearFilter; lat.needsUpdate = true;
    const bake = bakeLight(track, look.elev); this.res.push(mask, lat, bake);
    this.uniforms = {
      tMask: { value: mask }, tLat: { value: lat }, tBake: { value: bake }, tFine: { value: noise.fine }, tLump: { value: noise.lumps }, tTire: { value: tracks.rt.texture }, uTire: { value: new THREE.Vector4(0, 0, TireTracks.WORLD, 1 / tracks.size) },
      uSunW: { value: sunDir }, uSunC: { value: new THREE.Color(...look.sun).multiplyScalar(look.sunI) }, uSky: { value: new THREE.Color(...look.horizon) }, tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uRefl: { value: 0 }, uLake: { value: track.def.lake?.level ?? -999 }, uWet: { value: look.cover }, uRain: { value: look.wet ?? 0 }, uSea: { value: track.def.sea?.level ?? -999 },
    };
    this.material = this.makeMaterial(detailLevel, track.theme);
    // índices por LOD, compartilhados; a saia lateral esconde frestas entre níveis
    const W = CH + 1, total = W * W;
    for (const st of [1, 2, 4, 8]) {
      const ix: number[] = [], id = (a: number, b: number) => b * W + a;
      for (let b = 0; b < CH; b += st) for (let a = 0; a < CH; a += st) ix.push(id(a, b), id(a, b + st), id(a + st, b), id(a + st, b), id(a, b + st), id(a + st, b + st));
      for (let a = 0; a < CH; a += st) { const S = (k: number, e: number) => total + e * W + k; const e = [[id(a, 0), id(a + st, 0), S(a, 0), S(a + st, 0), 0], [id(a, CH), id(a + st, CH), S(a, 1), S(a + st, 1), 1], [id(0, a), id(0, a + st), S(a, 2), S(a + st, 2), 1], [id(CH, a), id(CH, a + st), S(a, 3), S(a + st, 3), 0]]; for (const [p, q, r, s, f] of e) f ? ix.push(p, r, q, q, r, s) : ix.push(p, q, r, q, s, r); }
      this.idx.push(new THREE.BufferAttribute(new Uint16Array(ix), 1));
    }
    const H = track.heights, at = (i: number, j: number) => H[Math.min(GRID, Math.max(0, j)) * V + Math.min(GRID, Math.max(0, i))];
    for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) {
      const p = new Float32Array((total + 4 * W) * 3), n = new Int8Array((total + 4 * W) * 4); let lo = 1e9, hi = -1e9;
      const put = (k: number, i: number, j: number, drop: number) => {
        const h = at(i, j), dx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL), l = 127 / Math.hypot(dx, dz, 1);
        p[k * 3] = i * CELL - HALF; p[k * 3 + 1] = h - drop; p[k * 3 + 2] = j * CELL - HALF; n[k * 4] = -dx * l; n[k * 4 + 1] = l; n[k * 4 + 2] = -dz * l; if (h < lo) lo = h; if (h > hi) hi = h;
      };
      const I = ci * CH, J = cj * CH; for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) put(b * W + a, I + a, J + b, 0);
      for (let a = 0; a < W; a++) { put(total + a, I + a, J, 2.5); put(total + W + a, I + a, J + CH, 2.5); put(total + 2 * W + a, I, J + a, 2.5); put(total + 3 * W + a, I + CH, J + a, 2.5); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); g.setIndex(this.idx[2]);
      const s = (CH * CELL) / 2, cx = I * CELL - HALF + s, cz = J * CELL - HALF + s; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), Math.hypot(s, s, (hi - lo) / 2 + 3));
      const m = new THREE.Mesh(g, this.material); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; this.group.add(m); this.chunks.push({ m, x: cx, z: cz, lod: 2 }); this.res.push(g);
    }
    this.group.add(this.farMountains(track, look));
  }
  update(cam: THREE.Vector3) {
    for (const c of this.chunks) { const d = Math.hypot(cam.x - c.x, cam.z - c.z) * this.lodBias, l = d < 105 ? 0 : d < 210 ? 1 : d < 400 ? 2 : 3; if (l !== c.lod) { c.lod = l; c.m.geometry.setIndex(this.idx[l]); } }
  }

  private makeMaterial(level: number, theme: Theme) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }), u = this.uniforms;
    m.defines = { ...m.defines, DETAIL: level, THEME: theme === 'neve' ? 0 : theme === 'cidade' ? 1 : 2 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; uniform sampler2D tMask, tLat, tBake, tFine, tLump, tTire, tRefl; uniform vec4 uTire; uniform vec3 uSunW, uSunC, uSky; uniform mat4 uReflM; uniform float uRefl, uLake, uWet, uRain, uSea;
        float gRough, gIce, gSnow, gCrev, gDist; vec3 gN;
        vec2 unp(vec4 t){ return t.xy*2.0-1.0; }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        // blocos em fiada: xy = inclinação da borda, z = junta (0) a face (1), w = sorteio do bloco
        vec4 blocks(vec2 p, vec2 size, float joint, float dist){ vec2 q = p/size; float row = floor(q.y); q.x += 0.5*mod(row,2.0); vec2 id = vec2(floor(q.x), row), f = fract(q)-0.5, e = 0.5-abs(f); float px = max(joint, dist*0.0016); vec2 k = smoothstep(vec2(0.0), px/size + 0.0001, e); float fade = 1.0-smoothstep(size.y*28.0, size.y*105.0, dist); return vec4(sign(f)*(1.0-smoothstep(vec2(0.0), 3.0*joint/size, e))*fade, mix(0.86, k.x*k.y, fade), mix(0.5, h2(id), fade)); }`)
        .replace('#include <map_fragment>', `
        { vec2 guv = ((vWP.xz + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)} + 0.5) / ${V.toFixed(1)}; gDist = length(vViewPosition);
          vec3 nG = normalize(cross(dFdx(vWP), dFdy(vWP))); if (nG.y < 0.0) nG = -nG;
          vec3 baseN = normalize(transformNormalByInverseViewMatrix(normalize(vNormal), viewMatrix));
          vec4 l1 = texture2D(tLump, vWP.xz*0.021), l2 = texture2D(tLump, vWP.xz*0.13+0.37), f1 = texture2D(tFine, vWP.xz*0.47);
          vec2 warp = (l2.xy-0.5)*0.9; vec4 w = texture2D(tMask, guv + warp*${(0.55 / WORLD_SIZE).toFixed(7)}); 
          #if THEME == 1
          w = smoothstep(0.36, 0.64, texture2D(tMask, guv));
          #else
          w = smoothstep(0.08, 0.92, w + (l2.b-0.5)*0.35*step(0.02, w)*step(w, vec4(0.98)));
          #endif
         
          float lat = texture2D(tLat, guv).r + warp.x*0.12, al = abs(lat); vec2 bk = texture2D(tBake, (vWP.xz + ${HALF.toFixed(1)})/${WORLD_SIZE.toFixed(1)}).rg;
          float pk = clamp(w.r,0.,1.), ic = clamp(w.g,0.,1.), as = clamp(w.b,0.,1.), di = clamp(w.a,0.,1.), pw = clamp(1.0-pk-ic-as-di,0.,1.), road = 1.0-pw;
          float near1 = 1.0 - smoothstep(25.0, 90.0, gDist);
          #if THEME == 0
          // neve fofa: ondulações largas, grão fino
          vec3 cPow = mix(vec3(0.80,0.855,0.93), vec3(0.93,0.95,0.975), l1.b*0.6+l2.b*0.5);
          // compactada: sulcos longitudinais polidos e placas mais escuras
          float rut = exp(-pow((al-0.95+l1.r*0.3-0.15)*2.1,2.0)) + exp(-pow((al-2.45+l1.g*0.4-0.2)*1.9,2.0))*0.7;
          float streak = texture2D(tFine, vec2(lat*0.33, dot(vWP.xz, vec2(0.012,0.017)))).b;
          vec3 cPack = mix(vec3(0.66,0.715,0.785), vec3(0.85,0.875,0.905), clamp(l2.b*0.75+streak*0.45-rut*0.42,0.,1.)); cPack = mix(cPack, vec3(0.43,0.40,0.37), smoothstep(0.62,0.80,l1.a*0.55+streak*0.5)*0.40*pk);
          vec4 cr = texture2D(tLump, vWP.xz*0.055+l1.xy*0.25); float crack = smoothstep(0.030,0.0,abs(cr.a-0.5))*0.8 + smoothstep(0.018,0.0,abs(texture2D(tLump, vWP.zx*0.17).a-0.48))*0.45;
          vec3 cIce = mix(vec3(0.075,0.17,0.235), vec3(0.23,0.40,0.485), l1.b*1.1-0.1) + crack*vec3(0.30,0.38,0.42) + smoothstep(0.55,0.9,l2.b)*0.10;
          vec3 cAs = mix(vec3(0.052,0.054,0.058), vec3(0.105,0.105,0.108), f1.a*0.6+l2.b*0.5); cAs = mix(cAs, vec3(0.62,0.66,0.71), smoothstep(0.50,0.72,l2.b*0.7+streak*0.45-rut*0.18));
          vec3 cDi = mix(vec3(0.085,0.058,0.040), vec3(0.20,0.145,0.10), f1.b*0.7+l2.b*0.4); cDi = mix(cDi, cPow*0.9, smoothstep(0.55,0.75,l2.b*0.75+f1.a*0.12-rut*0.2));
          // marcas de pneus dinâmicas
          vec2 td = abs(vWP.xz - uTire.xy)/(uTire.z*0.5); float tw = 1.0 - smoothstep(0.86,0.97,max(td.x,td.y)); vec2 tuv = vWP.xz/uTire.z; vec3 ti = texture2D(tTire, tuv).rgb*tw; float e = uTire.w*1.5;
          float hx = dot(texture2D(tTire, tuv+vec2(e,0)).rg - texture2D(tTire, tuv-vec2(e,0)).rg, vec2(-1.0,0.8))*tw, hz = dot(texture2D(tTire, tuv+vec2(0,e)).rg - texture2D(tTire, tuv-vec2(0,e)).rg, vec2(-1.0,0.8))*tw;
          float soft = pk*0.65+pw+di*0.6+as*0.12+ic*0.10;
          cPow = mix(cPow, vec3(0.60,0.67,0.76), ti.r*0.85); cPack = mix(cPack, vec3(0.50,0.56,0.64), ti.r*0.62+ti.b*0.25); cAs = mix(cAs, vec3(0.03), ti.b*0.9); cIce = mix(cIce, vec3(0.55,0.63,0.69), ti.b*0.65+ti.r*0.4);
          vec3 col = cPow*pw + cPack*pk + cIce*ic + cAs*as + cDi*di;
          float rk = smoothstep(0.80, 0.62, baseN.y + (l2.b-0.5)*0.32 + (l1.b-0.5)*0.24)*pw; vec4 r1 = texture2D(tLump, vWP.xy*vec2(0.06,0.11)+vWP.z*0.03);
          vec3 cRk = mix(vec3(0.075,0.078,0.085), vec3(0.25,0.24,0.235), r1.b*r1.b*1.5); cRk = mix(cRk, vec3(0.80,0.85,0.92), smoothstep(0.56,0.70,r1.a*0.5+l2.b*0.55)); col = mix(col, cRk, rk);
          gRough = 0.86*pw + mix(0.62,0.42,clamp(rut,0.,1.))*pk + (0.10+l2.b*0.12+crack*0.25+ti.b*0.4)*ic + (0.78-0.35*uWet*l2.b)*as + 0.92*di; gRough = mix(gRough, 0.85, rk); gRough = clamp(gRough + (f1.b-0.5)*0.18*road, 0.05, 1.0);
          vec2 nd = unp(l1)*0.55*pw + unp(l2)*(0.42*pw+0.24*pk+0.035*ic+0.18*as+0.4*di);
          #if DETAIL > 0
            nd += unp(f1)*near1*(0.30*pw+0.34*pk+0.03*ic+0.55*as+0.6*di); if (gDist < 14.0) nd += unp(texture2D(tFine, vWP.xz*2.3))*(1.0-smoothstep(5.0,14.0,gDist))*(0.22*pw+0.30*pk+0.4*as+0.4*di);
          #endif
          nd += unp(r1)*rk*1.4; nd.x -= (exp(-pow((lat-0.95)*2.6,2.))*(lat-0.95)+exp(-pow((lat+0.95)*2.6,2.))*(lat+0.95))*0.0;
          vec2 tn = vec2(hx,hz)*2.3*soft; gN = normalize(baseN + vec3(nd.x + tn.x, 0.0, nd.y + tn.y));
          gIce = ic; gSnow = clamp(pw*(1.0-rk) + pk*0.7, 0., 1.); gCrev = bk.g*(1.0-ti.r*0.28*soft);
          #else
          // marcas de pneus dinâmicas
          vec2 td = abs(vWP.xz - uTire.xy)/(uTire.z*0.5); float tw = 1.0 - smoothstep(0.86,0.97,max(td.x,td.y)); vec2 tuv = vWP.xz/uTire.z; vec3 ti = texture2D(tTire, tuv).rgb*tw; float e = uTire.w*1.5;
          float hx = dot(texture2D(tTire, tuv+vec2(e,0)).rg - texture2D(tTire, tuv-vec2(e,0)).rg, vec2(-1.0,0.8))*tw, hz = dot(texture2D(tTire, tuv+vec2(0,e)).rg - texture2D(tTire, tuv-vec2(0,e)).rg, vec2(-1.0,0.8))*tw;
          float rut = exp(-pow((al-0.95+l1.r*0.3-0.15)*2.1,2.0)) + exp(-pow((al-2.45+l1.g*0.4-0.2)*1.9,2.0))*0.7, crack = 0.0, soft; vec3 col; vec2 nd; vec4 r1 = texture2D(tLump, vWP.xy*vec2(0.06,0.11)+vWP.z*0.03); float rk;
          #endif
          #if THEME == 1
          // pk asfalto, ic calçada, as paralelepípedo, di saibro, pw grama
          soft = di*0.6 + pw*0.5; float tar = smoothstep(0.010,0.0,abs(texture2D(tLump, vWP.xz*0.033).a-0.5))*step(0.55,l1.b);
          vec3 cAs = mix(vec3(0.060,0.060,0.063), vec3(0.118,0.115,0.112), f1.a*0.55+l2.b*0.5); cAs *= 1.0 - 0.20*clamp(rut,0.,1.) - 0.45*tar; cAs = mix(cAs, vec3(0.44,0.43,0.40), (smoothstep(0.075,0.05,abs(al-0.16))*0.75)*smoothstep(0.25,0.5,f1.b+l2.b*0.4));
          vec4 sett = blocks(vWP.xz, vec2(0.21,0.15), 0.013, gDist), slab = blocks(vWP.zx, vec2(0.95,0.60), 0.010, gDist), wall = blocks(vec2(vWP.x+vWP.z, vWP.y), vec2(1.15,0.48), 0.022, gDist);
          vec3 cSe = mix(vec3(0.115,0.112,0.112), vec3(0.265,0.250,0.232), sett.w*0.75+l2.b*0.3)*mix(0.36,1.0,sett.z); cSe *= 0.86+0.28*l1.b;
          vec3 cSl = mix(vec3(0.27,0.255,0.225), vec3(0.42,0.395,0.350), slab.w*0.45+l2.b*0.55)*mix(0.52,1.0,slab.z); cSl *= 0.80+0.30*l1.b;
          float kerb = smoothstep(0.25,0.9,4.0*ic*(pk+as)); cSl = mix(cSl, vec3(0.40,0.385,0.355)*(0.85+0.3*l2.b), kerb); cAs *= 1.0-0.35*kerb; 
          vec3 cDi = mix(vec3(0.30,0.235,0.155), vec3(0.52,0.43,0.30), f1.b*0.5+l2.b*0.55);
          vec3 cGr = mix(vec3(0.040,0.075,0.016), vec3(0.115,0.150,0.040), f1.a*0.45+l2.b*0.35+l1.b*0.25); cGr = mix(cGr, vec3(0.20,0.165,0.085), smoothstep(0.60,0.80,l1.a*0.6+l2.a*0.4)*0.55);
          cAs = mix(cAs, vec3(0.022), ti.b*0.8); cSe = mix(cSe, cSe*0.35, ti.b*0.7); cSl = mix(cSl, cSl*0.4, ti.b*0.7); cDi = mix(cDi, cDi*0.62, ti.r*0.7); cGr = mix(cGr, vec3(0.13,0.095,0.055), ti.r*0.85);
          col = cAs*pk + cSl*ic + cSe*as + cDi*di + cGr*pw; rk = smoothstep(0.80,0.66,baseN.y)*(1.0-pk-as); vec3 cRk = mix(vec3(0.24,0.21,0.165), vec3(0.42,0.375,0.30), wall.w*0.6+r1.b*0.5)*mix(0.45,1.0,wall.z)*mix(0.55,1.0,smoothstep(12.8,15.5,vWP.y)); col = mix(col, cRk, rk);
          gRough = 0.80*pk + 0.82*ic + 0.70*as + 0.94*di + 0.93*pw; gRough = mix(gRough, 0.88, rk);
          { float pud = uRain*(pk+as+ic*0.8)*smoothstep(0.42,0.60,l1.b*0.6+l2.b*0.45); col *= 1.0 - uRain*(0.42*(pk+as+ic)+0.25*(di+pw)); gRough = mix(gRough, mix(0.42, 0.06, pud), uRain*(pk+as+ic)); nd = unp(l2)*(0.14*pk+0.10*ic+0.10*as+0.40*di+0.5*pw)*(1.0-pud*0.95); 
          #if DETAIL > 0
            nd += (unp(f1)*near1*(0.45*pk+0.25*ic+0.30*as+0.6*di+0.8*pw) + (gDist < 14.0 ? unp(texture2D(tFine, vWP.xz*2.3))*(1.0-smoothstep(5.0,14.0,gDist))*0.4 : vec2(0.0)))*(1.0-pud*0.95);
          #endif
          nd += (sett.xy*0.62*as*(1.0-uRain*0.3) + slab.yx*0.22*ic)*near1; }
          gRough = clamp(gRough + (f1.b-0.5)*0.16, 0.04, 1.0);
          #elif THEME == 2
          // pk areia batida, ic areia solta, as asfalto empoeirado, di cascalho, pw areia fofa
          soft = pk*0.6 + ic + pw + di*0.5 + as*0.08; vec2 wd = vec2(0.8,0.6); float wr = dot(vWP.xz, wd)*8.5 + (l2.r-0.5)*9.0 + (l1.g-0.5)*14.0, rip = sin(wr), rfade = 1.0-smoothstep(22.0,85.0,gDist), rzone = smoothstep(0.35,0.6,l1.a*0.7+l2.b*0.3);
          vec3 cSa = mix(vec3(0.50,0.300,0.135), vec3(0.74,0.490,0.250), l1.b*0.55+l2.b*0.45+rip*0.16*rfade*rzone); vec3 cPk = mix(vec3(0.215,0.142,0.083), vec3(0.415,0.280,0.165), clamp(l2.b*0.8+f1.b*0.25-rut*0.42,0.,1.));
          vec3 cAs = mix(vec3(0.075,0.070,0.064), vec3(0.150,0.137,0.120), f1.a*0.6+l2.b*0.5); cAs = mix(cAs, vec3(0.50,0.40,0.16), smoothstep(0.075,0.05,abs(al))*0.7); cAs = mix(cAs, cSa*0.85, smoothstep(0.50,0.72,l2.b*0.75+l1.a*0.35-rut*0.20)*0.85);
          vec3 cDi = mix(vec3(0.16,0.105,0.065), vec3(0.43,0.31,0.20), f1.b*0.8+l2.b*0.3);
          cSa = mix(cSa, vec3(0.36,0.24,0.135), ti.r*0.72); cPk = mix(cPk, vec3(0.27,0.185,0.108), ti.r*0.6+ti.b*0.25); cAs = mix(cAs, vec3(0.03), ti.b*0.85); cDi = mix(cDi, cDi*0.6, ti.r*0.6);
          col = cSa*(pw+ic) + cPk*pk + cAs*as + cDi*di;
          rk = smoothstep(0.79,0.62, baseN.y + (l2.b-0.5)*0.24)*(1.0-pk-as-di); float st = vWP.y + (l1.b-0.5)*5.0 + (r1.b-0.5)*2.2; vec4 bd = texture2D(tLump, vec2(st*0.052, 0.31)), bf = texture2D(tFine, vec2(st*0.11, 0.7));
          vec3 cRk = mix(vec3(0.34,0.145,0.080), vec3(0.62,0.345,0.200), bd.b*1.25-0.1); cRk = mix(cRk, vec3(0.70,0.50,0.35), smoothstep(0.62,0.72,bf.b)*0.55); cRk *= 0.62+0.60*r1.a; cRk = mix(cRk, cSa, smoothstep(0.60,0.74,r1.a*0.4+l2.b*0.6)*0.6); col = mix(col, cRk, rk);
          float shore = 1.0-smoothstep(uSea+0.25, uSea+1.1+l2.b*0.5, vWP.y); col = mix(col, mix(vec3(0.60,0.50,0.36), col, 0.5), 1.0-smoothstep(uSea+1.5, uSea+4.5, vWP.y)); col *= 1.0-0.52*shore;
          gRough = 0.95*(pw+ic) + 0.86*pk + 0.80*as + 0.93*di; gRough = clamp(gRough + (f1.b-0.5)*0.1, 0.3, 1.0); gRough = mix(gRough, 0.28, shore*0.8);
          nd = unp(l1)*0.22*pw + unp(l2)*(0.26*(pw+ic)+0.26*pk+0.14*as+0.42*di); nd += wd*cos(wr)*0.30*rfade*rzone*(pw+ic)*(1.0-ti.r);
          #if DETAIL > 0
            nd += unp(f1)*near1*(0.20*(pw+ic)+0.34*pk+0.5*as+0.75*di); if (gDist < 14.0) nd += unp(texture2D(tFine, vWP.xz*2.3))*(1.0-smoothstep(5.0,14.0,gDist))*(0.18*(pw+ic)+0.3*pk+0.35*as+0.5*di);
          #endif
          nd += (unp(r1)*1.5 + vec2(bd.x-0.5))*rk;
          #endif
          #if THEME != 0
          vec2 tn = vec2(hx,hz)*2.1*soft; gN = normalize(baseN + vec3(nd.x + tn.x, 0.0, nd.y + tn.y)); gIce = 0.0; gSnow = 0.0; gCrev = bk.g*(1.0-ti.r*0.28*soft);
          #endif

          float farSh = smoothstep(95.0, 125.0, gDist); col *= mix(vec3(1.0), mix(vec3(0.34,0.42,0.56), vec3(1.0), bk.r), farSh*(1.0-uWet*0.75));
          diffuseColor.rgb = col; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= gCrev; reflectedLight.indirectSpecular *= mix(gCrev*0.7, 1.0, gIce);
          { // espalhamento subsuperficial aproximado: luz que atravessa cristas e preenche a sombra com azul
            vec3 Vw = normalize(cameraPosition - vWP); float nl = dot(gN, uSunW), wrap = clamp((nl+0.45)/1.45,0.,1.) - clamp(nl,0.,1.); float back = pow(clamp(dot(-Vw, normalize(uSunW + gN*0.35)),0.,1.), 5.0);
            totalEmissiveRadiance += gSnow * uSunC * diffuseColor.rgb * (wrap*vec3(0.030,0.052,0.088) + back*vec3(0.050,0.060,0.066)*(1.0-uWet));
            totalEmissiveRadiance += gIce * uSunC * vec3(0.010,0.034,0.042) * (0.4+back*2.0);
            #if DETAIL > 0
              // cristais: brilhos pontuais dependentes do ângulo
              if (gDist < 30.0) { vec2 gp = vWP.xz*46.0; vec2 id = floor(gp); float r0 = fract(sin(dot(id, vec2(12.9898,78.233)))*43758.5453), r1b = fract(r0*91.7); vec3 mn = normalize(gN + (vec3(r0, fract(r0*37.1), r1b)-0.5)*1.5); float sp = pow(max(0.,dot(mn, normalize(uSunW+Vw))), 260.0)*step(0.72, r1b)*smoothstep(0.5,0.1,length(fract(gp)-0.5)); totalEmissiveRadiance += sp*uSunC*gSnow*1.6*(1.0-uWet)*(1.0-smoothstep(12.0,30.0,gDist)); }
            #endif
            // reflexo plano do lago
            if (uRefl > 0.0 && gIce > 0.02 && abs(vWP.y-uLake) < 0.35) { vec4 rp = uReflM * vec4(vWP,1.0); vec2 ruv = rp.xy/rp.w + gN.xz*0.055; float fr = 0.035+0.965*pow(1.0-max(0.,dot(gN,Vw)),5.0); vec3 rc = min(texture2D(tRefl, ruv).rgb, vec3(4.0)); float k = gIce*uRefl*(1.0-smoothstep(0.12,0.42,gRough)); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, rc*(fr*0.9+0.035), k); }
          }`);
    };
    return m;
  }

  /** Cordilheira além da área jogável. */
  private farMountains(track: Track, look: WeatherLook) {
    const th = track.theme, col = th === 'cidade' ? 'mix(vec3(0.075,0.095,0.045), vec3(0.27,0.235,0.18), smoothstep(0.44,0.58,b.a))' : 'mix(vec3(0.60,0.43,0.26), mix(vec3(0.30,0.15,0.09), vec3(0.55,0.33,0.20), b.a), rk)';
    const N = 110, S = 9000, g = new THREE.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2); const p = g.getAttribute('position') as THREE.BufferAttribute; 
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), z = p.getZ(i); const u = Math.max(Math.abs(x), Math.abs(z)) / (S / 2), k = 0.30 + 0.70 * u; x *= k; z *= k; p.setX(i, x); p.setZ(i, z); p.setY(i, farHeight(track, x, z)); }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 }); const t = this.uniforms.tLump;
    m.onBeforeCompile = (s) => { s.uniforms.tLump = t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D tLump; vec2 gd;').replace('#include <map_fragment>', `{ vec4 a = texture2D(tLump, vWP.xz*0.0021), b = texture2D(tLump, vec2(vWP.x+vWP.z, vWP.y*1.7)*0.0043); vec3 n = normalize(transformNormalByInverseViewMatrix(normalize(vNormal), viewMatrix)); gd = (a.xy-0.5)*1.5 + (b.xy-0.5)*0.9; float rk = smoothstep(0.87,0.70, n.y + (b.b-0.5)*0.5 + (a.b-0.5)*0.35); vec3 rock = mix(vec3(0.10,0.105,0.12), vec3(0.24,0.235,0.24), b.a); float fo = smoothstep(330.0,170.0, vWP.y + a.b*160.0)*smoothstep(0.35,0.55,a.a); vec3 c = mix(vec3(0.86,0.90,0.96), rock, rk); diffuseColor.rgb = ${th === 'neve' ? 'mix(c, vec3(0.085,0.11,0.115), fo*0.85)' : col}; }`).replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix*vec4(gd.x,0.0,gd.y,0.0)).xyz);'); };
    const me = new THREE.Mesh(g, m); me.receiveShadow = false; me.matrixAutoUpdate = false; me.frustumCulled = false; this.res.push(g, m); void look; return me;
  }
  dispose() { for (const r of this.res) r.dispose(); this.material.dispose(); }
}
