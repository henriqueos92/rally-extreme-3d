/** Monumentos: ocupação, colisão e piso ao redor. O desenho fica no cliente (src/environments/landmarks). */
export type LandmarkType = 'eiffel' | 'louvre' | 'sainte-chapelle' | 'arco' | 'coliseu' | 'trevi' | 'sao-pedro' | 'sistina' | 'aqueduto' | 'castelo' | 'piramide' | 'esfinge' | 'mao' | 'moai' | 'petra' | 'rainha' | 'fonte' | 'basilica' | 'arco-roma' | 'templo' | 'escadaria' | 'campanario';
export interface LandmarkDef {
  type: LandmarkType; name?: string; s?: number;
  /** Posição no mundo, ou presa à pista: fração do percurso e deslocamento lateral. */
  x?: number; z?: number; yaw?: number; at?: number; lat?: number; turn?: number;
}
/** Peça sólida no referencial do monumento (+z = frente): centro, meias medidas, altura; `tip` = pirâmide. */
export interface Solid { x: number; z: number; hx: number; hz: number; h: number; yaw?: number; tip?: boolean }
export interface LandmarkInfo { name: string; hx: number; hz: number; pad: 'pedra' | 'saibro' | 'areia' | null; solids: Solid[] }

const box = (x: number, z: number, hx: number, hz: number, h: number, yaw = 0): Solid => ({ x, z, hx, hz, h, yaw });
const four = (c: number, h: number, t: number) => [box(c, c, h, h, t), box(-c, c, h, h, t), box(c, -c, h, h, t), box(-c, -c, h, h, t)];
export const COLOSSEUM = { a: 94, b: 78 };
const ring = () => { const o: Solid[] = [], n = 28; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * Math.PI * 2, x = Math.cos(t) * (COLOSSEUM.a - 5), z = Math.sin(t) * (COLOSSEUM.b - 5), tx = -Math.sin(t) * COLOSSEUM.a, tz = Math.cos(t) * COLOSSEUM.b; o.push(box(x, z, 5, (Math.hypot(tx, tz) * Math.PI) / n + 0.6, 40, Math.atan2(tx, tz))); } return o; };
/** Vão livre do aqueduto sobre a pista e distância entre os pilares seguintes. */
export const AQUEDUCT = { span: 9.6, step: 9, arches: 7 };
export const LANDMARKS: Record<LandmarkType, LandmarkInfo> = {
  eiffel: { name: 'Torre Eiffel', hx: 63, hz: 63, pad: 'saibro', solids: four(50, 12.5, 60) },
  louvre: { name: 'Museu do Louvre', hx: 90, hz: 58, pad: 'pedra', solids: [box(0, -42, 86, 12, 24), box(74, 8, 12, 42, 24), box(-74, 8, 12, 42, 24), { ...box(0, 14, 17, 17, 21), tip: true }] },
  'sainte-chapelle': { name: 'Sainte-Chapelle', hx: 15, hz: 27, pad: 'pedra', solids: [box(0, 0, 10.5, 22, 30)] },
  arco: { name: 'Arco do Triunfo', hx: 24, hz: 13, pad: 'pedra', solids: [box(15.4, 0, 7.4, 11, 50), box(-15.4, 0, 7.4, 11, 50)] },
  coliseu: { name: 'Coliseu', hx: 98, hz: 82, pad: 'pedra', solids: ring() },
  trevi: { name: 'Fontana di Trevi', hx: 27, hz: 22, pad: 'pedra', solids: [box(0, -12, 23, 6, 26), box(0, 4, 19, 10, 1.1)] },
  'sao-pedro': { name: 'Basílica de São Pedro', hx: 40, hz: 62, pad: 'pedra', solids: [box(0, -8, 36, 48, 30), box(0, 55, 1.8, 1.8, 25)] },
  sistina: { name: 'Capela Sistina', hx: 11, hz: 24, pad: 'pedra', solids: [box(0, 0, 7.6, 20.6, 20)] },
  aqueduto: { name: 'Aqueduto romano', hx: AQUEDUCT.span + 3 + AQUEDUCT.arches * AQUEDUCT.step, hz: 4, pad: null, solids: [1, -1].flatMap((s) => Array.from({ length: AQUEDUCT.arches }, (_, i) => box(s * (AQUEDUCT.span + 1.5 + i * AQUEDUCT.step), 0, 1.5, 1.7, 14))) },
  castelo: { name: "Castelo Sant'Angelo", hx: 36, hz: 36, pad: 'pedra', solids: [box(0, 0, 33, 33, 10), box(0, 0, 25, 25, 24, Math.PI / 4)] },
  piramide: { name: 'Pirâmides de Gizé', hx: 116, hz: 116, pad: 'areia', solids: [{ ...box(0, 0, 115, 115, 146), tip: true }] },
  esfinge: { name: 'Esfinge', hx: 13, hz: 40, pad: 'areia', solids: [box(0, -4, 7, 22, 12), box(5, 27, 2.6, 11, 4), box(-5, 27, 2.6, 11, 4)] },
  mao: { name: 'Mão do Deserto', hx: 8, hz: 6, pad: 'areia', solids: [box(0, 0, 4.6, 1.8, 9)] },
  moai: { name: 'Moai', hx: 3, hz: 3, pad: null, solids: [box(0, 0, 1.6, 1.5, 7)] },
  rainha: { name: 'Pirâmides das Rainhas', hx: 15, hz: 15, pad: 'areia', solids: [{ ...box(0, 0, 13.5, 13.5, 17), tip: true }] },
  fonte: { name: 'Fonte', hx: 7, hz: 7, pad: 'pedra', solids: [box(0, 0, 6, 6, 1.2), box(0, 0, 4.6, 4.6, 1.2, Math.PI / 4)] },
  basilica: { name: 'Basílica de Maxêncio', hx: 36, hz: 14, pad: 'saibro', solids: [box(0, -7, 35, 6, 27), ...[-34, -11.5, 11.5, 34].map((x) => box(x, 3, 1.8, 7, 27))] },
  'arco-roma': { name: 'Fórum Romano', hx: 13, hz: 6, pad: 'saibro', solids: [box(8.6, 0, 3.4, 4.6, 20), box(-8.6, 0, 3.4, 4.6, 20)] },
  templo: { name: 'Templo de Castor e Pólux', hx: 9, hz: 6, pad: 'saibro', solids: [box(0, 0, 7.5, 3, 4)] },
  escadaria: { name: 'Escadaria da Praça de Espanha', hx: 20, hz: 28, pad: 'pedra', solids: [box(0, -20, 15, 8, 38), box(0, -4, 17, 9, 9), box(0, 9, 16, 5, 4.5), box(0, 17, 14, 4, 1.8)] },
  campanario: { name: 'Campanário', hx: 6, hz: 14, pad: 'pedra', solids: [box(0, 0, 2.6, 2.6, 34), box(0, -8, 5.5, 6, 13)] },
  petra: { name: 'Petra', hx: 30, hz: 12, pad: 'areia', solids: [box(0, -5, 28, 6, 45)] },
};

/** Prédios comuns por cidade: largura, profundidade e altura até a cornija. */
export type City = 'paris' | 'roma';
export const BUILDINGS: Record<City, [number, number, number][]> = {
  paris: [[21, 13, 19.5], [26, 14, 19.5], [16, 13, 16.5], [30, 15, 23]],
  roma: [[17, 13, 14.5], [23, 14, 17.5], [13, 12, 11.5], [27, 15, 14.5]],
};
