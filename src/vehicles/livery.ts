import * as THREE from 'three';
import { canvas, canvasTex, normalFromHeight } from '../graphics/textures';
import { fillet } from './meshKit';
import { NUM_COLS, NUM_ROWS } from './fiatUno';
import { DOOR_F, DOOR_R, HATCH_K, HOOD_K, TOP_MARKS as T } from './unoShape';

export const BODY_COLORS = [0xe9ebe8, 0xa50f0c, 0x1a4f9c, 0xe0a80c, 0x1c6b3a, 0x2a2d31, 0xd6560f, 0x7fb2c9];
export const COLOR_NAMES = ['Branco Banchisa', 'Vermelho Modena', 'Azul Oficina', 'Amarelo Firma', 'Verde Serra', 'Cinza Asfalto', 'Laranja Neon', 'Azul Gelo'];

/** Decalques (RGBA) e relevo da carroceria: vãos de portas, capô, tampa, bocal e patrocínios. */
export function makeLivery(size: number) {
  const W = size, H = size, R = H / 3, [cc, c] = canvas(W, H), [hc, h] = canvas(W, H);
  h.fillStyle = '#808080'; h.fillRect(0, 0, W, H);
  const FF = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  for (const row of [0, 1]) {
    const left = row === 0, X = (z: number) => (left ? 1 - (z + 1.95) / 3.9 : (z + 1.95) / 3.9) * W, Y = (y: number) => row * R + (1 - (y - 0.2) / 1.3) * R, S = W / 3.9;
    const path = (g: CanvasRenderingContext2D, p: [number, number, number?][], close = true) => { g.beginPath(); fillet(p, close).forEach(([z, y], i) => (i ? g.lineTo(X(z), Y(y)) : g.moveTo(X(z), Y(y)))); if (close) g.closePath(); };
    const gap = (p: [number, number, number?][], close = true) => { h.strokeStyle = '#000'; h.lineWidth = 0.0065 * S; path(h, p, close); h.stroke(); c.strokeStyle = 'rgba(8,9,10,.92)'; c.lineWidth = 0.0052 * S; path(c, p, close); c.stroke(); c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = 0.022 * S; c.stroke(); };
    c.save(); c.beginPath(); c.rect(0, row * R, W, R); c.clip(); h.save(); h.beginPath(); h.rect(0, row * R, W, R); h.clip();
    // faixa da firma: três filetes baixos, com a carroceria lisa acima do friso
    const band = (y: number, w: number, f: string) => { c.fillStyle = f; path(c, [[1.95, y], [-1.95, y + 0.0], [-1.95, y - w], [1.95, y - w]]); c.fill(); };
    band(0.545, 0.046, 'rgba(18,58,128,.96)'); band(0.492, 0.016, 'rgba(196,30,20,.96)'); band(0.470, 0.009, 'rgba(236,172,18,.96)');
    const text = (s: string, z: number, y: number, px: number, col: string, st = '700', w?: number) => { c.font = `${st} ${px * S}px ${FF}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, X(z), Y(y), w ? w * S : undefined); };
    c.fillStyle = 'rgba(243,243,239,.97)'; c.beginPath(); c.roundRect(X(-0.655) - 0.275 * S, Y(0.862), 0.55 * S, Y(0.652) - Y(0.862), 0.02 * S); c.fill(); // adesivo branco: legível em qualquer cor
    text('ESCADAS', -0.655, 0.800, 0.088, '#123a80', 'italic 900', 0.50); text('FORTE & RETA', -0.655, 0.735, 0.050, '#c41e14', '900', 0.48); text('INSTALAÇÕES EM GERAL', -0.600, 0.678, 0.028, '#15181b', '800', 0.46);
    text('PNEUS NEVADA', 0.36, 0.425, 0.040, '#15181b', '900'); text('CAFÉ DA SERRA', -0.52, 0.425, 0.036, '#15181b', '800'); text('E. SILVA', -0.60, 0.950, 0.022, '#15181b', '700'); text('J. SOUZA', 0.24, 0.950, 0.022, '#15181b', '700');
    // vãos das portas (mesmas linhas de corte da malha)
    gap(DOOR_F); gap(DOOR_R);
    c.restore(); h.restore();
  }
  // faixa superior: s = comprimento (→ traseira), k = largura
  const X = (s: number) => (s / T.SL) * W, Y = (k: number) => 2 * R + ((1 + (k * -1) * -1) / 2) * R, S = W / T.SL;
  const line = (p: [number, number][], w = 0.0062, close = false) => { for (const [g, col] of [[h, '#000'], [c, 'rgba(8,9,10,.9)']] as const) { g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); p.forEach(([s, k], i) => (i ? g.lineTo(X(s), Y(k)) : g.moveTo(X(s), Y(k)))); if (close) g.closePath(); g.stroke(); } };
  const hood = [T.S_LIP, T.S_COWL];
  line([[hood[0], -HOOD_K], [hood[1], -HOOD_K]], 0.005); line([[hood[0], HOOD_K], [hood[1], HOOD_K]], 0.005); line([[hood[1], -HOOD_K], [hood[1], HOOD_K]], 0.005);
  line([[T.S_HATCH, -HATCH_K], [T.S_HATCH, HATCH_K]], 0.005); line([[T.S_HATCH, -HATCH_K], [T.SL, -HATCH_K]], 0.005); line([[T.S_HATCH, HATCH_K], [T.SL, HATCH_K]], 0.005);
  // grelha de ventilação do capô (lado do passageiro), característica do Mille
  for (let i = 0; i < 7; i++) { const s = hood[1] - 0.16 + i * 0.016; for (const g of [h, c]) { g.fillStyle = g === h ? '#000' : 'rgba(6,7,8,.95)'; g.fillRect(X(s), Y(-0.86), 0.008 * S, Y(-0.52) - Y(-0.86)); } }
  const text = (s: string, a: number, k: number, px: number, col: string, st = '900', rev = false) => { c.save(); c.translate(X(a), Y(k)); c.rotate(rev ? -Math.PI / 2 : Math.PI / 2); c.font = `${st} ${px * S}px ${FF}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 0); c.restore(); };
  c.fillStyle = 'rgba(18,58,128,.96)'; c.fillRect(X(T.S_HG1 + 0.188), Y(-0.40), 0.054 * S, Y(0.40) - Y(-0.40));
  c.fillStyle = 'rgba(18,58,128,.96)'; c.fillRect(X(T.S_WS1 + 0.040), Y(-0.62), 0.090 * S, Y(0.62) - Y(-0.62));
  text('RALLY EXTREME 3D', T.S_WS1 + 0.085, 0, 0.066, '#f3f3ef', 'italic 900'); text('ESCADAS FORTE & RETA', T.S_HG1 + 0.215, 0, 0.034, '#f3f3ef', '900', true);
  c.fillStyle = '#0a0b0c'; c.fillRect(0, H - 24, 24, 24); // cor das dobras da chapa (uv 0,001): vãos e recortes escuros
  return { map: canvasTex(cc), normal: normalFromHeight(hc, 1.1) };
}

/** Atlas com os números de porta de 1 a 32. */
export function makeNumbers() {
  const cw = 256, ch = 154, [k, c] = canvas(cw * NUM_COLS, ch * NUM_ROWS);
  for (let i = 0; i < NUM_COLS * NUM_ROWS; i++) {
    const x = (i % NUM_COLS) * cw, y = Math.floor(i / NUM_COLS) * ch; c.fillStyle = '#f4f4f0'; c.fillRect(x, y, cw, ch); c.fillStyle = '#b3150f'; c.fillRect(x, y, cw, 24); c.fillStyle = '#fff'; c.font = '900 17px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RALLY EXTREME 3D', x + cw / 2, y + 13);
    c.fillStyle = '#101214'; c.font = '900 118px "Arial Narrow", Arial, sans-serif'; c.fillText(String(i + 1), x + cw / 2, y + 94); c.strokeStyle = '#101214'; c.lineWidth = 4; c.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
  }
  return canvasTex(k);
}
