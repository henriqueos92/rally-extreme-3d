/** Superfícies: a ordem dos quatro primeiros pesos segue os canais RGBA da máscara do terreno. */
export interface Surface {
  name: string;
  /** Coeficiente de atrito de pico com pneu de neve cravejado. */
  mu: number;
  /** Escorregamento longitudinal e angular (rad) no pico. */
  kPeak: number; aPeak: number;
  /** Fração do pico mantida em escorregamento total. */
  slide: number;
  /** Resistência ao rolamento (N por N de carga) e arrasto viscoso (N·s/m por N). */
  roll: number; drag: number;
  /** Amplitude das irregularidades (m). */
  bump: number;
}
export const PACKED = 0, ICE = 1, ASPHALT = 2, DIRT = 3, POWDER = 4;
export const SURFACES: Surface[] = [
  { name: 'Neve compactada', mu: 0.78, kPeak: 0.16, aPeak: 0.17, slide: 0.86, roll: 0.022, drag: 0.0004, bump: 0.014 },
  { name: 'Gelo', mu: 0.36, kPeak: 0.10, aPeak: 0.11, slide: 0.78, roll: 0.012, drag: 0, bump: 0.003 },
  { name: 'Asfalto', mu: 1.0, kPeak: 0.10, aPeak: 0.12, slide: 0.80, roll: 0.014, drag: 0, bump: 0.003 },
  { name: 'Terra', mu: 0.86, kPeak: 0.17, aPeak: 0.17, slide: 0.88, roll: 0.026, drag: 0.0004, bump: 0.020 },
  { name: 'Neve fofa', mu: 0.50, kPeak: 0.24, aPeak: 0.24, slide: 0.94, roll: 0.075, drag: 0.0065, bump: 0.030 },
];

export type Theme = 'neve' | 'cidade' | 'deserto';
/** Mesmos cinco canais, outro piso. Na cidade: asfalto, calçada, paralelepípedo, saibro e grama. */
const CITY: Surface[] = [
  { name: 'Asfalto', mu: 1.0, kPeak: 0.10, aPeak: 0.12, slide: 0.80, roll: 0.014, drag: 0, bump: 0.004 },
  { name: 'Calçada de pedra', mu: 0.92, kPeak: 0.11, aPeak: 0.13, slide: 0.80, roll: 0.016, drag: 0, bump: 0.008 },
  { name: 'Paralelepípedo', mu: 0.86, kPeak: 0.12, aPeak: 0.14, slide: 0.82, roll: 0.020, drag: 0, bump: 0.013 },
  { name: 'Saibro', mu: 0.76, kPeak: 0.17, aPeak: 0.17, slide: 0.88, roll: 0.026, drag: 0.0004, bump: 0.014 },
  { name: 'Grama', mu: 0.56, kPeak: 0.20, aPeak: 0.20, slide: 0.90, roll: 0.045, drag: 0.0040, bump: 0.022 },
];
/** No deserto: areia batida, areia solta, asfalto empoeirado, cascalho e areia fofa. */
const DESERT: Surface[] = [
  { name: 'Areia batida', mu: 0.82, kPeak: 0.16, aPeak: 0.17, slide: 0.87, roll: 0.022, drag: 0.0004, bump: 0.015 },
  { name: 'Areia solta', mu: 0.60, kPeak: 0.22, aPeak: 0.22, slide: 0.92, roll: 0.045, drag: 0.0030, bump: 0.022 },
  { name: 'Asfalto empoeirado', mu: 0.94, kPeak: 0.11, aPeak: 0.13, slide: 0.80, roll: 0.014, drag: 0, bump: 0.004 },
  { name: 'Cascalho', mu: 0.74, kPeak: 0.18, aPeak: 0.18, slide: 0.88, roll: 0.028, drag: 0.0006, bump: 0.022 },
  { name: 'Areia fofa', mu: 0.50, kPeak: 0.25, aPeak: 0.25, slide: 0.94, roll: 0.075, drag: 0.0065, bump: 0.030 },
];
export const SURFACE_SETS: Record<Theme, Surface[]> = { neve: SURFACES, cidade: CITY, deserto: DESERT };
/** Comportamento de som, partículas e marcas de pneu de cada canal, na escala dos pisos de neve. */
export const SURFACE_FX: Record<Theme, number[]> = { neve: [PACKED, ICE, ASPHALT, DIRT, POWDER], cidade: [ASPHALT, ASPHALT, ASPHALT, DIRT, DIRT], deserto: [DIRT, POWDER, ASPHALT, DIRT, POWDER] };
