import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';

/** Cada pista ocupa ~13 MB de memória: guarda as últimas usadas e descarta o resto. */
const KEEP = 3;
const ready = new Map<string, Track>(), waiting = new Map<string, { p: Promise<Track>; done: (t: Track) => void }>(); let worker: Worker | null = null, broken = false;

function store(id: string, t: Track) { ready.delete(id); ready.set(id, t); while (ready.size > KEEP) ready.delete(ready.keys().next().value!); waiting.get(id)?.done(t); waiting.delete(id); }
/** Sem Worker (navegador antigo ou bloqueado) a pista é gerada aqui mesmo, com uma pausa curta. */
function fallback() { broken = true; worker?.terminate(); worker = null; for (const id of [...waiting.keys()]) store(id, new Track(getTrackDef(id))); }

/** Pista já pronta ou, se ainda não foi gerada, a promessa dela. */
export function getTrack(id: string): Track | Promise<Track> {
  id = getTrackDef(id).id; const t = ready.get(id); if (t) { ready.delete(id); ready.set(id, t); return t; }
  const w = waiting.get(id); if (w) return w.p; let done!: (t: Track) => void; const p = new Promise<Track>((r) => (done = r)); waiting.set(id, { p, done });
  if (!broken && !worker) try {
    worker = new Worker(new URL('./trackWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => store(e.data.id, Object.setPrototypeOf(e.data.own, Track.prototype)); worker.onerror = (e) => { console.warn('Geração de pista em segundo plano indisponível', e.message); fallback(); };
  } catch { broken = true; }
  if (worker) worker.postMessage(id); else setTimeout(fallback, 0); return p;
}
