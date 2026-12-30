import { existsSync, readFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';

/** Pistas são imutáveis: uma única instância por processo serve a todas as salas. */
const cache = new Map<string, Track>();
/** Usa a pista gerada no build, quando existe; em desenvolvimento, gera na hora. */
export function getTrack(id: string) {
  let t = cache.get(id); if (t) return t; const def = getTrackDef(id), f = new URL(`./tracks/${def.id}.bin`, import.meta.url);
  if (existsSync(f)) try { t = unpack(readFileSync(f)); } catch { /* arquivo de outra versão do Node: gera de novo */ }
  t ??= new Track(def); cache.set(id, t); return t;
}
export const pack = (t: Track) => serialize({ ...t });
export const unpack = (b: Buffer): Track => Object.setPrototypeOf(deserialize(b), Track.prototype);
