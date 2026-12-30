import type { QualityName } from '../graphics/qualityManager';
import type { CameraMode } from './cameraRig';

export type Action = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'camera' | 'reset' | 'lookback' | 'pause';
export const ACTION_NAMES: Record<Action, string> = { throttle: 'Acelerar', brake: 'Frear / ré', left: 'Esquerda', right: 'Direita', handbrake: 'Freio de mão', camera: 'Trocar câmera', reset: 'Reposicionar', lookback: 'Olhar para trás', pause: 'Pausar' };
export const DEFAULT_KEYS: Record<Action, string[]> = { throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], handbrake: ['Space'], camera: ['KeyC'], reset: ['KeyR'], lookback: ['KeyB'], pause: ['Escape'] };
export interface Settings {
  name: string; vehicle: string; color: number; track: string; weather: string; mode: 'ia' | 'livre' | 'relogio'; laps: number; bots: number; difficulty: 'facil' | 'medio' | 'dificil';
  quality: QualityName; adaptive: boolean; resolution: number; motion: number; fov: number; camera: CameraMode; fps: boolean;
  master: number; engine: number; effects: number; ambient: number; steer: number; keys: Record<Action, string[]>; server: string;
}
const KEY = 'rally-extreme-3d', DEF: Settings = { name: '', vehicle: 'uno-mille', color: 0, track: 'serra-branca', weather: 'limpo', mode: 'ia', laps: 2, bots: 7, difficulty: 'medio', quality: 'auto', adaptive: true, resolution: 1, motion: 0.6, fov: 58, camera: 'proxima', fps: false, master: 0.8, engine: 0.8, effects: 0.9, ambient: 0.7, steer: 1, keys: DEFAULT_KEYS, server: '' };

/** Preferências no armazenamento local; dados inválidos caem no padrão, campo a campo. */
export function loadSettings(): Settings {
  const s: any = structuredClone(DEF);
  try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const k of Object.keys(DEF)) { const d = (DEF as any)[k], v = o[k]; if (k === 'keys') { for (const a of Object.keys(DEFAULT_KEYS)) if (Array.isArray(v?.[a]) && v[a].length && v[a].every((x: unknown) => typeof x === 'string')) s.keys[a] = v[a]; } else if (typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v))) s[k] = v; } } catch { /* armazenamento bloqueado */ }
  return s;
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* modo privado */ } }

export interface BestTime { lap: number; splits: number[]; vehicle: string }
const bk = (t: string) => `rally-extreme-3d:melhor:${t}`;
export function loadBest(track: string): BestTime | null { try { const b = JSON.parse(localStorage.getItem(bk(track)) ?? 'null'); return b && b.lap > 0 && Array.isArray(b.splits) ? b : null; } catch { return null; } }
export function saveBest(track: string, b: BestTime) { try { localStorage.setItem(bk(track), JSON.stringify(b)); } catch { /* idem */ } }
