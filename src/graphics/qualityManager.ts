import type { PostOptions } from './postProcessing';

export type QualityName = 'auto' | 'baixo' | 'medio' | 'alto';
export interface Quality extends PostOptions { shadow: number; shadowFar: number; particles: number; reflection: number; near: number; mid: number; far: number; density: number; lod: number; terrain: number; tire: number; physical: boolean; snow: number; tex: number; crowdShadow: boolean; midShadow: boolean }
export const PROFILES: Record<Exclude<QualityName, 'auto'>, Quality> = {
  baixo: { msaa: 0, ao: 0, vol: 0, bloom: 0.035, motion: 0, fxaa: true, scale: 0.7, shadow: 1024, shadowFar: 60, particles: 500, reflection: 0, near: 24, mid: 70, far: 520, density: 0.55, lod: 0.6, terrain: 0, tire: 1024, physical: false, snow: 0.35, tex: 1024, crowdShadow: false, midShadow: false },
  medio: { msaa: 0, ao: 1, vol: 1, bloom: 0.045, motion: 1, fxaa: true, scale: 0.9, shadow: 1536, shadowFar: 95, particles: 1600, reflection: 0.35, near: 42, mid: 110, far: 760, density: 0.85, lod: 0.85, terrain: 1, tire: 2048, physical: true, snow: 0.65, tex: 2048, crowdShadow: false, midShadow: false },
  alto: { msaa: 4, ao: 2, vol: 2, bloom: 0.05, motion: 2, fxaa: false, scale: 1, shadow: 2048, shadowFar: 130, particles: 3600, reflection: 0.6, near: 60, mid: 150, far: 1000, density: 1, lod: 1, terrain: 1, tire: 2048, physical: true, snow: 1, tex: 2048, crowdShadow: true, midShadow: true },
};

/** Estimativa inicial pela GPU; o controle por FPS corrige depois. */
export function detectProfile(gl: WebGL2RenderingContext): { name: 'baixo' | 'medio' | 'alto'; gpu: string } {
  const e = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), g = gpu.toLowerCase(), touch = matchMedia('(pointer: coarse)').matches;
  if (/swiftshader|llvmpipe|software|basic render/.test(g) || touch) return { name: 'baixo', gpu };
  if (/rtx|radeon rx [5-9]\d{3}|rx [67]\d{3}|apple m\d (pro|max|ultra)|arc a7/.test(g)) return { name: 'alto', gpu };
  if (/intel.*(hd|uhd) graphics [2-6]|mali|adreno|geforce (gt|mx)/.test(g)) return { name: 'baixo', gpu };
  return { name: 'medio', gpu };
}

/** Governador de FPS: primeiro a resolução, depois efeitos; sobe devagar e desce rápido. */
export class FrameGovernor {
  private t = 0; private n = 0; private good = 0; private cool = 2; scale = 1; step = 0; fps = 60; worst = 0; private failedUp = 0; private ref = 0; private cuts = 0; private saved = { scale: 1, step: 0 }; capped = 0;
  static readonly STEPS = 5;
  constructor(public enabled: boolean, private target = 60) {}
  /** Devolve true quando algo deve ser reaplicado. */
  tick(dt: number): boolean {
    if (dt > 0.25) return false; // aba em segundo plano
    this.t += dt; this.n++; this.worst = Math.max(this.worst, dt); if (this.t < 1) return false;
    this.fps = this.n / this.t; const steady = this.worst < (1.45 * this.t) / this.n; this.t = 0; this.n = 0; this.worst = 0; this.cool--; if (!this.enabled || this.cool > 0) return false;
    const goal = this.capped || this.target;
    if (this.capped && this.fps > this.capped * 1.15) this.capped = 0; // o limite externo sumiu
    // cortou três vezes e nada mudou: com quadros regulares o limite é do monitor;
    // quadros irregulares indicam máquina quente ou ocupada, e aí a qualidade continua reduzida
    if (this.cuts >= 3 && this.fps < goal * 0.87) { if (this.fps < this.ref * 1.06 && steady) { this.capped = this.fps; this.scale = this.saved.scale; this.step = this.saved.step; this.cuts = 0; this.cool = 3; return true; } this.cuts = 0; }
    if (this.fps < goal * 0.87) { if (!this.cuts++) { this.ref = this.fps; this.saved = { scale: this.scale, step: this.step }; } this.good = 0; this.cool = 2; if (this.scale > 0.74) this.scale -= this.fps < this.target * 0.6 ? 0.16 : 0.08; else if (this.step < FrameGovernor.STEPS) this.step++; else if (this.scale > 0.55) this.scale -= 0.07; else return false; this.failedUp++; return true; }
    this.cuts = 0; if (this.fps > goal * 0.97) { if (++this.good < 8 + this.failedUp * 6) return false; this.good = 0; this.cool = 3; if (this.step > 0) this.step--; else if (this.scale < 1) this.scale = Math.min(1, this.scale + 0.06); else return false; return true; } this.good = 0; return false;
  }
  /** Corta efeitos na ordem do menor impacto visual. */
  apply(q: Quality): Quality { const s = this.step, o = { ...q, scale: q.scale * this.scale }; if (s >= 1) { o.vol = Math.min(o.vol, 1) as 0 | 1; o.ao = Math.min(o.ao, 1) as 0 | 1; if (o.msaa) { o.msaa = 0; o.fxaa = true; } } if (s >= 2) { o.reflection = 0; o.shadow = Math.min(o.shadow, 1024); } if (s >= 3) { o.vol = 0; o.near *= 0.6; o.mid *= 0.7; o.particles *= 0.5; o.midShadow = false; } if (s >= 4) { o.ao = 0; o.motion = 0; o.snow *= 0.5; o.lod *= 0.7; } if (s >= 5) { o.shadowFar = 45; o.far *= 0.6; o.density *= 0.6; } return o; }
}
