import type { CarInput } from '../../shared/vehicle';
import type { Action, Settings } from './settings';

/** Teclado, gamepad e toque unificados em um único CarInput. */
export class Input {
  private down = new Set<string>(); private steer = 0; private thr = 0; private brk = 0; private padPrev: boolean[] = []; private touch = { left: false, right: false, throttle: false, brake: false, handbrake: false };
  onAction?: (a: 'camera' | 'pause' | 'prev' | 'next') => void; enabled = false; /** Assistindo: as teclas de direção trocam de carro. */ watching = false; private wantReset = false; capture: ((code: string) => void) | null = null; gamepad = false;
  constructor(private s: Settings) {
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      if ((e.target as HTMLElement)?.matches?.('input,select,textarea')) return;
      if (e.repeat) { if (this.enabled && this.owns(e.code)) e.preventDefault(); return; }
      this.down.add(e.code); if (this.is('pause', e.code)) this.onAction?.('pause'); if (this.watching) { const a = this.is('left', e.code) ? 'prev' : this.is('right', e.code) ? 'next' : this.is('camera', e.code) ? 'camera' : null; if (a) { e.preventDefault(); this.onAction?.(a); } return; } if (!this.enabled) return;
      if (this.is('camera', e.code)) this.onAction?.('camera'); if (this.is('reset', e.code)) this.wantReset = true; if (this.owns(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.down.clear());
  }
  private is(a: Action, code: string) { return this.s.keys[a].includes(code); }
  private owns(code: string) { return Object.values(this.s.keys).some((k) => k.includes(code)); }
  private held(a: Action) { return this.s.keys[a].some((k) => this.down.has(k)); }
  get lookBack() { return this.enabled && (this.held('lookback') || !!this.pad()?.buttons[4]?.pressed); }
  private pad() { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') return p; return null; }
  bindTouch(el: HTMLElement) {
    for (const b of el.querySelectorAll<HTMLElement>('[data-touch]')) { const k = b.dataset.touch as keyof typeof this.touch, set = (v: boolean) => (e: PointerEvent) => { e.preventDefault(); this.touch[k] = v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(n, set(false)); }
  }
  /** Botões do gamepad com efeito único; chamado uma vez por quadro. */
  poll() { const p = this.pad(); this.gamepad = !!p; if (!p) { this.padPrev = []; return; } const now = p.buttons.map((b) => b.pressed), hit = (i: number) => now[i] && !this.padPrev[i]; if (this.enabled) { if (hit(3)) this.onAction?.('camera'); if (hit(1)) this.wantReset = true; } if (this.watching) { if (hit(3)) this.onAction?.('camera'); if (hit(14) || hit(4)) this.onAction?.('prev'); if (hit(15) || hit(5)) this.onAction?.('next'); } if (hit(9)) this.onAction?.('pause'); this.padPrev = now; }
  /** Uma leitura por tick fixo, com suavização da direção digital. */
  read = (): CarInput => {
    if (!this.enabled) { this.steer = this.thr = this.brk = 0; this.wantReset = false; return { throttle: 0, brake: 0, steer: 0, handbrake: false, reset: false }; }
    const t = this.touch, l = this.held('left') || t.left, r = this.held('right') || t.right, want = (l ? 1 : 0) - (r ? 1 : 0), k = this.s.steer, rate = (want === 0 ? 0.13 : want * this.steer < 0 ? 0.16 : 0.062) * k;
    this.steer += Math.max(-rate, Math.min(rate, want - this.steer)); const th = this.held('throttle') || t.throttle ? 1 : 0, br = this.held('brake') || t.brake ? 1 : 0; this.thr += Math.max(-0.2, Math.min(0.12, th - this.thr)); this.brk += Math.max(-0.25, Math.min(0.12, br - this.brk));
    let steer = this.steer, throttle = this.thr, brake = this.brk, handbrake = this.held('handbrake') || t.handbrake; const p = this.pad();
    if (p) { const a = p.axes[0] ?? 0, m = Math.max(0, Math.abs(a) - 0.10) / 0.90; if (m > 0) steer = -Math.sign(a) * m ** (1.7 / Math.max(0.5, k)); throttle = Math.max(throttle, p.buttons[7]?.value ?? 0); brake = Math.max(brake, p.buttons[6]?.value ?? 0); handbrake ||= !!p.buttons[0]?.pressed; if (p.buttons[14]?.pressed) steer = 1; if (p.buttons[15]?.pressed) steer = -1; }
    const reset = this.wantReset; this.wantReset = false; return { throttle, brake, steer, handbrake, reset };
  };
}
export const keyName = (c: string) => ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espaço', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.', ControlLeft: 'Ctrl', Enter: 'Enter', Tab: 'Tab' } as Record<string, string>)[c] ?? c.replace(/^Key|^Digit/, '');
