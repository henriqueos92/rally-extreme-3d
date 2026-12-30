import RAPIER from '@dimforge/rapier3d-compat';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';
import { neutralInput } from '../../shared/vehicle';
import { NetSession } from '../../src/multiplayer/netSession';
import { NetworkManager } from '../../src/multiplayer/networkManager';

const tracks = new Map<string, Track>(); export const tr = (id: string) => { let t = tracks.get(id); if (!t) tracks.set(id, (t = new Track(getTrackDef(id)))); return t; };
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), until = async (f: () => unknown, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + f); await sleep(20); } };
export const who = (name: string) => ({ name, vehicle: 'uno-mille', color: 1 }), opts = (o: object = {}) => ({ ...who('Ana'), private: true, track: 'vale-do-gelo', laps: 1, weather: 'limpo', ...o });
export const wrap = (room: any, input = neutralInput()) => { const s = new NetSession(RAPIER, tr('vale-do-gelo'), room, null, tr); let l = performance.now(); const h = setInterval(() => { const n = performance.now(); s.update((n - l) / 1000, () => ({ ...input })); l = n; }, 16); return { s, room, stop: () => { clearInterval(h); s.dispose(); }, freeze: () => clearInterval(h), input }; };
/** Sobe um servidor de verdade em outra porta, com os prazos pedidos. */
export async function serve(env: Record<string, string> = {}): Promise<{ net: NetworkManager; stop: () => void }> {
  await RAPIER.init(); const port = 21000 + Math.floor(Math.random() * 20000), c: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, PORT: String(port), METRICS: '1', TSX_TSCONFIG_PATH: 'server/tsconfig.json', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((r) => c.stdout!.on('data', (d) => String(d).includes('porta') && r())); return { net: new NetworkManager(`ws://127.0.0.1:${port}`), stop: () => { c.kill(); } };
}
