import * as THREE from 'three';
import type { Lighting } from './lighting';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export interface PostOptions { msaa: number; ao: 0 | 1 | 2; vol: 0 | 1 | 2; bloom: number; motion: 0 | 1 | 2; fxaa: boolean; scale: number }

/** Cadeia HDR própria: AO, luz volumétrica com sombras, bloom, desfoque de movimento e correção de cor. */
export class PostProcessing {
  scene!: THREE.WebGLRenderTarget; private ao!: THREE.WebGLRenderTarget; private aoB!: THREE.WebGLRenderTarget; private vol!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = []; private ldr!: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh; private qs = new THREE.Scene(); private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private m: Record<string, THREE.ShaderMaterial> = {}; private prevVP = new THREE.Matrix4(); private hasPrev = false; private w = 0; private h = 0; private black: THREE.DataTexture; private white: THREE.DataTexture; private dummyShadow: THREE.DepthTexture;
  time = 0; speed = 0; motionUser = 1; shake = 0; damage = 0;
  constructor(private r: THREE.WebGLRenderer, public o: PostOptions, private L: Lighting) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs.add(this.quad);
    const px = (v: number) => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; }; this.black = px(0); this.white = px(255);
    this.dummyShadow = new THREE.DepthTexture(1, 1); this.dummyShadow.compareFunction = THREE.LessEqualCompare;
    const mk = (fs: string, u: Record<string, unknown>, d: Record<string, unknown> = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv;\n#define IGN(p) fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))))\n` + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), defines: d, depthTest: false, depthWrite: false, toneMapped: false });
    const M = () => new THREE.Matrix4(), V2 = () => new THREE.Vector2(), V3 = () => new THREE.Vector3();
    const POS = `uniform sampler2D tDepth; uniform mat4 uIP; vec3 vpos(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).r; vec4 p = uIP*vec4(vec3(uv,d)*2.0-1.0,1.0); return p.xyz/p.w; }`;
    // oclusão de ambiente no espaço da tela
    this.m.ao = mk(`${POS} uniform vec2 uRes; uniform float uProj; void main(){ vec3 P = vpos(vUv); if (-P.z > 90.0) { gl_FragColor = vec4(1.0); return; }
      vec2 e = 1.0/uRes; vec3 r = vpos(vUv+vec2(e.x,0.)), l = vpos(vUv-vec2(e.x,0.)), u = vpos(vUv+vec2(0.,e.y)), d = vpos(vUv-vec2(0.,e.y)); vec3 dx = abs(r.z-P.z) < abs(P.z-l.z) ? r-P : P-l, dy = abs(u.z-P.z) < abs(P.z-d.z) ? u-P : P-d; vec3 N = normalize(cross(dx,dy));
      float R = 0.62, rs = clamp(uProj*R/-P.z, 3.0, uRes.y*0.12), ph = IGN(gl_FragCoord.xy)*6.2832, occ = 0.0; for (int i=0;i<SAMPLES;i++){ float t = (float(i)+0.5)/float(SAMPLES), a = ph + t*6.2832*2.4; vec2 o = vec2(cos(a),sin(a))*rs*t/uRes; vec3 v = vpos(vUv+o)-P; float vv = dot(v,v), vn = dot(v,N)-0.012-0.0016*-P.z; occ += max(0.0, vn/sqrt(vv+0.0001))*smoothstep(R*R*1.6, 0.0, vv); }
      float a = clamp(1.0 - occ*2.1/float(SAMPLES), 0.0, 1.0); gl_FragColor = vec4(mix(pow(a,1.35), 1.0, smoothstep(45.0,90.0,-P.z)), clamp(-P.z/200.0,0.,1.), 0.0, 1.0); }`, { tDepth: null, uIP: M(), uRes: V2(), uProj: 1 }, { SAMPLES: 10 });
    this.m.aoBlur = mk(`uniform sampler2D tA; uniform vec2 uE; void main(){ vec2 c = texture2D(tA,vUv).rg; float s=0.,w=0.; for(int x=-2;x<=2;x++) for(int y=-2;y<=2;y++){ vec2 t = texture2D(tA, vUv+vec2(x,y)*uE).rg; float k = exp(-abs(t.g-c.g)*900.0/(1.0+c.g*60.0)); s+=t.r*k; w+=k; } gl_FragColor = vec4(s/w,c.g,0.,1.); }`, { tA: null, uE: V2() });
    // luz volumétrica: marcha pelo raio com as cascatas de sombra e os faróis
    this.m.vol = mk(`${POS} uniform mat4 uCW, uSM[2]; uniform vec4 uCas[2]; uniform sampler2DShadow tSh; uniform vec3 uCam, uSun, uSunC, uHP[2], uHD; uniform float uI, uHead, uT, uDen; uniform bool uHasSh;
      float sh(vec3 p, float vd){ if (!uHasSh || vd > uCas[1].y) return 1.0; vec4 c = (vd < uCas[0].y ? uSM[0] : uSM[1])*vec4(p,1.0); return texture(tSh, vec3(c.xy/c.w, c.z/c.w)); }
      void main(){ vec3 P = vpos(vUv); vec3 dw = mat3(uCW)*P; float L = length(dw); vec3 rd = dw/L; float zf = -P.z/L, D = min(L, 95.0), mu = dot(rd,uSun); float g = 0.72, ph = (1.0-g*g)/pow(1.0+g*g-2.0*g*mu,1.5)*0.12 + 0.05; float j = fract(IGN(gl_FragCoord.xy)+uT*0.61803); vec3 S = vec3(0.0);
        for (int i=0;i<STEPS;i++){ float a = (float(i)+j)/float(STEPS); float t = D*a*a*0.75+D*a*0.25, dt = D*(1.5*a+0.25)/float(STEPS); vec3 p = uCam+rd*t; float dn = uDen*(0.75+0.5*sin(p.x*0.11+uT)*sin(p.z*0.09-uT*0.7)); S += uSunC*ph*uI*sh(p, t*zf)*dn*dt;
          if (uHead > 0.0) for (int k=0;k<2;k++){ vec3 h = p-uHP[k]; float hl = length(h); float c = dot(h/hl,uHD); S += vec3(1.0,0.93,0.78)*uHead*smoothstep(0.86,0.985,c)*dt*dn*9.0/(1.0+hl*hl*0.10)*smoothstep(0.1,1.2,hl); } }
        gl_FragColor = vec4(S, 1.0); }`, { tDepth: null, uIP: M(), uCW: M(), uSM: [M(), M()], uCas: [new THREE.Vector4(), new THREE.Vector4()], tSh: this.dummyShadow, uCam: V3(), uSun: V3(), uSunC: V3(), uHP: [V3(), V3()], uHD: V3(), uI: 1, uHead: 0, uT: 0, uDen: 0.01, uHasSh: false }, { STEPS: 20 });
    this.m.down = mk(`uniform sampler2D tA; uniform vec2 uE; uniform float uTh; void main(){ vec3 s = texture2D(tA,vUv).rgb*4.0; s += texture2D(tA,vUv+uE*vec2(1,1)).rgb+texture2D(tA,vUv+uE*vec2(-1,1)).rgb+texture2D(tA,vUv+uE*vec2(1,-1)).rgb+texture2D(tA,vUv-uE).rgb; s/=8.0; s = min(s, vec3(24.0)); if (uTh>0.0) { float l = max(s.r,max(s.g,s.b)); s *= smoothstep(uTh, uTh*2.6, l); } gl_FragColor = vec4(s,1.0); }`, { tA: null, uE: V2(), uTh: 0 });
    this.m.up = mk(`uniform sampler2D tA, tB; uniform vec2 uE; void main(){ vec3 s = vec3(0.0); for(int i=0;i<8;i++){ float a = float(i)*0.7854; s += texture2D(tA,vUv+vec2(cos(a),sin(a))*uE*1.6).rgb; } gl_FragColor = vec4(texture2D(tB,vUv).rgb + s/8.0*0.85, 1.0); }`, { tA: null, tB: null, uE: V2() });
    this.m.final = mk(`uniform sampler2D tC, tDepth, tAO, tVol, tBloom; uniform mat4 uIVP, uPVP, uCar; uniform vec2 uRes; uniform float uHeat, uHor, uExp, uBloom, uMB, uTemp, uCon, uSat, uT, uVig, uAOk; uniform vec3 uFog, uEye;
      vec3 aces(vec3 x){ const mat3 a = mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777), b = mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602); x = a*x; x = (x*(x+0.0245786)-0.000090537)/(x*(0.983729*x+0.4329510)+0.238081); return clamp(b*x,0.,1.); }
      void main(){ float d = texture2D(tDepth,vUv).r; vec4 wp = uIVP*vec4(vec3(vUv,d)*2.0-1.0,1.0); wp /= wp.w; vec3 c;
        // ar quente: refração ondulante só no que está longe e perto do horizonte
        if (uHeat > 0.0) { float z = length(wp.xyz - uEye), k = uHeat*smoothstep(35.0,190.0,z)*exp(-pow((vUv.y-uHor)*9.0,2.0)); vec2 o = vec2(sin(vUv.y*210.0-uT*7.0+sin(vUv.x*37.0+uT*1.7)*2.2), sin(vUv.y*160.0-uT*9.0+vUv.x*51.0)*0.8)*0.0016*k; float zo = texture2D(tDepth,vUv+o).r; c = texture2D(tC, zo < d-0.00002 && zo < 0.985 ? vUv : vUv+o).rgb; } else c = texture2D(tC,vUv).rgb;
        #if MOTION > 0
          vec3 lp = (uCar*vec4(wp.xyz,1.0)).xyz; bool own = abs(lp.x)<1.15 && lp.y>-0.12 && lp.y<2.1 && abs(lp.z)<2.4; if (!own && uMB > 0.0) { vec4 q = uPVP*wp; vec2 v = (vUv - (q.xy/q.w*0.5+0.5))*uMB; float l = length(v), mx = 0.045; if (l>mx) v *= mx/l; if (l > 0.0006) { float j = IGN(gl_FragCoord.xy)-0.5, n = 1.0; for(int i=0;i<MOTION;i++){ float t = (float(i)+0.5+j)/float(MOTION)-0.5; vec2 u = vUv+v*t; c += texture2D(tC,u).rgb; n += 1.0; } c /= n; } }
        #endif
        float ao = texture2D(tAO,vUv).r; c *= mix(vec3(1.0), vec3(ao, mix(ao,1.0,0.06), mix(ao,1.0,0.12)), uAOk); c += texture2D(tVol,vUv).rgb; c = mix(c, texture2D(tBloom,vUv).rgb, 0.0) + texture2D(tBloom,vUv).rgb*uBloom;
        c *= uExp; c *= vec3(1.0+uTemp, 1.0+uTemp*0.12, 1.0-uTemp); c = aces(c*1.12);
        float l = dot(c,vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l),c,uSat); c = mix(c, c*c*(3.0-2.0*c), clamp((uCon-1.0)*2.6,0.,1.)); c += (1.0-smoothstep(0.0,0.35,l))*vec3(-0.004,0.001,0.010); c = mix(c, c*vec3(1.018,1.004,0.975), smoothstep(0.55,1.0,l));
        vec2 q = vUv-0.5; c *= 1.0 - dot(q,q)*uVig; c = max(c,0.0); c = mix(c*12.92, 1.055*pow(c,vec3(1.0/2.4))-0.055, step(0.0031308,c)); c += (fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.0,vec2(12.9898,78.233)))*43758.5453)-0.5)*0.014; gl_FragColor = vec4(c,1.0); }`,
      { tC: null, tDepth: null, tAO: null, tVol: null, tBloom: null, uIVP: M(), uPVP: M(), uCar: M(), uRes: V2(), uExp: 1, uBloom: 0.05, uMB: 0, uTemp: 0, uCon: 1, uSat: 1, uT: 0, uVig: 0.55, uAOk: 1, uFog: V3(), uEye: V3(), uHeat: 0, uHor: 0.5 }, { MOTION: 8 });
    this.m.fxaa = mk(`uniform sampler2D tA; uniform vec2 uE; float lu(vec3 c){ return dot(c,vec3(0.299,0.587,0.114)); } void main(){ vec3 m = texture2D(tA,vUv).rgb; float a=lu(texture2D(tA,vUv+vec2(-1,-1)*uE).rgb),b=lu(texture2D(tA,vUv+vec2(1,-1)*uE).rgb),c=lu(texture2D(tA,vUv+vec2(-1,1)*uE).rgb),d=lu(texture2D(tA,vUv+uE).rgb),l=lu(m),mn=min(l,min(min(a,b),min(c,d))),mx=max(l,max(max(a,b),max(c,d))); if (mx-mn < 0.04) { gl_FragColor=vec4(m,1.0); return; } vec2 dr = vec2(-((a+b)-(c+d)),((a+c)-(b+d))); float rm = 1.0/(min(abs(dr.x),abs(dr.y))+max((a+b+c+d)*0.03125,0.0078)); dr = clamp(dr*rm,-8.0,8.0)*uE; vec3 A = 0.5*(texture2D(tA,vUv+dr*(1.0/3.0-0.5)).rgb+texture2D(tA,vUv+dr*(2.0/3.0-0.5)).rgb), B = A*0.5+0.25*(texture2D(tA,vUv-dr*0.5).rgb+texture2D(tA,vUv+dr*0.5).rgb); float lb = lu(B); gl_FragColor = vec4(lb<mn||lb>mx?A:B,1.0); }`, { tA: null, uE: V2() });
    this.setOptions(o);
  }
  setOptions(o: PostOptions) { this.o = o; this.m.ao.defines.SAMPLES = o.ao === 2 ? 14 : 8; this.m.vol.defines.STEPS = o.vol === 2 ? 26 : 14; this.m.final.defines.MOTION = [0, 5, 9][o.motion]; for (const k of ['ao', 'vol', 'final']) this.m[k].needsUpdate = true; if (this.w) this.resize(this.w, this.h, true); }
  /** Tamanho em pixels físicos antes da escala dinâmica. */
  resize(w: number, h: number, force = false) {
    const W = Math.max(2, Math.round(w * this.o.scale)), H = Math.max(2, Math.round(h * this.o.scale)); if (!force && this.w === w && this.h === h && this.scene?.width === W) return; this.w = w; this.h = h; this.free();
    const T = (a: number, b: number, type: THREE.TextureDataType = THREE.HalfFloatType, format: THREE.PixelFormat = THREE.RGBAFormat) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type, format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.scene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.o.msaa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.scene.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.scene.depthTexture.minFilter = this.scene.depthTexture.magFilter = THREE.NearestFilter;
    this.ao = T(W / 2, H / 2, THREE.UnsignedByteType); this.aoB = T(W / 2, H / 2, THREE.UnsignedByteType); this.vol = T(W / 3, H / 3); this.ldr = T(W, H, THREE.UnsignedByteType); this.mips = []; for (let i = 0, a = W / 2, b = H / 2; i < 5; i++, a /= 2, b /= 2) this.mips.push(T(a, b));
  }
  private free() { for (const t of [this.scene, this.ao, this.aoB, this.vol, this.ldr, ...this.mips]) { t?.depthTexture?.dispose(); t?.dispose(); } }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.qs, this.qc); }
  cut() { this.hasPrev = false; }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, dt: number, carInv: THREE.Matrix4, head: { p: THREE.Vector3[]; d: THREE.Vector3; on: boolean }) {
    const { r, m, o, L } = this, k = L.look; this.time += dt; const auto = r.shadowMap.autoUpdate; const w = this.scene.width, h = this.scene.height;
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = false; const D = this.scene.depthTexture;
    if (o.ao) { const u = m.ao.uniforms; u.tDepth.value = D; u.uIP.value.copy(cam.projectionMatrixInverse); u.uRes.value.set(this.ao.width, this.ao.height); u.uProj.value = cam.projectionMatrix.elements[5] * this.ao.height * 0.5; this.pass(m.ao, this.ao); m.aoBlur.uniforms.tA.value = this.ao.texture; m.aoBlur.uniforms.uE.value.set(1 / this.ao.width, 1 / this.ao.height); this.pass(m.aoBlur, this.aoB); }
    if (o.vol) {
      const u = m.vol.uniforms, s = L.sun.shadow as any, dt2 = s.map?.depthTexture; u.tDepth.value = D; u.uIP.value.copy(cam.projectionMatrixInverse); u.uCW.value.copy(cam.matrixWorld); u.uCam.value.setFromMatrixPosition(cam.matrixWorld); u.uSun.value.copy(L.sunDir); u.uSunC.value.set(...k.sun).multiplyScalar(k.sunI);
      u.uHasSh.value = !!(dt2 && L.sun.castShadow && dt2.compareFunction); u.tSh.value = u.uHasSh.value ? dt2 : this.dummyShadow; if (dt2 && s._cascadeData) for (let i = 0; i < 2; i++) { u.uSM.value[i].copy(s.getMatrix(i)); u.uCas.value[i].copy(s._cascadeData[i]); }
      u.uI.value = k.vol; u.uDen.value = 0.012 + k.fogD * 0.9; u.uT.value = this.time; u.uHead.value = head.on ? 0.35 + k.snow * 0.9 : 0; u.uHP.value[0].copy(head.p[0]); u.uHP.value[1].copy(head.p[1]); u.uHD.value.copy(head.d); this.pass(m.vol, this.vol);
    }
    if (o.bloom > 0) {
      let src = this.scene.texture, sw = w, sh = h; m.down.uniforms.uTh.value = 1.05 / k.exposure; for (const t of this.mips) { m.down.uniforms.tA.value = src; m.down.uniforms.uE.value.set(1 / sw, 1 / sh); this.pass(m.down, t); src = t.texture; sw = t.width; sh = t.height; m.down.uniforms.uTh.value = 0; }
      // sobe acumulando nos níveis maiores (mistura aditiva, sem ler o alvo)
      m.up.blending = THREE.CustomBlending; m.up.blendSrc = THREE.OneFactor; m.up.blendDst = THREE.OneFactor; m.up.uniforms.tB.value = this.black; r.autoClear = false;
      for (let i = this.mips.length - 2; i >= 0; i--) { const a = this.mips[i + 1]; m.up.uniforms.tA.value = a.texture; m.up.uniforms.uE.value.set(1 / a.width, 1 / a.height); this.pass(m.up, this.mips[i]); } r.autoClear = true;
    }
    const f = m.final.uniforms, vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); f.tC.value = this.scene.texture; f.tDepth.value = D; f.tAO.value = o.ao ? this.aoB.texture : this.white; f.tVol.value = o.vol ? this.vol.texture : this.black; f.tBloom.value = o.bloom ? this.mips[0].texture : this.black; f.uBloom.value = o.bloom;
    f.uIVP.value.copy(vp).invert(); f.uPVP.value.copy(this.hasPrev ? this.prevVP : vp); f.uCar.value.copy(carInv); f.uMB.value = this.hasPrev && dt > 0 ? Math.min(1, 0.0085 / dt) * this.motionUser * THREE.MathUtils.smoothstep(this.speed, 8, 32) : 0; f.uExp.value = k.exposure; f.uTemp.value = k.temp; f.uCon.value = k.contrast; f.uSat.value = k.sat; f.uT.value = this.time; f.uAOk.value = 0.9; f.uEye.value.setFromMatrixPosition(cam.matrixWorld); f.uHeat.value = o.vol ? k.heat ?? 0 : 0; { const e = cam.matrixWorld.elements, v = new THREE.Vector3(f.uEye.value.x - e[8] * 1000, f.uEye.value.y, f.uEye.value.z - e[10] * 1000).project(cam); f.uHor.value = v.y * 0.5 + 0.5; }
    this.prevVP.copy(vp); this.hasPrev = true; this.pass(m.final, o.fxaa ? this.ldr : null);
    if (o.fxaa) { m.fxaa.uniforms.tA.value = this.ldr.texture; m.fxaa.uniforms.uE.value.set(1 / w, 1 / h); this.pass(m.fxaa, null); } r.shadowMap.autoUpdate = auto;
  }
  dispose() { this.free(); Object.values(this.m).forEach((x) => x.dispose()); this.quad.geometry.dispose(); this.black.dispose(); this.white.dispose(); this.dummyShadow.dispose(); }
}
