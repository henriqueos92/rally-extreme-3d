import type { City, LandmarkDef } from './landmarks';
import { ASPHALT, DIRT, ICE, PACKED, type Theme } from './surfaces';

export interface TrackDef {
  id: string; name: string; description: string; seed: number;
  /** Ficha da pista, para as telas de escolha. */
  place: string; difficulty: 'Fácil' | 'Média' | 'Difícil'; terrain: string;
  /** x, z, altitude, meia largura */
  points: [number, number, number, number][];
  /** Trechos por fração do percurso: início, fim, superfície */
  spans: [number, number, number][];
  /** Rampas: fração, altura (m), comprimento da subida, comprimento da descida */
  jumps: [number, number, number, number][];
  lake?: { x: number; z: number; rx: number; rz: number; level: number };
  /** Cenário: define pisos, relevo, vegetação e luz. Sem valor, é neve. */
  theme?: Theme; city?: City;
  /** Rio: eixo, meia largura e nível da água. A pista vira ponte onde o cruza. */
  river?: { points: [number, number][]; half: number; level: number; bridges: ('alexandre' | 'iena' | 'santangelo')[] };
  /** Mar a leste: linha da costa em x, trecho em z e nível da água. */
  sea?: { x: number; z0: number; z1: number; level: number };
  landmarks?: LandmarkDef[];
  /** Trechos entre paredões: início, fim, altura (m). */
  canyons?: [number, number, number][];
  /** Jardins formais, com gramados entre alamedas: centro e meias medidas. */
  lawns?: [number, number, number, number][];
  /** Trechos sem prédios na beira da rua, para abrir a vista. */
  open?: [number, number][];
  /** Posição da linha de largada ao longo do ponto de controle 0 (m) */
  startOffset: number;
  defaultLaps: number;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'serra-branca', name: 'Serra Branca', seed: 1407,
    place: 'Serra Catarinense, Brasil', difficulty: 'Média', terrain: 'Neve compactada, gelo e terra',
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
    place: 'Patagônia, Argentina', difficulty: 'Fácil', terrain: 'Neve e gelo do lago',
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
  {
    id: 'paris', name: 'Paris', seed: 1889, theme: 'cidade', city: 'paris',
    place: 'Paris, França', difficulty: 'Difícil', terrain: 'Paralelepípedo, asfalto e saibro',
    description: 'Champs-Élysées, Louvre, ponte Alexandre III, Sainte-Chapelle e por baixo da Torre Eiffel.',
    points: [
      [170, 300, 21, 8.4], [40, 303, 21, 8.4], [-90, 298, 21, 8], [-210, 288, 20.5, 7], [-335, 268, 20, 6.6], [-420, 205, 20, 6.6], [-430, 120, 20, 6.6],
      [-370, 66, 20, 6.6], [-260, 56, 20, 7], [-140, 58, 20.5, 7], [-74, 32, 22.5, 7], [-60, -30, 23.5, 7.2], [-62, -98, 20.5, 7], [-108, -165, 20, 6.4], [-195, -182, 20, 6.4],
      [-290, -168, 21, 6.2], [-362, -205, 23, 6.2], [-355, -290, 26, 6.2], [-270, -330, 27, 6.4], [-180, -300, 25, 6.2], [-90, -270, 22, 6.4], [0, -300, 20.5, 6.4],
      [80, -362, 20, 6.6], [180, -372, 20, 6.8], [262, -318, 20, 7], [284, -235, 20, 7.2], [287, -150, 20, 7.4], [289, -60, 20.5, 7.2], [291, 12, 23.5, 7.2], [296, 80, 21, 7],
      [345, 150, 21.5, 6.4], [415, 205, 23, 6.2], [420, 285, 23.5, 6.4], [345, 318, 22, 7], [260, 304, 21, 8],
    ],
    spans: [[0.29, 0.44, ASPHALT], [0.57, 0.635, ASPHALT], [0.70, 0.79, DIRT]],
    jumps: [[0.555, 0.8, 15, 10]],
    river: { points: [[-640, 30], [-300, 4], [0, -22], [300, 12], [640, 70]], half: 27, level: 13.2, bridges: ['alexandre', 'iena'] },
    landmarks: [
      { type: 'louvre', x: -255, z: 168, yaw: Math.PI }, { type: 'sainte-chapelle', x: -182, z: -112, yaw: Math.PI / 2 }, { type: 'eiffel', x: 287, z: -150, s: 0.7 }, { type: 'arco', at: 0.972, lat: 0, s: 1.3 },
      { type: 'fonte', x: -20, z: 108 }, { type: 'fonte', x: -128, z: 112 },
    ],
    open: [[0.18, 0.33], [0.38, 0.44], [0.68, 0.86]], lawns: [[287, -290, 44, 62], [287, -45, 44, 42]],
    startOffset: 100, defaultLaps: 2,
  },
  {
    id: 'roma', name: 'Roma', seed: 753, theme: 'cidade', city: 'roma',
    place: 'Roma, Itália', difficulty: 'Difícil', terrain: 'Paralelepípedo, asfalto e terra',
    description: 'Volta ao Coliseu, aqueduto, Fontana di Trevi e a praça de São Pedro, sobre paralelepípedos.',
    points: [
      [92, -222, 21, 8.4], [-20, -222, 21, 8.4], [-130, -216, 21, 8], [-235, -200, 21, 7], [-335, -188, 21, 6.8], [-425, -148, 21, 6.6], [-452, -55, 21, 6.6], [-418, 32, 22, 6.4], [-335, 66, 24, 6.2],
      [-262, 118, 27, 6], [-270, 205, 31, 6], [-345, 275, 35, 6.2], [-330, 372, 37, 6.4], [-225, 402, 34, 6.2], [-130, 362, 29, 6], [-92, 275, 24, 6], [-120, 190, 21.5, 6], [-60, 130, 21, 6],
      [30, 150, 21, 6.2], [85, 228, 21, 6.4], [150, 268, 21.5, 6.8], [224, 270, 23.5, 7], [300, 262, 21, 6.6], [362, 205, 21, 6.4], [345, 125, 21, 7], [330, 40, 21, 7.4], [330, -50, 21, 7], [300, -132, 21, 6.6], [225, -186, 23, 7], [160, -218, 22, 7.6],
    ],
    spans: [[0.10, 0.31, ASPHALT], [0.53, 0.70, ASPHALT], [0.77, 0.88, ASPHALT], [0.33, 0.40, DIRT]],
    jumps: [[0.375, 0.9, 15, 9]],
    river: { points: [[120, -640], [190, -300], [205, -120], [196, 60], [226, 280], [200, 640]], half: 23, level: 13.2, bridges: ['iena', 'santangelo'] },
    landmarks: [
      { type: 'coliseu', x: -335, z: -62, s: 0.7 }, { type: 'aqueduto', at: 0.405, lat: 0 }, { type: 'trevi', at: 0.575, lat: 34 }, { type: 'sao-pedro', x: 448, z: 40, yaw: -Math.PI / 2 }, { type: 'sistina', x: 432, z: 118, yaw: -Math.PI / 2 }, { type: 'castelo', x: 300, z: 345 },
      { type: 'basilica', x: -205, z: -98, yaw: Math.PI }, { type: 'arco-roma', x: -238, z: -160, yaw: Math.PI + 0.25 }, { type: 'templo', x: -190, z: -163, yaw: Math.PI - 0.2 }, { type: 'escadaria', at: 0.625, lat: 48 },
      { type: 'fonte', x: 368, z: 8 }, { type: 'fonte', x: 368, z: 72 }, { type: 'campanario', x: -150, z: -40 }, { type: 'campanario', x: 60, z: -60, s: 1.15 }, { type: 'campanario', x: 150, z: 150 }, { type: 'campanario', x: -190, z: 260, s: 0.9 }, { type: 'campanario', x: 90, z: -330, s: 1.1 },
    ],
    open: [[0.09, 0.30], [0.33, 0.44], [0.70, 0.93]],
    startOffset: 100, defaultLaps: 2,
  },
  {
    id: 'deserto', name: 'Deserto das Maravilhas', seed: 2560, theme: 'deserto',
    place: 'Egito, Jordânia, Chile e Rapa Nui', difficulty: 'Média', terrain: 'Areia batida, terra e areia fofa',
    description: 'Pirâmides, a Mão do Deserto, o cânion que leva a Petra e os moai de frente para a pista, com o mar atrás.',
    points: [
      [150, -352, 16, 8.4], [30, -356, 16, 8.4], [-90, -350, 16, 8], [-220, -318, 17, 6.8], [-330, -235, 21, 6.6], [-372, -120, 26, 6.6], [-320, -18, 24, 6.4], [-215, 18, 19, 6.4],
      [-110, -28, 17, 6.6], [-10, -62, 17, 6.6], [90, -46, 18, 6.4], [170, 20, 21, 6.2], [205, 110, 26, 6.2], [140, 185, 27, 6.4], [35, 175, 23, 6.4], [-70, 165, 21, 6.4],
      [-170, 225, 25, 6.2], [-265, 300, 31, 6.2], [-205, 398, 33, 6.4], [-85, 408, 30, 6.4], [30, 372, 28, 6], [130, 372, 27, 6], [230, 385, 27, 6.4], [318, 352, 27, 7], [350, 265, 26, 6.6],
      [420, 175, 28, 6.4], [430, 50, 25, 6.4], [385, -70, 21, 6.4], [408, -190, 19, 6.6], [350, -305, 17, 7], [255, -346, 16, 8],
    ],
    spans: [[0, 0.055, ASPHALT], [0.22, 0.29, DIRT], [0.50, 0.55, DIRT], [0.955, 1, ASPHALT]],
    jumps: [[0.155, 1.1, 17, 10], [0.345, 1.0, 16, 10], [0.52, 1.2, 18, 10], [0.80, 1.1, 17, 10]],
    landmarks: [
      { type: 'piramide', x: 62, z: -200, s: 0.6 }, { type: 'piramide', x: -122, z: -186, s: 0.56, turn: 1 }, { type: 'piramide', x: 215, z: -165, s: 0.32, turn: 2 }, { type: 'esfinge', x: -8, z: -293, yaw: Math.PI / 2, s: 0.6 },
      { type: 'rainha', x: 62, z: -291, turn: 0 }, { type: 'rainha', x: 97, z: -289, turn: 1 }, { type: 'rainha', x: 134, z: -290, turn: 2, s: 1.12 },
      { type: 'mao', at: 0.225, lat: -21, s: 1.5 }, { type: 'petra', x: 376, z: 392, yaw: -1.95 },
      ...[0, 1, 2, 3, 4, 5, 6].map((i): LandmarkDef => ({ type: 'moai', at: 0.823 + i * 0.0040, lat: -18 - (i % 2) * 0.6, s: [1.25, 1.0, 1.45, 1.1, 1.3, 0.95, 1.35][i], turn: i })),
      { type: 'moai', at: 0.427, lat: 15.5, s: 1.3, turn: 2 }, { type: 'moai', at: 0.434, lat: 18, s: 1.0, turn: 4 },
    ],
    sea: { x: 480, z0: -300, z1: 205, level: 11.5 },
    canyons: [[0.655, 0.785, 30]],
    startOffset: 100, defaultLaps: 2,
  },
];
export const getTrackDef = (id: string) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
