import { ASPHALT, DIRT, ICE, PACKED } from './surfaces';

export interface TrackDef {
  id: string; name: string; description: string; seed: number;
  /** x, z, altitude, meia largura */
  points: [number, number, number, number][];
  /** Trechos por fração do percurso: início, fim, superfície */
  spans: [number, number, number][];
  /** Rampas: fração, altura (m), comprimento da subida, comprimento da descida */
  jumps: [number, number, number, number][];
  lake?: { x: number; z: number; rx: number; rz: number; level: number };
  /** Posição da linha de largada ao longo do ponto de controle 0 (m) */
  startOffset: number;
  defaultLaps: number;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'serra-branca', name: 'Serra Branca', seed: 1407,
    description: 'Floresta, serra e a travessia do lago congelado.',
    points: [
      [-60, -382, 30, 7.5], [60, -384, 30, 7.5], [180, -370, 32.5, 6], [290, -310, 40, 5.5], [330, -210, 48, 5.2], [270, -128, 56, 6],
      [185, -150, 60, 5.2], [110, -205, 63, 5.5], [45, -150, 66, 6], [90, -70, 70, 5.2], [190, -30, 74, 5], [300, 20, 72, 5.2],
      [350, 120, 62, 5.5], [310, 220, 50, 5.8], [210, 255, 40, 5.2], [130, 205, 33, 5.2], [50, 190, 26, 5.5], [-40, 235, 19.5, 7],
      [-140, 265, 18, 9], [-240, 230, 18, 9], [-305, 150, 20.5, 6], [-272, 62, 28, 5.6], [-185, 25, 36, 5.4], [-110, 85, 41, 6.2],
      [-35, 60, 45, 6], [-55, -30, 47, 5.2], [-150, -80, 44, 5.2], [-250, -90, 40, 5.4], [-340, -150, 36, 5.6], [-372, -250, 32, 6],
      [-310, -350, 30, 6.4], [-190, -379, 30, 7.5],
    ],
    spans: [[0, 0.05, ASPHALT], [0.29, 0.355, DIRT], [0.68, 0.72, DIRT], [0.79, 0.83, ICE], [0.955, 1, ASPHALT]],
    jumps: [[0.105, 1.0, 16, 9], [0.335, 1.25, 18, 9], [0.47, 0.9, 14, 8], [0.79, 1.1, 16, 9]],
    lake: { x: -165, z: 245, rx: 135, rz: 78, level: 18 },
    startOffset: 95, defaultLaps: 2,
  },
  {
    id: 'vale-do-gelo', name: 'Vale do Gelo', seed: 9021,
    description: 'Circuito curto e veloz em volta do lago, com muito gelo.',
    points: [
      [-80, -250, 24, 7.5], [40, -254, 24, 7.5], [150, -235, 26, 6.5], [240, -170, 31, 6], [255, -70, 35, 6], [190, 0, 33, 6],
      [120, 40, 27, 6.5], [90, 120, 22, 7], [20, 185, 20, 9], [-80, 190, 20, 10], [-165, 140, 20, 9], [-190, 50, 21.5, 7],
      [-130, -20, 26, 6], [-150, -95, 29, 6], [-235, -120, 28, 6], [-275, -185, 25, 6.4], [-205, -246, 24, 7.5],
    ],
    spans: [[0, 0.07, ASPHALT], [0.27, 0.31, ICE], [0.66, 0.72, ICE], [0.93, 1, ASPHALT], [0.34, 0.36, PACKED]],
    jumps: [[0.2, 0.9, 15, 9], [0.76, 1.1, 16, 9]],
    lake: { x: -60, z: 150, rx: 120, rz: 85, level: 20 },
    startOffset: 85, defaultLaps: 3,
  },
];
export const getTrackDef = (id: string) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
