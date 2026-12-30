import * as THREE from 'three';
import { mulberry32 } from '../../shared/math';
import type { Track, Tree } from '../../shared/track';
import { canvas, canvasTex } from '../graphics/textures';

const CELL = 48;
/** Galho de pinheiro com agulhas e neve acumulada, pintado em canvas. */
function branchTexture(seed: number) {
  const W = 512, H = 256, [k, c] = canvas(W, H), r = mulberry32(seed); c.lineCap = 'round';
  const needles = (x: number, y: number, a: number, len: number, n: number, dark: number) => { for (let i = 0; i < n; i++) { const t = i / n, px = x + Math.cos(a) * len * t, py = y + Math.sin(a) * len * t, sd = i % 2 ? 1 : -1, b = a + sd * (0.75 + r() * 0.45), l = (15 + r() * 13) * (1 - t * 0.45), g = 34 + r() * 46 - dark * 16; c.strokeStyle = `rgb(${g * 0.42 | 0},${g | 0},${g * 0.60 | 0})`; c.lineWidth = 1.7 + r() * 1.3; c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + Math.cos(b) * l * 0.6, py + Math.sin(b) * l * 0.6, px + Math.cos(b - sd * 0.25) * l, py + Math.sin(b - sd * 0.25) * l + 2); c.stroke(); } };
  const main = (d: number) => { for (let i = 0; i < 17; i++) { const t = i / 17, x = 8 + t * 430, sd = i % 2 ? 1 : -1, len = (1 - t * 0.78) * (92 + r() * 34); needles(x, H / 2, sd * (0.80 - t * 0.25 + r() * 0.2), len, 46, d); } needles(4, H / 2, 0, 490, 170, d); };
  main(1); main(0); c.strokeStyle = '#33251a'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(400, H / 2); c.stroke();
  // neve sobre as agulhas
  c.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 260; i++) { const t = r(), sp = (1 - t * 0.8) * 86; const x = 10 + t * 480, y = H / 2 + (r() - 0.5) * 2 * sp, s = 5 + r() * 15; const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(236,242,250,${0.55 + r() * 0.4})`); g.addColorStop(1, 'rgba(226,236,248,0)'); c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2); }
  c.globalCompositeOperation = 'destination-over'; c.fillStyle = 'rgba(38,58,44,0.004)'; c.fillRect(0, 0, W, H); return canvasTex(k);
}
/** Pinheiro unitário (altura 1): verticilos de galhos em V, caídos pelo peso da neve. */
function pine(seed: number, whorls: number, per: number, seg: number) {
  const r = mulberry32(seed), p: number[] = [], n: number[] = [], uv: number[] = [], col: number[] = [], w: number[] = [], ix: number[] = [];
  const slim = 0.155 + (seed % 3) * 0.028;
  for (let i = 0; i < whorls; i++) {
    const t = (i + 0.3) / whorls, y = 0.10 + 0.87 * t ** 0.92, len = slim * (1 - t) ** 0.78 * (1.0 + (r() - 0.5) * 0.22) + 0.018, rot = r() * 6.28, m = Math.max(3, Math.round(per * (1 - t * 0.35)));
    for (let j = 0; j < m; j++) {
      const a = rot + (j / m) * 6.283 + (r() - 0.5) * 0.4, ca = Math.cos(a), sa = Math.sin(a), L = len * (0.82 + r() * 0.36), wd = L * 0.40 + 0.006, droop = 0.30 + (1 - t) * 0.42 + r() * 0.15, yy = y + (r() - 0.5) * 0.02;
      for (const sd of [-1, 1]) {
        const b = p.length / 3;
        for (let k = 0; k <= seg; k++) { const s = k / seg, x = L * s, dy = L * (0.16 * s - droop * s * s) , sh = 0.42 + 0.58 * s; for (const e of [0, 1]) { const o = sd * wd * e * (1 - s * 0.25), yd = -wd * e * 0.62; p.push(ca * x - sa * o, yy + dy + yd, sa * x + ca * o); const nx = ca * (0.55 + s * 0.5) - sa * sd * 0.35 * e, nz = sa * (0.55 + s * 0.5) + ca * sd * 0.35 * e, ny = 0.75, l = Math.hypot(nx, ny, nz); n.push(nx / l, ny / l, nz / l); uv.push(0.01 + s * 0.98, 0.5 + sd * e * 0.48); const ao = sh * (0.72 + 0.28 * t); col.push(ao, ao, ao); w.push(s * y); } }
        for (let k = 0; k < seg; k++) { const q = b + k * 2; if (sd > 0) ix.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); else ix.push(q, q + 2, q + 1, q + 2, q + 3, q + 1); }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); g.setIndex(ix); return g;
}

/** Tufo de folhas largas; `h` é o matiz. */
function leafTexture(seed: number, h: number) {
  const W = 256, [k, c] = canvas(W, W), r = mulberry32(seed);
  for (let i = 0; i < 520; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 104 * (0.80 + 0.20 * Math.sin(a * 5 + seed)), x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, L = 13 + (i / 520) * 24 + r() * 8; c.save(); c.translate(x, y); c.rotate(r() * 6.283); c.fillStyle = `hsl(${h + r() * 16} ${30 + r() * 14}% ${L * 1.12}%)`; c.beginPath(); c.ellipse(0, 0, 9 + r() * 5, 4 + r() * 3, 0, 0, 6.3); c.fill(); c.restore(); }
  c.globalCompositeOperation = 'destination-over'; c.fillStyle = 'rgba(40,60,25,0.004)'; c.fillRect(0, 0, W, W); return canvasTex(k);
}
/** Folha de tamareira: nervura central e folíolos. */
function frondTexture(seed: number) {
  const W = 512, H = 256, [k, c] = canvas(W, H), r = mulberry32(seed); c.lineCap = 'round';
  for (let i = 0; i < 150; i++) { const t = (i >> 1) / 75, sd = i % 2 ? 1 : -1, x = 14 + t * 470, l = 104 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.6, a = 0.95 - t * 0.55 + (r() - 0.5) * 0.12; c.strokeStyle = `hsl(${72 + r() * 18} ${26 + r() * 14}% ${17 + r() * 17}%)`; c.lineWidth = 4.2; c.beginPath(); c.moveTo(x, H / 2); c.quadraticCurveTo(x + Math.cos(a) * l * 0.55, H / 2 + sd * Math.sin(a) * l * 0.62, x + Math.cos(a) * l, H / 2 + sd * Math.sin(a) * l); c.stroke(); }
  c.strokeStyle = '#7d6a3c'; c.lineWidth = 7; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(500, H / 2); c.stroke(); c.globalCompositeOperation = 'destination-over'; c.fillStyle = 'rgba(70,72,36,0.004)'; c.fillRect(0, 0, W, H); return canvasTex(k);
}
type Bag = { p: number[]; n: number[]; uv: number[]; col: number[]; w: number[]; ix: number[] };
const bag = (): Bag => ({ p: [], n: [], uv: [], col: [], w: [], ix: [] });
const toGeo = (b: Bag) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(b.w, 1)); g.setIndex(b.ix); return g; };
/** Copa de tufos sobre lóbulos (x, y, z, raio horizontal, raio vertical), com normais voltadas para fora. */
function crown(seed: number, lobes: number[][], count: number, size: number) {
  const r = mulberry32(seed), b = bag(), N = new THREE.Vector3(), U = new THREE.Vector3(), W = new THREE.Vector3(), total = lobes.reduce((a, l) => a + l[3] * l[3], 0); let lo = 9, hi = 0; for (const l of lobes) { lo = Math.min(lo, l[1] - l[4]); hi = Math.max(hi, l[1] + l[4]); }
  for (const [lx, ly, lz, rx, ry] of lobes) { const m = Math.max(4, Math.round((count * rx * rx) / total)); for (let i = 0; i < m; i++) {
    const y = 1 - (2 * (i + 0.5)) / m, a = i * 2.39996 + seed, q = Math.sqrt(1 - y * y), k = 0.80 + r() * 0.2; N.set(Math.cos(a) * q, y, Math.sin(a) * q); const cx = lx + N.x * rx * k, cy = ly + N.y * ry * k, cz = lz + N.z * rx * k, s = size * (0.8 + r() * 0.45);
    U.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(N).normalize(); W.crossVectors(N, U).normalize(); const q0 = b.p.length / 3, sh = 0.45 + 0.55 * Math.min(1, Math.max(0, ((cy - lo) / (hi - lo)) * 0.9 + 0.15));
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.p.push(cx + (U.x * u + W.x * v) * s, cy + (U.y * u + W.y * v) * s, cz + (U.z * u + W.z * v) * s); const nx = N.x + U.x * u * 0.35 + W.x * v * 0.35, ny = N.y + 0.25 + U.y * u * 0.35 + W.y * v * 0.35, nz = N.z + U.z * u * 0.35 + W.z * v * 0.35, l = Math.hypot(nx, ny, nz); b.n.push(nx / l, ny / l, nz / l); b.uv.push((u + 1) / 2, (v + 1) / 2); b.col.push(sh, sh, sh); b.w.push(cy * 0.8); }
    b.ix.push(q0, q0 + 1, q0 + 2, q0, q0 + 2, q0 + 3); } }
  return toGeo(b);
}
function palm(seed: number, fronds: number, seg: number) {
  const r = mulberry32(seed), b = bag();
  for (let i = 0; i < fronds; i++) { const up = 1 - i / fronds, a = i * 2.39996 + r() * 0.3, ca = Math.cos(a), sa = Math.sin(a), L = 0.30 + r() * 0.07, rise = 0.10 + up * 0.75, fall = 0.55 + (1 - up) * 0.75, wd = 0.062;
    for (const sd of [-1, 1]) { const q0 = b.p.length / 3; for (let k = 0; k <= seg; k++) { const s = k / seg, x = L * s * (1 - 0.18 * s), y = 0.80 + L * (rise * s - fall * s * s); for (const e of [0, 1]) { const o = sd * wd * e; b.p.push(ca * x - sa * o, y - wd * e * 0.35, sa * x + ca * o); const nx = ca * 0.35 * s - sa * sd * 0.3 * e, nz = sa * 0.35 * s + ca * sd * 0.3 * e, l = Math.hypot(nx, 1, nz); b.n.push(nx / l, 1 / l, nz / l); b.uv.push(0.01 + s * 0.97, 0.5 + sd * e * 0.48); const c = (0.55 + 0.45 * s) * (0.6 + 0.4 * up); b.col.push(c, c, c); b.w.push(s * 1.6); } }
      for (let k = 0; k < seg; k++) { const q = q0 + k * 2; if (sd > 0) b.ix.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); else b.ix.push(q, q + 2, q + 1, q + 2, q + 3, q + 1); } } }
  return toGeo(b);
}
/** Espécies por cenário: malhas de perto e de longe, tronco, textura e meia largura do impostor. */
function species(track: Track) {
  const near: THREE.BufferGeometry[] = [], mid: THREE.BufferGeometry[] = [];
  if (track.theme === 'neve') { for (let k = 0; k < 3; k++) { near.push(pine(11 + k, 15, 8, 2)); mid.push(pine(11 + k, 8, 5, 1)); } return { near, mid, tex: branchTexture(5), half: 0.25, trunk: new THREE.CylinderGeometry(0.004, 0.017, 0.93, 7, 1).translate(0, 0.46, 0), bark: 0x3a2c22, glow: 'vec3(0.55,0.48,0.26)' }; }
  if (track.theme === 'deserto') { for (let k = 0; k < 3; k++) { near.push(palm(31 + k, 26, 5)); mid.push(palm(31 + k, 14, 2)); } return { near, mid, tex: frondTexture(8), half: 0.38, trunk: new THREE.CylinderGeometry(0.017, 0.026, 0.86, 9, 6).translate(0, 0.39, 0), bark: 0x6b543a, glow: 'vec3(0.40,0.36,0.14)' }; }
  const roma = track.def.city === 'roma';
  for (let k = 0; k < 3; k++) {
    const r = mulberry32(60 + k), L: number[][] = [];
    if (!roma) { L.push([0, 0.66, 0, 0.23, 0.27]); for (let i = 0; i < 6; i++) { const a = i * 1.047 + r(); L.push([Math.cos(a) * 0.17, 0.52 + r() * 0.26, Math.sin(a) * 0.17, 0.13 + r() * 0.04, 0.13]); } } // plátano
    else if (k < 2) { L.push([0, 0.88, 0, 0.25, 0.09]); for (let i = 0; i < 7; i++) { const a = i * 0.898 + r(); L.push([Math.cos(a) * 0.23, 0.84 + r() * 0.05, Math.sin(a) * 0.23, 0.13 + r() * 0.03, 0.065]); } } // pinheiro-manso
    else for (let i = 0; i < 8; i++) { const t = i / 7; L.push([0, 0.12 + t * 0.78, 0, 0.082 * Math.sin(Math.PI * (0.22 + t * 0.70)) + 0.012, 0.085]); } // cipreste
    const slim = roma && k === 2; near.push(crown(80 + k, L, slim ? 300 : 340, slim ? 0.036 : 0.062)); mid.push(crown(80 + k, L, slim ? 90 : 110, slim ? 0.062 : 0.108));
  }
  return { near, mid, tex: leafTexture(9, roma ? 88 : 78), half: 0.42, trunk: roma ? new THREE.CylinderGeometry(0.011, 0.024, 0.86, 8, 1).translate(0, 0.41, 0) : new THREE.CylinderGeometry(0.012, 0.024, 0.66, 8, 1).translate(0, 0.31, 0), bark: roma ? 0x5d4433 : 0x77705f, glow: 'vec3(0.42,0.52,0.12)' };
}

/** Floresta instanciada: 2 malhas por proximidade e impostores renderizados no carregamento. */
export class Vegetation {
  group = new THREE.Group(); time = { value: 0 }; wind = { value: 0.3 }; near = 60; mid = 150; far = 900; density = 1; drawn = 0; private half = 0.25;
  private cells = new Map<number, Tree[]>(); private n0: THREE.InstancedMesh[] = []; private n1: THREE.InstancedMesh[] = []; private trunk: THREE.InstancedMesh; private imp: THREE.InstancedMesh; private last = new THREE.Vector3(1e9); private lastDir = new THREE.Vector3(); private res: { dispose(): void }[] = [];
  constructor(renderer: THREE.WebGLRenderer, track: Track, sunDir: THREE.Vector3, scene: THREE.Scene) {
    for (const t of track.trees) { const k = Math.floor(t.x / CELL + 100) * 1000 + Math.floor(t.z / CELL + 100); let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); l.push(t); }
    const sp = species(track), tex = sp.tex; this.half = sp.half; tex.minFilter = THREE.LinearMipmapLinearFilter;
    const leaf = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.86, envMapIntensity: 0.75 });
    leaf.onBeforeCompile = (s) => {
      s.uniforms.uT = this.time; s.uniforms.uWi = this.wind; s.uniforms.uSunV = { value: sunDir };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aW; uniform float uT, uWi; varying vec3 vLN; varying float vHt; varying vec3 vWq;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 ip = vec3(instanceMatrix[3]); float gust = sin(uT*0.7+ip.x*0.05)*0.5+0.5; transformed.xz += vec2(sin(uT*1.7+ip.x+position.y*3.0), cos(uT*1.3+ip.z))*aW*0.010*uWi*(0.4+gust) + vec2(0.012,0.006)*position.y*position.y*uWi*gust; transformed.y += sin(uT*3.1+position.x*30.0+ip.z)*aW*0.0028*uWi; vHt = position.y; vWq = (modelMatrix*instanceMatrix*vec4(transformed,1.0)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunV; varying float vHt; varying vec3 vWq;')
        // compensa a perda de cobertura do alfa nos mips
        .replace('#include <alphatest_fragment>', '{ vec2 q = vMapUv*vec2(512.0,256.0); float ml = max(0.0, 0.5*log2(max(dot(dFdx(q),dFdx(q)), dot(dFdy(q),dFdy(q))))); diffuseColor.a *= 1.0 + ml*0.30; }\n#include <alphatest_fragment>')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n { vec3 V = normalize(vWq-cameraPosition); float b = pow(max(0.0,dot(V,uSunV)),4.0); totalEmissiveRadiance += diffuseColor.rgb*b*'+sp.glow+'*(0.4+vHt); }');
    };
    const bark = new THREE.MeshStandardMaterial({ color: sp.bark, roughness: 0.95 }); this.res.push(tex, leaf, bark);
    const A = new Float32Array(16 * 400); void A;
    for (let k = 0; k < 3; k++) { const a = sp.near[k], b = sp.mid[k], m0 = new THREE.InstancedMesh(a, leaf, 700), m1 = new THREE.InstancedMesh(b, leaf, 1600); m0.castShadow = true; m1.castShadow = true; for (const m of [m0, m1]) { m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); this.res.push(m.geometry, m); } this.n0.push(m0); this.n1.push(m1); }
    const tg = sp.trunk; this.trunk = new THREE.InstancedMesh(tg, bark, 4800); this.trunk.castShadow = true; this.trunk.receiveShadow = true; this.trunk.frustumCulled = false; this.group.add(this.trunk); this.res.push(tg, this.trunk);
    this.imp = this.impostors(renderer, scene, sunDir, track.trees.length); this.group.add(this.imp);
  }
  /** Renderiza as três variantes para um atlas usado à distância. */
  private impostors(r: THREE.WebGLRenderer, main: THREE.Scene, sunDir: THREE.Vector3, max: number) {
    const S = 256, rt = new THREE.WebGLRenderTarget(S * 3, S * 2, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-this.half, this.half, 1, 0, -5, 5); sc.environment = main.environment; sc.environmentIntensity = main.environmentIntensity;
    const sun = main.children.find((c: any) => c.isSunLight) as any, dl = new THREE.DirectionalLight(sun.color, sun.intensity); dl.position.copy(sunDir); sc.add(dl);
    const old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), ac = r.autoClear; r.setClearColor(0x2a3a36, 0); r.setRenderTarget(rt); r.clear(); r.autoClear = false; const sm = r.shadowMap.enabled; r.shadowMap.enabled = false;
    for (let k = 0; k < 3; k++) for (let v = 0; v < 2; v++) { const a = new THREE.InstancedMesh(this.n0[k].geometry, this.n0[k].material as THREE.Material, 1), b = new THREE.InstancedMesh(this.trunk.geometry, this.trunk.material as THREE.Material, 1), M = new THREE.Matrix4(); a.setMatrixAt(0, M); b.setMatrixAt(0, M); a.frustumCulled = b.frustumCulled = false; sc.add(a, b); const ang = v ? Math.PI / 2 : 0; cam.position.set(Math.sin(ang), 0, Math.cos(ang)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); rt.viewport.set(k * S, v * S, S, S); r.setRenderTarget(rt); r.render(sc, cam); sc.remove(a, b); a.dispose(); b.dispose(); }
    rt.viewport.set(0, 0, S * 3, S * 2); r.setRenderTarget(old); r.setClearColor(cc, ca); r.autoClear = ac; r.shadowMap.enabled = sm; this.res.push(rt, dl);
    const g = new THREE.PlaneGeometry(this.half * 2, 1); g.translate(0, 0.5, 0); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    // já iluminado na captura: basta neblina
    const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tI: { value: null } }]), fog: true, side: THREE.DoubleSide,
      vertexShader: `attribute float aK; varying vec2 vU; varying float vF; #include <fog_pars_vertex>
void main(){ vec3 c = vec3(instanceMatrix[3]); float h = instanceMatrix[1][1]; vec3 d = cameraPosition - c; d.y = 0.0; d = normalize(d); vec3 rt = vec3(d.z,0.0,-d.x); vec3 wp = c + rt*position.x*h*1.0 + vec3(0.0,position.y*h,0.0); float k = mod(aK,3.0); vU = (vec2(uv.x, uv.y) + vec2(k, step(3.0,aK)))/vec2(3.0,2.0); vec4 mvPosition = viewMatrix*vec4(wp,1.0); gl_Position = projectionMatrix*mvPosition; #include <fog_vertex>
}`.replace(/ #include/g, '\n#include'),
      fragmentShader: `uniform sampler2D tI; varying vec2 vU; #include <common>
#include <fog_pars_fragment>
void main(){ vec4 t = texture2D(tI, vU); if (t.a < 0.42) discard; gl_FragColor = vec4(t.rgb/max(t.a,0.5)*0.92, 1.0);
#include <fog_fragment>
}`.replace(/ #include/g, '\n#include') });
    m.uniforms.tI.value = rt.texture; const im = new THREE.InstancedMesh(g, m, max); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.res.push(g, m, im); return im;
  }
  update(cam: THREE.PerspectiveCamera, fr: THREE.Frustum, dt: number, force = false) {
    this.time.value += dt; const p = cam.position, dir = cam.getWorldDirection(new THREE.Vector3()); if (!force && p.distanceToSquared(this.last) < 4 && dir.dot(this.lastDir) > 0.9995) return; this.last.copy(p); this.lastDir.copy(dir);
    const M = new THREE.Matrix4(), c0 = [0, 0, 0], c1 = [0, 0, 0], sp = new THREE.Sphere(); let ct = 0, ci = 0; const aK = this.imp.geometry.getAttribute('aK') as THREE.InstancedBufferAttribute, N2 = this.near ** 2, M2 = this.mid ** 2, F2 = this.far ** 2, imA = this.imp.instanceMatrix.array as Float32Array;
    for (const l of this.cells.values()) {
      const f = l[0], cx = (Math.floor(f.x / CELL) + 0.5) * CELL, cz = (Math.floor(f.z / CELL) + 0.5) * CELL, dc = Math.hypot(cx - p.x, cz - p.z); if (dc > this.far + CELL) continue; sp.center.set(cx, f.y + 8, cz); sp.radius = 46; const vis = fr.intersectsSphere(sp); if (!vis && dc > this.near + CELL) continue;
      for (const t of l) {
        if (this.density < 1 && !t.solid && (t.rot * 1000) % 1 > this.density) continue; const d2 = (t.x - p.x) ** 2 + (t.z - p.z) ** 2;
        if (d2 < M2) { const c = Math.cos(t.rot), s = Math.sin(t.rot), h = t.h; M.set(c * h, 0, s * h, t.x, 0, h, 0, t.y, -s * h, 0, c * h, t.z, 0, 0, 0, 1); const k = t.kind; if (d2 < N2 && c0[k] < 700) this.n0[k].setMatrixAt(c0[k]++, M); else if (vis && c1[k] < 1600) this.n1[k].setMatrixAt(c1[k]++, M); else continue; if (ct < 4800) this.trunk.setMatrixAt(ct++, M); }
        else if (vis && d2 < F2) { const o = ci * 16; imA[o] = t.h; imA[o + 5] = t.h; imA[o + 10] = t.h; imA[o + 12] = t.x; imA[o + 13] = t.y - 0.1; imA[o + 14] = t.z; imA[o + 15] = 1; aK.array[ci++] = t.kind + (t.rot > 3.14 ? 3 : 0); }
      }
    }
    for (let k = 0; k < 3; k++) { for (const [m, c] of [[this.n0[k], c0[k]], [this.n1[k], c1[k]]] as const) { m.count = c; m.visible = c > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true; } }
    this.trunk.count = ct; this.trunk.instanceMatrix.clearUpdateRanges(); this.trunk.instanceMatrix.addUpdateRange(0, ct * 16); this.trunk.instanceMatrix.needsUpdate = true; this.imp.count = ci; this.imp.visible = ci > 0; this.imp.instanceMatrix.clearUpdateRanges(); this.imp.instanceMatrix.addUpdateRange(0, ci * 16); this.imp.instanceMatrix.needsUpdate = true; aK.clearUpdateRanges(); aK.addUpdateRange(0, ci); aK.needsUpdate = true; this.drawn = ct + ci;
  }
  setShadows(mid: boolean) { this.n1.forEach((m) => (m.castShadow = mid)); }
  dispose() { for (const r of this.res) r.dispose(); }
}
