import * as THREE from 'three';
import { canvas, canvasTex, normalFromHeight } from '../graphics/textures';
import { fillet } from './meshKit';
import { NUM_COLS, NUM_ROWS, TOP_MARKS as T } from './fiatUno';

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
    // faixas de rali
    const band = (pts: [number, number][], f: string) => { c.fillStyle = f; path(c, pts); c.fill(); };
    band([[1.95, 0.52], [0.95, 0.52], [-0.95, 0.94], [-1.95, 0.94], [-1.95, 0.80], [-1.02, 0.80], [0.66, 0.43], [1.95, 0.43]], 'rgba(18,58,128,.96)');
    band([[1.95, 0.42], [0.64, 0.42], [-1.04, 0.785], [-1.95, 0.785], [-1.95, 0.735], [-1.08, 0.735], [0.60, 0.375], [1.95, 0.375]], 'rgba(196,30,20,.96)');
    band([[1.95, 0.365], [0.585, 0.365], [-1.10, 0.722], [-1.95, 0.722], [-1.95, 0.690], [-1.12, 0.690], [0.56, 0.338], [1.95, 0.338]], 'rgba(236,172,18,.96)');
    const text = (s: string, z: number, y: number, px: number, col: string, st = '700', w?: number) => { c.font = `${st} ${px * S}px ${FF}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, X(z), Y(y), w ? w * S : undefined); };
    text('RALLY', 1.40, 0.745, 0.070, '#fff', 'italic 900'); text('ESCADAS', -1.37, 0.895, 0.062, '#fff', '900'); text('FORTE & RETA', -1.40, 0.845, 0.034, '#fff', '700');
    text('INSTALAÇÕES EM GERAL', -0.60, 0.545, 0.044, '#15181b', '900', 0.52); text('orçamento sem compromisso', -0.58, 0.505, 0.026, '#15181b', 'italic 600', 0.45);
    text('CAFÉ DA SERRA', 1.33, 0.675, 0.032, '#15181b', '800'); text('PNEUS NEVADA', -1.40, 0.625, 0.034, '#15181b', '900'); text('E. SILVA', -0.60, 0.957, 0.026, '#15181b', '700'); text('J. SOUZA', 0.20, 0.957, 0.026, '#15181b', '700');
    // vãos
    gap([[0.705, 0.345, 0.05], [0.765, 0.75], [0.775, 0.975, 0.02], [0.225, 1.352, 0.06], [0.05, 1.385, 0.1], [-0.292, 1.392, 0.02], [-0.292, 0.345, 0.04]]);
    gap([[-0.292, 1.392, 0.02], [-0.945, 1.388, 0.05], [-1.062, 0.97, 0.08], [-1.030, 0.76, 0.12], [-0.84, 0.60, 0.14], [-0.790, 0.345, 0.05], [-0.292, 0.345, 0.04]]);
    gap([[0.98, 0.935], [1.38, 0.868], [1.80, 0.765]], false); gap([[1.62, 0.79], [1.60, 0.53]], false); gap([[-1.525, 1.375], [-1.655, 0.985], [-1.675, 0.70]], false);
    if (!left) { h.fillStyle = '#767676'; h.strokeStyle = '#000'; h.lineWidth = 0.005 * S; h.beginPath(); h.roundRect(X(-1.50), Y(0.955), 0.13 * S, 0.12 * S, 0.02 * S); h.fill(); h.stroke(); c.strokeStyle = 'rgba(8,9,10,.85)'; c.lineWidth = 0.004 * S; c.beginPath(); c.roundRect(X(-1.50), Y(0.955), 0.13 * S, 0.12 * S, 0.02 * S); c.stroke(); }
    for (const z of [0.02, -0.63]) { c.fillStyle = '#111'; c.beginPath(); c.arc(X(z), Y(0.845), 0.008 * S, 0, 7); c.fill(); }
    c.restore(); h.restore();
  }
  // faixa superior: s = comprimento (→ traseira), k = largura
  const X = (s: number) => (s / T.SL) * W, Y = (k: number) => 2 * R + ((1 + (k * -1) * -1) / 2) * R, S = W / T.SL;
  const line = (p: [number, number][], w = 0.0062, close = false) => { for (const [g, col] of [[h, '#000'], [c, 'rgba(8,9,10,.9)']] as const) { g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); p.forEach(([s, k], i) => (i ? g.lineTo(X(s), Y(k)) : g.moveTo(X(s), Y(k)))); if (close) g.closePath(); g.stroke(); } };
  const hood = [T.S_HOOD + 0.02, T.S_WS0 - 0.05];
  c.fillStyle = 'rgba(18,58,128,.96)'; c.fillRect(X(hood[0] - 0.06), Y(-0.30), (hood[1] - hood[0] + 0.12) * S, Y(-0.12) - Y(-0.30)); c.fillStyle = 'rgba(196,30,20,.96)'; c.fillRect(X(hood[0] - 0.06), Y(-0.36), (hood[1] - hood[0] + 0.12) * S, Y(-0.315) - Y(-0.36));
  c.fillStyle = 'rgba(18,58,128,.96)'; c.fillRect(X(T.S_WS1 + 0.02), Y(-0.30), (T.S_HG0 - T.S_WS1 - 0.04) * S, Y(-0.12) - Y(-0.30)); c.fillStyle = 'rgba(196,30,20,.96)'; c.fillRect(X(T.S_WS1 + 0.02), Y(-0.36), (T.S_HG0 - T.S_WS1 - 0.04) * S, Y(-0.315) - Y(-0.36));
  line([[hood[0], -0.955], [hood[1], -0.955]]); line([[hood[0], 0.955], [hood[1], 0.955]]); line([[hood[0], -0.955], [hood[0], 0.955]]); line([[hood[1], -0.955], [hood[1], 0.955]]);
  line([[T.S_HG0 - 0.05, -1], [T.S_HG0 - 0.05, 1]]); line([[T.S_HG1 + 0.40, -1], [T.S_HG1 + 0.40, 1]]);
  for (const k of [-0.5, 0.5]) { h.strokeStyle = '#a8a8a8'; h.lineWidth = 0.03 * S; h.beginPath(); h.moveTo(X(hood[0] + 0.08), Y(k * 0.9)); h.lineTo(X(hood[1] - 0.06), Y(k)); h.stroke(); }
  // grelha de ventilação do capô (lado do passageiro), característica do Mille
  for (let i = 0; i < 7; i++) { const s = hood[1] - 0.16 + i * 0.016; for (const g of [h, c]) { g.fillStyle = g === h ? '#000' : 'rgba(6,7,8,.95)'; g.fillRect(X(s), Y(-0.86), 0.008 * S, Y(-0.52) - Y(-0.86)); } }
  const text = (s: string, a: number, k: number, px: number, col: string, st = '900', rev = false) => { c.save(); c.translate(X(a), Y(k)); c.rotate(rev ? -Math.PI / 2 : Math.PI / 2); c.font = `${st} ${px * S}px ${FF}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 0); c.restore(); };
  text('ESCADAS FORTE & RETA', T.S_WS1 + 0.075, 0, 0.070, '#fff', '900'); text('CAMPEONATO DE NEVE', hood[0] + 0.12, 0.42, 0.045, '#15181b', '800');
  text('MILLE', T.S_HG1 + 0.17, -0.42, 0.055, '#c9ced2', 'italic 900', true); text('UNO', T.S_HG1 + 0.17, 0.42, 0.055, '#c9ced2', 'italic 900', true); text('NÃO BUZINE: MOTORISTA EM TREINAMENTO', T.S_HG1 + 0.08, 0, 0.030, '#15181b', '800', true);
  c.fillStyle = '#0a0b0c'; c.beginPath(); c.roundRect(X(T.S_HG1 + 0.225), Y(-0.12), 0.035 * S, Y(0.12) - Y(-0.12), 0.01 * S); c.fill();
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
