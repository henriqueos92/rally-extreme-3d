type Kid = Node | string | null | undefined | false;
/** Cria elementos; textos entram sempre como texto, nunca como HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, p: Record<string, any> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c) e.append(c); return e;
}
export const fmt = (ticks: number, sign = false) => { const n = Math.abs(ticks) / 60, m = Math.floor(n / 60), s = (n % 60).toFixed(2).padStart(5, '0').replace('.', ','); return `${sign ? (ticks < 0 ? '−' : '+') : ''}${m ? `${m}:` : sign ? '' : '0:'}${m || !sign ? s : s.replace(/^0(\d)/, '$1')}`; };
export const ord = (n: number) => `${n}º`;
export function toast(t: string) { const b = document.getElementById('toasts')!, d = h('div', {}, t); b.append(d); while (b.children.length > 4) b.firstChild!.remove(); setTimeout(() => d.remove(), 3800); }
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
