import type { Theme } from '../../shared/surfaces';
import { WEATHER, type WeatherLook } from '../graphics/lighting';

/** Aparência de cada cenário. Cores de partículas e sujeira em espaço linear. */
export interface ThemeArt {
  steps: [string, string, string, string, string]; weather: Record<string, string>; puff: number[]; dust: number[]; grime: number[];
  /** O que cobre o topo de rochas e objetos (neve, areia) e quanto. */
  cap: number[]; capAmount: number; rock: [number[], number[]]; fall: 'neve' | 'chuva' | 'areia'; look: Record<string, Partial<WeatherLook>>;
}
export const ART: Record<Theme, ThemeArt> = {
  neve: {
    steps: ['Congelando o lago', 'Acendendo o sol de inverno', 'Espalhando neve na serra', 'Plantando pinheiros', 'Chamando a torcida'], weather: { limpo: 'Céu limpo', nublado: 'Nublado', nevasca: 'Nevasca', entardecer: 'Entardecer' },
    puff: [0.93, 0.95, 0.98], dust: [0.34, 0.26, 0.19], grime: [0.70, 0.745, 0.80], cap: [0.88, 0.92, 0.97], capAmount: 1, rock: [[0.085, 0.088, 0.095], [0.27, 0.26, 0.25]], fall: 'neve', look: {},
  },
  cidade: {
    steps: ['Fechando as ruas', 'Abrindo as janelas', 'Assentando paralelepípedos', 'Podando as árvores', 'Erguendo os monumentos'], weather: { limpo: 'Céu limpo', nublado: 'Nublado', nevasca: 'Chuva', entardecer: 'Entardecer' },
    puff: [0.50, 0.44, 0.35], dust: [0.42, 0.35, 0.26], grime: [0.20, 0.17, 0.135], cap: [0.4, 0.4, 0.4], capAmount: 0, rock: [[0.12, 0.11, 0.10], [0.32, 0.29, 0.25]], fall: 'chuva', look: {
      limpo: { sun: [1, 0.90, 0.75], sunI: 5.0, elev: 33, zenith: [0.085, 0.21, 0.50], horizon: [0.50, 0.63, 0.80], cover: 0.40, fog: [0.50, 0.59, 0.70], fogD: 0.00075, snow: 0, exposure: 0.78, temp: 0.04, env: 1.75, vol: 0.22, ground: [1.0, 0.93, 0.82] },
      nublado: { fog: [0.52, 0.56, 0.60], fogD: 0.0016, snow: 0, exposure: 0.95, env: 1.25, ground: [1, 0.96, 0.9] },
      nevasca: { sunI: 0.55, zenith: [0.27, 0.30, 0.35], horizon: [0.40, 0.44, 0.49], fog: [0.38, 0.42, 0.46], fogD: 0.0036, snow: 0.85, wind: 3, exposure: 1.10, wet: 1 },
      entardecer: { elev: 9, fog: [0.42, 0.34, 0.38], fogD: 0.0011, snow: 0, exposure: 1.05, env: 1.45, vol: 0.55, ground: [1, 0.86, 0.72] },
    },
  },
  deserto: {
    steps: ['Aquecendo a areia', 'Subindo o sol do meio-dia', 'Soprando as dunas', 'Plantando tamareiras', 'Esculpindo os monumentos'], weather: { limpo: 'Céu limpo', nublado: 'Céu velado', nevasca: 'Tempestade de areia', entardecer: 'Entardecer' },
    puff: [0.62, 0.45, 0.28], dust: [0.52, 0.37, 0.23], grime: [0.44, 0.31, 0.19], cap: [0.60, 0.43, 0.25], capAmount: 0.75, rock: [[0.17, 0.095, 0.055], [0.46, 0.29, 0.17]], fall: 'areia', look: {
      limpo: { sun: [1, 0.91, 0.76], sunI: 5.4, elev: 38, zenith: [0.045, 0.155, 0.46], horizon: [0.46, 0.60, 0.76], cover: 0.36, fog: [0.62, 0.58, 0.52], fogD: 0.00048, snow: 0, heat: 1, exposure: 0.80, temp: 0.06, contrast: 1.14, sat: 1.18, env: 1.05, vol: 0.2, ground: [1.0, 0.76, 0.50] },
      nublado: { zenith: [0.40, 0.42, 0.44], horizon: [0.66, 0.62, 0.55], fog: [0.62, 0.56, 0.47], fogD: 0.0019, sunI: 2.2, heat: 0.45, snow: 0.12, exposure: 0.76, temp: 0.03, ground: [1.0, 0.78, 0.54] },
      nevasca: { sun: [1, 0.72, 0.42], sunI: 1.1, zenith: [0.46, 0.34, 0.21], horizon: [0.60, 0.43, 0.26], fog: [0.60, 0.42, 0.25], fogD: 0.0095, snow: 0.8, wind: 13, exposure: 0.84, temp: 0.04, sat: 0.95, ground: [1, 0.72, 0.44] },
      entardecer: { elev: 11, zenith: [0.07, 0.10, 0.26], horizon: [0.80, 0.42, 0.24], fog: [0.52, 0.33, 0.27], cover: 0.35, fogD: 0.0012, snow: 0, exposure: 0.88, ground: [1, 0.70, 0.46] },
    },
  },
};
/** Luz própria de cada cidade sobre o tempo escolhido: fim de tarde alaranjado em Paris, hora dourada em Roma. */
const LOCAL: Record<string, Record<string, Partial<WeatherLook>>> = {
  paris: {
    limpo: { sun: [1, 0.74, 0.47], sunI: 5.0, elev: 19, zenith: [0.15, 0.23, 0.42], horizon: [0.95, 0.56, 0.30], cover: 0.08, fog: [0.66, 0.42, 0.27], fogD: 0.00046, exposure: 0.86, temp: 0.06, contrast: 1.11, sat: 1.20, env: 1.65, vol: 0.14, ground: [1, 0.86, 0.68] },
    entardecer: { sun: [1, 0.52, 0.22], sunI: 4.2, elev: 9, zenith: [0.22, 0.20, 0.30], horizon: [1.05, 0.52, 0.24], cover: 0.30, fog: [0.62, 0.32, 0.18], fogD: 0.0006, vol: 0.22, exposure: 0.88, temp: 0.08, contrast: 1.18, sat: 1.28, env: 1.35 },
  },
  roma: { limpo: { sun: [1, 0.80, 0.52], sunI: 5.6, elev: 25, zenith: [0.055, 0.19, 0.47], horizon: [0.52, 0.66, 0.80], cover: 0.20, fog: [0.62, 0.58, 0.52], fogD: 0.00058, exposure: 0.76, temp: 0.07, contrast: 1.14, sat: 1.12, env: 1.4, vol: 0.12, ground: [1, 0.86, 0.66] } },
};
export const themeLook = (t: Theme, weather: string, track = ''): WeatherLook => { const k = weather in WEATHER ? weather : 'limpo'; return { ...WEATHER[k], ...ART[t].look[k], ...LOCAL[track]?.[k] }; };
