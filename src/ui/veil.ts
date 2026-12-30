import { h } from './dom';

/** Cobre só a cena 3D enquanto outra pista carrega; os menus continuam usáveis por cima. */
export class Veil {
  private bar = h('i'); private title = h('b'); private text = h('span'); private el = h('div', { class: 'veil', role: 'status', 'aria-live': 'polite' }, h('div', {}, this.title, this.text, h('div', { class: 'bar' }, this.bar))); private cap = h('div', { class: 'caption', hidden: true });
  constructor(after: HTMLElement) { after.after(this.el, this.cap); }
  show(title: string) { this.title.textContent = title; this.el.classList.add('on'); this.caption(''); this.step(0, 'Carregando a pista'); }
  step(p: number, t: string) { this.bar.style.width = `${Math.round(p * 100)}%`; this.text.textContent = t; }
  fail(title: string, retry: () => void) { this.title.textContent = title; this.text.replaceChildren(h('button', { class: 'btn', onclick: retry }, 'Tentar de novo')); this.el.classList.add('on'); }
  hide() { this.el.classList.remove('on'); }
  get visible() { return this.el.classList.contains('on'); }
  /** Legenda da prévia: lugar e destaque. Vazia, some. */
  caption(place: string, what = '') { this.cap.hidden = !place; this.cap.replaceChildren(h('b', {}, place), h('span', {}, what)); }
  /** Largura do painel à esquerda, para centralizar na parte livre. */
  inset(px: number) { for (const e of [this.el, this.cap]) e.style.setProperty('--left', `${px}px`); }
}
