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
