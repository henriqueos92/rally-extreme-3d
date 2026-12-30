import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';

export interface WeatherLook {
  sun: [number, number, number]; sunI: number; elev: number; zenith: [number, number, number]; horizon: [number, number, number];
  cover: number; fog: [number, number, number]; fogD: number; snow: number; wind: number; exposure: number; vol: number;
  /** Temperatura (− frio, + quente), contraste e saturação da correção de cor. */
  temp: number; contrast: number; sat: number; lights: boolean; env: number;
  /** Piso molhado (0 a 1) e cor da luz que volta do chão. */
  wet?: number; ground?: [number, number, number];
  /** Tremor do ar quente junto ao chão (0 a 1). */
  heat?: number;
}
export const WEATHER: Record<string, WeatherLook> = {
  limpo: { sun: [1, 0.86, 0.68], sunI: 5.2, elev: 21, zenith: [0.075, 0.19, 0.46], horizon: [0.50, 0.66, 0.86], cover: 0.38, fog: [0.50, 0.62, 0.78], fogD: 0.00075, snow: 0.05, wind: 1.5, exposure: 0.66, vol: 0.55, temp: 0.03, contrast: 1.08, sat: 1.08, lights: false, env: 1.12 },
  nublado: { sun: [0.9, 0.93, 1], sunI: 1.5, elev: 24, zenith: [0.34, 0.41, 0.50], horizon: [0.62, 0.68, 0.74], cover: 0.86, fog: [0.60, 0.655, 0.71], fogD: 0.0021, snow: 0.4, wind: 3, exposure: 0.80, vol: 0.35, temp: -0.02, contrast: 1.06, sat: 0.98, lights: true, env: 1 },
  nevasca: { sun: [0.86, 0.91, 1], sunI: 0.75, elev: 24, zenith: [0.44, 0.49, 0.56], horizon: [0.60, 0.65, 0.70], cover: 1, fog: [0.60, 0.645, 0.69], fogD: 0.0088, snow: 1, wind: 11, exposure: 0.82, vol: 0.6, temp: -0.04, contrast: 1.03, sat: 0.9, lights: true, env: 1 },
  entardecer: { sun: [1, 0.50, 0.22], sunI: 3.6, elev: 8, zenith: [0.055, 0.09, 0.24], horizon: [0.72, 0.42, 0.34], cover: 0.55, fog: [0.40, 0.33, 0.42], fogD: 0.0013, snow: 0.12, wind: 2, exposure: 0.92, vol: 1.0, temp: 0.05, contrast: 1.10, sat: 1.12, lights: true, env: 0.95 },
};
/** Azimute solar fixo: permite pré-calcular as sombras distantes por pista. */
export const SUN_AZ = -0.62;
export const sunDirection = (elevDeg: number) => { const e = THREE.MathUtils.degToRad(elevDeg); return new THREE.Vector3(Math.sin(SUN_AZ) * Math.cos(e), Math.sin(e), Math.cos(SUN_AZ) * Math.cos(e)); };

/** Neblina com espalhamento em direção ao sol (sobrescreve o trecho padrão do three). */
export function installFog() {
  const C = THREE.ShaderChunk as any, sx = Math.sin(SUN_AZ).toFixed(4), sz = Math.cos(SUN_AZ).toFixed(4);
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogDir;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogDepth = length(mvPosition.xyz); vFogDir = (vec4(mvPosition.xyz,0.0) * viewMatrix).xyz;\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogDir;\n #ifdef FOG_EXP2\n uniform float fogDensity;\n #else\n uniform float fogNear; uniform float fogFar;\n #endif\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  { float fd = fogDensity * length(vFogDir); float hz = exp(-max(0.0, vFogDir.y) * 0.004);
    float f = (1.0 - exp(-fd - fd*fd)) * mix(0.55, 1.0, hz);
    vec3 dn = normalize(vFogDir); float g = pow(max(0.0, dot(normalize(vec3(dn.x, dn.y*0.6, dn.z)), vec3(${sx}, 0.18, ${sz}))), 7.0) * clamp((fogColor.b - fogColor.r) * 3.4, 0.0, 1.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 + g * vec3(1.9, 1.05, 0.42)), f); }
#endif`;
}

const SKY = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uFog; uniform float uCover, uTime, uSunI;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
vec3 sky(vec3 d, float sunDisc){
  float y = max(d.y, 0.0), mu = max(dot(d, uSunDir), 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-y*3.6));
  c += uSunCol * (pow(mu, 6.0)*0.10 + pow(mu, 48.0)*0.32 + pow(mu, 420.0)*1.6) * (1.0-uCover*0.85) * min(uSunI*0.35, 1.5);
  // duas camadas de nuvens com iluminação aproximada pela derivada em direção ao sol
  vec2 p = d.xz/(y+0.13); float t = uTime*0.004;
  float w = fb(p*0.55 + t), n = fb(p*0.85 + w*1.3 + t*1.5), n2 = fb((p+uSunDir.xz*0.22)*0.85 + w*1.3 + t*1.5);
  float th = mix(0.66, 0.22, uCover), a = smoothstep(th, th+0.26, n)*smoothstep(0.0, 0.10, d.y);
  float lit = clamp(0.55 + (n-n2)*3.2, 0.0, 1.0);
  vec3 dark = mix(uHorizon*0.62, uZenith*1.3+0.05, 0.35), bright = mix(uHorizon*1.15, uSunCol*min(uSunI*0.42,1.7)+0.12, 1.0-uCover*0.8);
  vec3 cl = mix(dark, bright, lit) + uSunCol*pow(mu, 14.0)*0.9*(1.0-uCover)*(1.0-a*0.5);
  c = mix(c, cl, a*0.92);
  float ci = smoothstep(0.52, 0.85, fb(p*vec2(0.35,1.5)+7.0))*smoothstep(0.02,0.25,d.y)*(1.0-uCover); c = mix(c, bright*0.95, ci*0.35);
  c += uSunCol * sunDisc * smoothstep(0.99985, 0.99995, mu) * 60.0 * (1.0 - a) * (1.0-uCover);
  c = mix(uFog, c, smoothstep(-0.02, 0.10 + uCover*0.12, d.y));
  return c;
}`;

export class Lighting {
  sun: SunLight; dome: THREE.Mesh; look: WeatherLook; sunDir: THREE.Vector3; envRT: THREE.WebGLRenderTarget; time: { value: number };
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, look: WeatherLook) {
    const L = (this.look = look); this.sunDir = sunDirection(L.elev);
    const c3 = (a: number[]) => new THREE.Color(a[0], a[1], a[2]);
    const u = { uSunDir: { value: this.sunDir }, uSunCol: { value: c3(L.sun) }, uZenith: { value: c3(L.zenith) }, uHorizon: { value: c3(L.horizon) }, uFog: { value: c3(L.fog) }, uCover: { value: L.cover }, uSunI: { value: L.sunI }, uTime: (this.time = { value: 40 }) };
    const mk = (disc: number, ground: string) => new THREE.ShaderMaterial({
      uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: disc > 0, fog: false, toneMapped: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vD; ${SKY} void main(){ vec3 d = normalize(vD); vec3 c = sky(d, ${disc.toFixed(1)}); ${ground} gl_FragColor = vec4(c, 1.0); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mk(1, '')); this.dome.frustumCulled = false; this.dome.renderOrder = 5; scene.add(this.dome);
    // HDRI procedural: céu + rebatimento da neve no hemisfério inferior, pré-filtrado (PMREM)
    const s2 = new THREE.Scene(), bounce = `vec3 gr = (uHorizon*0.55 + uSunCol*uSunI*0.055*(1.0-uCover*0.6)); c = mix(c, gr*vec3(${(L.ground ?? [0.86, 0.93, 1.0]).map((v) => v.toFixed(3)).join(',')}), smoothstep(0.02, -0.10, d.y));`;
    const m2 = mk(0, bounce); s2.add(new THREE.Mesh(this.dome.geometry, m2)); const pm = new THREE.PMREMGenerator(renderer); this.envRT = pm.fromScene(s2, 0, 0.1, 10); pm.dispose(); m2.dispose();
    scene.environment = this.envRT.texture; scene.environmentIntensity = L.env; scene.fog = new THREE.FogExp2(c3(L.fog).getHex(THREE.LinearSRGBColorSpace), L.fogD); (scene.fog as THREE.FogExp2).color.copy(c3(L.fog));
    this.sun = new SunLight(c3(L.sun), L.sunI); this.sun.position.copy(this.sunDir); scene.add(this.sun);
    this.sun.castShadow = true; const sh = this.sun.shadow; sh.camera.near = 1; sh.camera.far = 130; sh.bias = -0.0006; sh.normalBias = 0.035; sh.radius = 2.2;
  }
  setShadow(size: number, far: number, on: boolean) {
    const s = this.sun.shadow; this.sun.castShadow = on; if (s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); (s as any).map = null; } s.camera.far = far;
  }
  dispose() { this.envRT.dispose(); this.sun.dispose(); (this.dome.material as THREE.Material).dispose(); this.dome.geometry.dispose(); }
}
