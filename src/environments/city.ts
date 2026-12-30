import * as THREE from 'three';
import { mulberry32 } from '../../shared/math';
import { BUILDINGS } from '../../shared/landmarks';
import type { Track } from '../../shared/track';
import { canvas, canvasTex, normalFromHeight, type NoiseSet } from '../graphics/textures';
import { MeshKit, type Look } from '../vehicles/meshKit';
import { buildLandmark, LandmarkArt } from './landmarks';
import type { Props } from './props';

const STONE: Look = { color: 0xcfc2a6, rough: 0.85 }, GOLD: Look = { color: 0xd9a63a, metal: 1, rough: 0.28 }, IRON: Look = { color: 0x1c2422, metal: 0.5, rough: 0.5 };

/** Pinta uma fachada inteira em três telas: cor, altura (relevo) e janelas acesas. */
function facade(city: 'paris' | 'roma', w: number, h: number, seed: number) {
  const W = 1024, H = 1024, r = mulberry32(seed), [ca, a] = canvas(W, H), [cb, b] = canvas(W, H), [cc, c] = canvas(W, H), sx = W / w, sy = H / h, paris = city === 'paris';
  const box = (x: number, y: number, bw: number, bh: number, col: string, lv: number, lit = '') => { const X = x * sx, Y = H - (y + bh) * sy; a.fillStyle = col; a.fillRect(X, Y, bw * sx, bh * sy); b.fillStyle = `rgb(${lv},${lv},${lv})`; b.fillRect(X, Y, bw * sx, bh * sy); c.fillStyle = lit || '#000'; c.fillRect(X, Y, bw * sx, bh * sy); };
  box(0, 0, w, h, paris ? '#cdbf9f' : '#e2c9a0', 150);
  for (let i = 0; i < 900; i++) { a.fillStyle = `rgba(${r() < 0.5 ? '70,58,40' : '255,246,225'},${0.02 + r() * 0.045})`; const s = 20 + r() * 130; a.fillRect(r() * W - s / 2, r() * H - s, s * 0.5, s * 1.6); }
  if (paris) for (let y = 0; y < h; y += 0.42) { a.fillStyle = 'rgba(80,66,44,0.16)'; a.fillRect(0, H - y * sy, W, 1.4); }
  const f0 = paris ? 4.1 : 4.3, n = Math.round((h - f0) / (paris ? 3.15 : 3.4)), fh = (h - f0) / n, bays = Math.round(w / (paris ? 2.5 : 3.1)), bw = w / bays, shops = ['#3b1d18', '#1d3328', '#1b2536', '#4a3a22', '#2a2a2c'], warm = () => (r() < 0.34 ? `rgb(${190 + r() * 60 | 0},${130 + r() * 50 | 0},${60 + r() * 40 | 0})` : '');
  // térreo: vitrines em Paris, portais em arco em Roma
  for (let i = 0; i < bays; i++) {
    const x = i * bw; if (paris) { const col = shops[Math.floor((i / 2 + seed) % shops.length)]; box(x + 0.10, 0, bw - 0.20, 3.55, col, 120); box(x + 0.28, 0.55, bw - 0.56, 2.15, '#20262b', 60, r() < 0.7 ? 'rgb(235,180,105)' : ''); box(x + 0.10, 2.85, bw - 0.2, 0.55, col, 170); a.fillStyle = '#d8c48c'; a.font = `700 ${0.34 * sy}px Georgia`; a.textAlign = 'center'; if (i % 2 === 0) a.fillText(['BOULANGERIE', 'CAFÉ', 'LIBRAIRIE', 'FLEURISTE', 'BISTROT'][Math.floor(r() * 5)], (x + bw / 2) * sx, H - 2.98 * sy, (bw - 0.4) * sx); }
    else { const arch = i % 2 === 0, dw = arch ? 1.9 : 1.2; box(x + (bw - dw) / 2 - 0.18, 0, dw + 0.36, 3.35, '#b7a88c', 185); box(x + (bw - dw) / 2, 0, dw, 3.05, arch ? '#33231a' : '#1f2426', 50, r() < 0.4 ? 'rgb(225,150,80)' : ''); }
  }
  box(0, f0 - 0.42, w, 0.34, paris ? '#dccfb2' : '#cdbb9a', 235);
  for (let f = 0; f < n; f++) for (let i = 0; i < bays; i++) {
    const x = i * bw + bw / 2, y = f0 + f * fh, ww = paris ? 1.05 : 1.0, wh = paris ? (f === n - 1 ? 1.75 : 2.15) : 1.75, y0 = y + (paris ? 0.28 : 0.75), l = warm();
    box(x - ww / 2 - 0.16, y0 - 0.08, ww + 0.32, wh + 0.28, paris ? '#ddd1b6' : '#d9cbb0', 205); box(x - ww / 2, y0, ww, wh, '#262d33', 40, l); a.fillStyle = 'rgba(150,175,195,0.20)'; a.fillRect((x - ww / 2) * sx, H - (y0 + wh) * sy, ww * sx, wh * 0.42 * sy);
    for (const k of [-0.5, 0, 0.5]) box(x + k * ww - 0.035, y0, 0.07, wh, '#e6dfd0', 90); box(x - ww / 2, y0 + wh * 0.62, ww, 0.06, '#e6dfd0', 90);
    if (paris) { box(x - ww / 2 - 0.22, y0 + wh + 0.18, ww + 0.44, 0.14, '#e2d6bb', 240); const long = f === 0 || f === n - 1, x0 = long ? i * bw : x - 0.75, x1 = long ? bw : 1.5; box(x0, y0 - 0.14, x1, 0.13, '#b6a98c', 250); for (let q = 0; q <= x1 / 0.13; q++) box(x0 + q * 0.13, y0, 0.03, 0.82, '#1b1c1e', 235); box(x0, y0 + 0.82, x1, 0.06, '#1b1c1e', 250); }
    else { const g = ['#3f5a3c', '#4d6147', '#5b3d2a'][seed % 3]; for (const sd of [-1, 1]) { const xs = sd > 0 ? x + ww / 2 + 0.05 : x - ww / 2 - 0.55; box(xs, y0, 0.5, wh, g, 215); a.fillStyle = 'rgba(0,0,0,0.28)'; for (let q = 0; q < wh; q += 0.11) a.fillRect(xs * sx, H - (y0 + q) * sy, 0.5 * sx, 1.6); } box(x - ww / 2 - 0.2, y0 - 0.16, ww + 0.4, 0.14, '#cfc0a2', 245); }
  }
  for (let f = 1; f < n; f++) box(0, f0 + f * fh - 0.05, w, 0.14, paris ? '#d8ccb0' : '#d2bf9c', 215); box(0, h - 0.5, w, 0.5, paris ? '#dfd4ba' : '#d7c6a6', 240);
  const g = a.createLinearGradient(0, H - 260, 0, H); g.addColorStop(0, 'rgba(40,34,26,0)'); g.addColorStop(1, 'rgba(40,34,26,0.35)'); a.fillStyle = g; a.fillRect(0, H - 260, W, 260);
  // canto superior esquerdo: branco liso para telhado e embasamento
  a.fillStyle = '#fff'; a.fillRect(0, 0, 10, 10); b.fillStyle = '#888'; b.fillRect(0, 0, 14, 14); c.fillStyle = '#000'; c.fillRect(0, 0, 12, 12);
  return { map: canvasTex(ca), normal: normalFromHeight(cb, 1.7), lit: canvasTex(cc) };
}

/** Tudo o que é próprio de cada lugar: prédios, rio, pontes, postes, placas e monumentos. */
export class City {
  group = new THREE.Group(); private time = { value: 0 }; private res: { dispose(): void }[] = [];
  constructor(track: Track, props: Props, noise: NoiseSet, night: boolean) {
    if (track.theme === 'neve') return;
    if (track.buildings.length) this.buildings(track, props, night); if (track.def.river) { this.water(track, noise); this.bridges(track, props); }
    this.street(track, props, night); this.signs(track, props);
    const art = new LandmarkArt(noise, night, props.mat); this.res.push(art);
    for (const l of track.landmarks) { const o = buildLandmark(l, art); o.position.set(l.x, l.y, l.z); o.rotation.y = l.yaw; o.scale.setScalar(l.s); o.updateMatrixWorld(true); this.group.add(o); }
  }
  private buildings(track: Track, props: Props, night: boolean) {
    const city = track.def.city!, set = BUILDINGS[city], paris = city === 'paris', walls = paris ? [0xffffff, 0xf4ead8, 0xfff6e6, 0xe8dfd0] : [0xffd9a0, 0xf2a873, 0xffe9c4, 0xe8b78a, 0xf6cfa8, 0xdb9468], co = new THREE.Color();
    set.forEach(([w, d, h], k) => {
      const t = facade(city, w, h, 3 + k), m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true, roughness: 0.82, emissive: 0xffffff, emissiveMap: t.lit, emissiveIntensity: night ? 0.85 : 0 }); this.res.push(t.map, t.normal, t.lit, m);
      const g = new MeshKit(), P: [number, number] = [0.003, 0.997], quad = (a: number[], b: number[], c: number[], e: number[], l: Look, uv: [number, number][] = [P, P, P, P]) => { const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v = new THREE.Vector3(e[0] - a[0], e[1] - a[1], e[2] - a[2]), n = u.cross(v).normalize().toArray(); g.tri(a, b, c, n, n, n, uv[0], uv[1], uv[2], l); g.tri(a, c, e, n, n, n, uv[0], uv[2], uv[3], l); };
      const X = w / 2, Z = d / 2, W: Look = { color: 0xffffff }, f = d / w, side = (a: number[], b: number[], u1: number) => quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], W, [[0, 0], [u1, 0], [u1, 0.988], [0, 0.988]]);
      side([-X, Z], [X, Z], 1); side([X, -Z], [-X, -Z], 1); side([X, Z], [X, -Z], f); side([-X, -Z], [-X, Z], f);
      const ring = (y0: number, x0: number, z0: number, y1: number, x1: number, z1: number, l: Look) => { quad([-x0, y0, z0], [x0, y0, z0], [x1, y1, z1], [-x1, y1, z1], l); quad([x0, y0, -z0], [-x0, y0, -z0], [-x1, y1, -z1], [x1, y1, -z1], l); quad([x0, y0, z0], [x0, y0, -z0], [x1, y1, -z1], [x1, y1, z1], l); quad([-x0, y0, -z0], [-x0, y0, z0], [-x1, y1, z1], [-x1, y1, -z1], l); }, cap = (y: number, x: number, z: number, l: Look) => quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], l);
      ring(-4, X + 0.05, Z + 0.05, 0.35, X + 0.05, Z + 0.05, { color: 0x8f8671 });
      if (paris) { // mansarda de zinco com lucarnas
        const zinc: Look = { color: 0x5d676e }, top: Look = { color: 0x79838a }, cor: Look = { color: 0xd6caad }; ring(h - 0.35, X + 0.35, Z + 0.35, h, X + 0.45, Z + 0.45, cor); cap(h, X + 0.45, Z + 0.45, cor); ring(h, X, Z, h + 3.4, X - 1.1, Z - 1.1, zinc); ring(h + 3.4, X - 1.1, Z - 1.1, h + 4.5, X - 3.2, Z - 3.2, top); cap(h + 4.5, X - 3.2, Z - 3.2, top);
        const nb = Math.round(w / 3.6); for (let i = 0; i < nb; i++) for (const s of [1, -1]) { const x = -X + (w / nb) * (i + 0.5), bx = new THREE.BoxGeometry(1.25, 1.9, 1.3), pane = new THREE.BoxGeometry(0.85, 1.35, 0.1); for (const q of [bx, pane]) { const u = q.getAttribute('uv') as THREE.BufferAttribute; for (let j = 0; j < u.count; j++) u.setXY(j, ...P); } g.add(bx, { color: 0xc9bea4 }, [x, h + 1.15, s * (Z - 0.62)]); g.add(pane, { color: 0x1e2429 }, [x, h + 1.15, s * (Z + 0.02)]); }
        for (const s of [1, -1]) { const q = new THREE.BoxGeometry(1.0, 3.2, 3.0), u = q.getAttribute('uv') as THREE.BufferAttribute; for (let j = 0; j < u.count; j++) u.setXY(j, ...P); g.add(q, { color: 0xa98d70 }, [s * (X - 0.7), h + 4.4, 0]); for (let j = -1; j <= 1; j++) { const p = new THREE.CylinderGeometry(0.17, 0.2, 0.8, 6), v = p.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < v.count; i++) v.setXY(i, ...P); g.add(p, { color: 0xa8502e }, [s * (X - 0.7), h + 6.3, j * 0.9]); } }
      } else { const tile: Look = { color: 0xa65433 }, eav: Look = { color: 0x7a5236 }; ring(h - 0.12, X + 0.75, Z + 0.75, h + 0.12, X + 0.8, Z + 0.8, eav); quad([-X - 0.75, h - 0.12, -Z - 0.75], [X + 0.75, h - 0.12, -Z - 0.75], [X + 0.75, h - 0.12, Z + 0.75], [-X - 0.75, h - 0.12, Z + 0.75], eav); ring(h + 0.12, X + 0.8, Z + 0.8, h + 2.6, X - Z + 0.2, 0.05, tile); const q = new THREE.BoxGeometry(0.9, 2.4, 0.9), u = q.getAttribute('uv') as THREE.BufferAttribute; for (let j = 0; j < u.count; j++) u.setXY(j, ...P); g.add(q, { color: 0xc48f62 }, [X * 0.4, h + 2, Z * 0.3]); }
      const l = track.buildings.filter((b) => b.kind === k);
      for (const { im, ids } of props.inst(g.build(), m, l.length, (i, D) => { const b = l[i]; D.position.set(b.x, b.y, b.z); D.rotation.set(0, b.yaw, 0, 'YXZ'); }, true, 215)) ids.forEach((q, i) => im.setColorAt(i, co.set(walls[Math.floor(l[q].tint * walls.length) % walls.length]).multiplyScalar(0.86 + ((l[q].tint * 37) % 1) * 0.16)));
    });
  }
  /** Rio: faixa ao longo do eixo, com ondulação em movimento e reflexo do céu. */
  private water(track: Track, noise: NoiseSet) {
    const R = track.def.river!, p: number[] = [], ix: number[] = [], L = R.points, half = R.half + 4;
    L.forEach(([x, z], i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), e = i === 0 ? -90 : i === L.length - 1 ? 90 : 0, nx = -dz / l, nz = dx / l, w = half * 1.06; p.push(x + (dx / l) * e + nx * w, R.level, z + (dz / l) * e + nz * w, x + (dx / l) * e - nx * w, R.level, z + (dz / l) * e - nz * w); if (i) { const q = i * 2; ix.push(q - 2, q, q - 1, q - 1, q, q + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(ix);
    const m = new THREE.MeshStandardMaterial({ color: 0x1d2b24, roughness: 0.09, metalness: 0, envMapIntensity: 1.25, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.uniforms.uT = this.time; s.uniforms.tN = { value: noise.lumps }; s.uniforms.tF = { value: noise.fine }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uT; uniform sampler2D tN, tF;').replace('#include <normal_fragment_maps>', `{ float d = length(vViewPosition), k = 1.0-smoothstep(30.0,260.0,d)*0.75; vec2 q = (texture2D(tN, vWP.xz*0.045+uT*vec2(0.012,0.006)).xy + texture2D(tN, vWP.zx*0.11-uT*vec2(0.020,0.013)).xy - 1.0)*0.30 + (texture2D(tF, vWP.xz*0.10+uT*vec2(0.03,-0.02)).xy-0.5)*0.12*k; normal = normalize((viewMatrix*vec4(normalize(vec3(q.x*k,1.0,q.y*k)),0.0)).xyz); }`); };
    const me = new THREE.Mesh(g, m); me.receiveShadow = true; me.matrixAutoUpdate = false; this.group.add(me); this.res.push(g, m);
  }
  private bridges(track: Track, props: Props) {
    const lv = track.def.river!.level, bal = new MeshKit(), S: Look = { color: 0xd6cab0, rough: 0.85 }; bal.add(new THREE.BoxGeometry(0.42, 0.24, 1.0), S, [0, 0.08, 0]); bal.add(new THREE.BoxGeometry(0.46, 0.14, 1.0), S, [0, 0.93, 0]);
    const parts = track.barriers.filter((b) => b.kind === 3); // os balaústres ficam em peças de 0,5 m para não esticar com o vão
    props.inst(bal.build(), props.mat, parts.length, (i, D) => { const b = parts[i]; D.position.set(b.x, b.y, b.z); D.rotation.set(0, b.yaw, 0, 'YXZ'); D.scale.set(1, 1, b.len * 1.03); });
    const post = new MeshKit(); post.add(new THREE.LatheGeometry([[0.07, 0], [0.11, 0.08], [0.06, 0.2], [0.125, 0.42], [0.06, 0.6], [0.10, 0.68]].map(([x, y]) => new THREE.Vector2(x, y)), 8), S, [0, 0.19, 0]); const spots: { x: number; y: number; z: number; yaw: number }[] = []; for (const b of parts) { const n = Math.max(1, Math.round(b.len / 0.42)); for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * b.len; spots.push({ x: b.x + Math.sin(b.yaw) * t, y: b.y, z: b.z + Math.cos(b.yaw) * t, yaw: b.yaw }); } } props.inst(post.build(), props.mat, spots.length, (i, D) => { const q = spots[i]; D.position.set(q.x, q.y, q.z); D.rotation.set(0, q.yaw, 0, 'YXZ'); });
    for (const br of track.bridges) {
      const len = br.to - br.from, k = new MeshKit(), n = 5, gold = br.style === 'alexandre';
      for (const sd of [1, -1]) {
        const at = (t: number, off: number) => { const i = br.from - 3 + t * (len + 6), i0 = Math.floor(i), f = i - i0, a = track.pointAt((i0 + track.n) % track.n, sd * (track.hw[(i0 + track.n) % track.n] + off)), b = track.pointAt((i0 + 1 + track.n) % track.n, sd * (track.hw[(i0 + 1 + track.n) % track.n] + off)); return [a.x + (b.x - a.x) * f, track.py[(i0 + track.n) % track.n], a.z + (b.z - a.z) * f]; };
        // face lateral recortada em arcos, com o vão escuro atrás
        k.sheet({ u: [0, 1, n * 14], v: [0, 1, 12], f: (u, v) => { const p = at(u, 5.6), y = lv - 2 + v * (p[1] - 0.25 - lv + 2); return [p[0], y, p[2]]; }, sdf: (u, v) => { const x = ((u * n) % 1) - 0.5, h = Math.sqrt(Math.max(0, 0.45 * 0.45 - x * x)) / 0.45; return Math.abs(x) > 0.45 ? 0.05 : v - (0.30 + 0.52 * h); }, flip: sd < 0, look: gold ? { color: 0x8d978f, rough: 0.55, metal: 0.4 } : { color: 0xc9bb9d, rough: 0.9 } });
        k.sheet({ u: [0, 1, 40], v: [0, 1, 1], f: (u, v) => { const p = at(u, 5.5), y = lv - 2 + v * (p[1] - 0.6 - lv + 2); return [p[0], y, p[2]]; }, flip: sd < 0, look: { color: 0x23211d, rough: 1 } });
        k.sheet({ u: [0, 1, 40], v: [0, 1, 1], f: (u, v) => { const p = at(u, 0.7 + (1 - v) * 5.2); return [p[0], p[1] + 0.02 - (1 - v) * 0.02, p[2]]; }, look: { color: 0xbfb296, rough: 0.9 }, flip: sd < 0 });
        if (br.style === 'santangelo') for (let q = 0; q < 5; q++) { const p = at((q + 0.5) / 5, 3.6); this.angel(k, p[0], p[1], p[2]); }
        if (gold) for (let q = 0; q < 24; q++) { const p = at((q + 0.5) / 24, 5.75); k.add(new THREE.TorusGeometry(0.34, 0.09, 5, 10, Math.PI), GOLD, [p[0], p[1] - 0.55, p[2]]); }
      }
      this.single(k, props);
    }
    // pilares de Pégaso na ponte Alexandre III
    const py = track.props.filter((p) => p.type === 'column' && p.idx === 9); if (py.length) { const k = new MeshKit(); k.add(new THREE.BoxGeometry(3.4, 3.2, 3.4), STONE, [0, 1.4, 0]); k.add(new THREE.BoxGeometry(2.5, 9.5, 2.5), STONE, [0, 7.4, 0]); for (const a of [-1, 1]) for (const b of [-1, 1]) k.add(new THREE.CylinderGeometry(0.36, 0.42, 9, 12), STONE, [a * 1.35, 7.4, b * 1.35]); k.add(new THREE.BoxGeometry(3.7, 1.0, 3.7), STONE, [0, 12.6, 0]); k.add(new THREE.BoxGeometry(2.6, 0.8, 2.6), STONE, [0, 13.4, 0]);
      k.add(new THREE.CapsuleGeometry(0.42, 1.5, 4, 10), GOLD, [0, 15.6, 0], [1.15, 0, 0]); k.add(new THREE.CapsuleGeometry(0.24, 0.9, 4, 8), GOLD, [0, 16.5, 0.95], [0.45, 0, 0]); k.add(new THREE.CapsuleGeometry(0.17, 0.5, 4, 8), GOLD, [0, 17.0, 1.35], [1.6, 0, 0]); for (const s of [-1, 1]) { k.add(new THREE.ConeGeometry(0.62, 2.5, 4), GOLD, [s * 0.85, 16.8, -0.3], [-0.35, 0, -s * 0.75], [1, 1, 0.18]); k.tube([[s * 0.25, 14.9, -0.6], [s * 0.28, 13.8, -0.75]], 0.11, GOLD, 6); k.tube([[s * 0.25, 15.8, 0.75], [s * 0.3, 15.3, 1.4], [s * 0.3, 14.8, 1.2]], 0.10, GOLD, 6); } k.add(new THREE.CapsuleGeometry(0.2, 0.75, 4, 8), GOLD, [0.7, 14.7, 0.7]);
      props.inst(k.build(), props.mat, py.length, (i, D) => { const q = py[i]; D.position.set(q.x, q.y, q.z); D.rotation.set(0, q.yaw, 0, 'YXZ'); }); }
  }
  private angel(k: MeshKit, x: number, y: number, z: number) { const M: Look = { color: 0xe4dfd2, rough: 0.7 }; k.add(new THREE.BoxGeometry(1.0, 2.0, 1.0), M, [x, y + 0.9, z]); k.add(new THREE.ConeGeometry(0.62, 2.3, 10), M, [x, y + 3.0, z]); k.add(new THREE.SphereGeometry(0.21, 8, 6), M, [x, y + 4.2, z]); for (const s of [-1, 1]) { k.add(new THREE.ConeGeometry(0.42, 1.9, 4), M, [x + s * 0.5, y + 3.6, z - 0.2], [0, 0, -s * 0.45], [1, 1, 0.25]); k.tube([[x + s * 0.2, y + 3.7, z], [x + s * 0.45, y + 3.3, z + 0.45]], 0.09, M, 5); } }
  /** Malha única já em coordenadas do mundo. */
  private single(k: MeshKit, props: Props) { const g = k.build(), im = new THREE.InstancedMesh(g, props.mat, 1); im.setMatrixAt(0, new THREE.Matrix4()); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); this.group.add(im); this.res.push(g, im); }
  private street(track: Track, props: Props, night: boolean) {
    const P = (t: string) => track.props.filter((p) => p.type === t), lamps = P('lamp'), paris = track.def.city === 'paris';
    if (lamps.length) { const k = new MeshKit(); k.add(new THREE.CylinderGeometry(0.17, 0.24, 0.9, 8), IRON, [0, 0.4, 0]); k.add(new THREE.CylinderGeometry(0.055, 0.085, 3.6, 8), IRON, [0, 2.5, 0]); k.add(new THREE.SphereGeometry(0.12, 8, 6), IRON, [0, 4.25, 0]); const glow: Look = { color: 0xfff0cf, rough: 0.25, emit: night ? 3.4 : 0.5 };
      for (const [x, y] of paris ? [[-0.55, 4.45], [0.55, 4.45], [0, 4.95]] : [[0, 4.7]]) { if (x) k.tube([[0, 4.1, 0], [x * 0.7, 4.0, 0], [x, 4.25, 0]], 0.035, IRON, 5); k.add(paris ? new THREE.SphereGeometry(0.19, 10, 8) : new THREE.CylinderGeometry(0.21, 0.13, 0.5, 6), glow, [x, y, 0]); k.add(new THREE.ConeGeometry(paris ? 0.12 : 0.27, 0.18, 6), IRON, [x, y + (paris ? 0.24 : 0.33), 0]); }
      props.inst(k.build(), props.mat, lamps.length, (i, D) => { const q = lamps[i]; D.position.set(q.x, q.y, q.z); D.rotation.set(0, q.yaw, 0, 'YXZ'); }); }
    const cols = P('column').filter((c) => c.idx !== 9); if (cols.length) { const k = new MeshKit(), T: Look = { color: 0xddd2bb, rough: 0.85 }; k.add(new THREE.BoxGeometry(1.6, 0.4, 1.6), T, [0, 0.1, 0]); k.add(new THREE.CylinderGeometry(0.58, 0.70, 9.6, 14), T, [0, 5.1, 0]); k.add(new THREE.BoxGeometry(1.55, 0.35, 1.55), T, [0, 10.05, 0]); k.add(new THREE.BoxGeometry(4.6, 1.5, 1.7), T, [0, 10.95, 0]); k.add(new THREE.BoxGeometry(4.6, 0.28, 2.3), T, [0, 11.8, 0]); this.statue(k, 0, 11.9, 0, T); props.inst(k.build(), props.mat, cols.length, (i, D) => { const q = cols[i]; D.position.set(q.x, q.y, q.z); D.rotation.set(0, q.yaw, 0, 'YXZ'); }); }
  }
  private statue(k: MeshKit, x: number, y: number, z: number, l: Look) { k.add(new THREE.CylinderGeometry(0.22, 0.38, 1.7, 7), l, [x, y + 0.9, z]); k.add(new THREE.SphereGeometry(0.19, 7, 5), l, [x, y + 1.95, z]); }
  /** Placas marrons com o nome de cada monumento. */
  private signs(track: Track, props: Props) {
    const l = track.props.filter((p) => p.type === 'sign'); if (!l.length) return; const pole = new MeshKit(); for (const s of [-1, 1]) pole.add(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 7), { color: 0x8a9095, metal: 0.8, rough: 0.5 }, [s * 1.05, 1.3, 0.05]); pole.add(new THREE.BoxGeometry(2.74, 0.94, 0.03), { color: 0x2a2520, rough: 0.7 }, [0, 2.3, 0.02]); const at = (i: number, D: THREE.Object3D) => { const p = l[i]; D.position.set(p.x, p.y, p.z); D.rotation.set(0, p.yaw, 0, 'YXZ'); }; props.inst(pole.build(), props.mat, l.length, at);
    const [cv, c] = canvas(512, 176 * l.length); l.forEach((p, i) => { const y = i * 176, name = track.landmarks[p.idx!].name; c.fillStyle = '#5b3216'; c.fillRect(0, y, 512, 176); c.strokeStyle = '#fff'; c.lineWidth = 7; c.strokeRect(11, y + 11, 490, 154); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 62px "Arial Narrow", Arial'; c.fillText(name, 256, y + 92, 450); }); const t = canvasTex(cv), m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.10 }); this.res.push(t, m);
    l.forEach((p, i) => { const g = new THREE.PlaneGeometry(2.7, 0.9), u = g.getAttribute('uv') as THREE.BufferAttribute; for (let j = 0; j < 4; j++) u.setY(j, 1 - (i + 1 - u.getY(j)) / l.length); g.rotateY(Math.PI); g.translate(0, 2.3, 0); const me = new THREE.Mesh(g, m); me.position.set(p.x, p.y, p.z); me.rotation.y = p.yaw; this.group.add(me); this.res.push(g); });
  }
  update(dt: number) { this.time.value += dt; }
  dispose() { for (const r of this.res) r.dispose(); }
}
