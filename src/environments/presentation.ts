import type { LandmarkType } from '../../shared/landmarks';
import type { Track } from '../../shared/track';

/**
 * Como cada pista se apresenta antes da largada: onde o carro para, o que aparece atrás dele e o enquadramento.
 * Luz, céu e tempo vêm do próprio cenário (theme.ts); aqui fica só a composição.
 */
export interface Presentation {
  /** Ponto da pista (fração do percurso) e deslocamento lateral em metros. */
  at: number; lat: number;
  /** Elemento de destaque ao fundo: um monumento ou um ponto do mapa; o nome aparece na legenda. */
  face: LandmarkType | [number, number]; label: string;
  /** Câmera: desvio do alinhamento carro–destaque (rad), distância, altura, abertura e altura do ponto de mira. */
  off: number; r: number; h: number; fov: number; look: number;
  /** Giro do carro em relação à câmera (rad): 0 olha para ela. */
  turn: number;
}
const DEFAULT: Presentation = { at: 0, lat: 0, face: [0, 0], label: '', off: 0, r: 6.2, h: 1.2, fov: 42, look: 1.1, turn: 0.6 };
export const PRESENTATION: Record<string, Presentation> = {
  'serra-branca': { at: 0.735, lat: 2, face: [-60, -150], label: 'Lago congelado e serra', off: 0.1, r: 6.4, h: 1.3, fov: 42, look: 1.3, turn: 0.62 },
  'vale-do-gelo': { at: 0.42, lat: -2, face: [240, -170], label: 'Vale e lago', off: 0.1, r: 6.4, h: 1.25, fov: 42, look: 1.3, turn: -0.62 },
  paris: { at: 0.76, lat: 0, face: 'eiffel', label: 'Torre Eiffel', off: 0.12, r: 7, h: 0.85, fov: 50, look: 2.6, turn: 0.62 },
  roma: { at: 0.17, lat: 0, face: 'coliseu', label: 'Coliseu', off: 0.1, r: 7, h: 1.0, fov: 48, look: 2.0, turn: 0.62 },
  deserto: { at: 0.305, lat: 0, face: 'piramide', label: 'Pirâmides de Gizé', off: 0.14, r: 6.6, h: 1.0, fov: 44, look: 1.9, turn: 0.62 },
};
export interface Stage { x: number; y: number; z: number; yaw: number; cam: { x: number; y: number; z: number }; look: { x: number; y: number; z: number }; fov: number }

/** Posição do carro e da câmera no mundo; `sway` (−1 a 1) balança a câmera em torno do carro. */
export function stageOf(t: Track, sway = 0): Stage {
  const p = PRESENTATION[t.def.id] ?? DEFAULT, i = ((Math.round(p.at * t.n) % t.n) + t.n) % t.n, c = t.pointAt(i, p.lat), l = Array.isArray(p.face) ? { x: p.face[0], z: p.face[1] } : t.landmarks.find((q) => q.type === p.face) ?? { x: c.x + t.tx[i], z: c.z + t.tz[i] };
  const back = Math.atan2(c.x - l.x, c.z - l.z), a = back + p.off + sway * 0.10, x = c.x + Math.sin(a) * p.r, z = c.z + Math.cos(a) * p.r, y = t.heightAt(c.x, c.z);
  return { x: c.x, y, z: c.z, yaw: back + p.off + p.turn, cam: { x, y: Math.max(t.heightAt(x, z) + 0.45, y + p.h + sway * 0.06), z }, look: { x: c.x, y: y + p.look, z: c.z }, fov: p.fov };
}
