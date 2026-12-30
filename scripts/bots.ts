// Põe pilotos-robô numa sala existente: npx tsx scripts/bots.ts CODIGO [quantos] [ws://host:porta] [segundos]
import RAPIER from '@dimforge/rapier3d-compat';
import { AIController, RacingLine } from '../shared/ai';
import { Track } from '../shared/track';
import { getTrackDef, TRACKS } from '../shared/tracks';
import { neutralInput } from '../shared/vehicle';
import { NetSession } from '../src/multiplayer/netSession';
import { NetworkManager } from '../src/multiplayer/networkManager';
const [code, n = '3', url = 'ws://127.0.0.1:2567', secs = '300'] = process.argv.slice(2); await RAPIER.init();
const cache = new Map<string, Track>(), tr = (id: string) => { let t = cache.get(id); if (!t) cache.set(id, (t = new Track(getTrackDef(id)))); return t; }, net = new NetworkManager(url), l: { s: NetSession; ai: AIController | null; t: string; idx: number }[] = [];
for (const d of TRACKS) tr(d.id); // gera antes, para não travar os robôs na troca de pista
for (let i = 0; i < Number(n); i++) { const room = await net.join(code, { name: ['Zé da Escada', 'Marlene', 'Tonhão', 'Dona Neide', 'Juca'][i % 5], vehicle: ['uno-4x4', 'uno-mille', 'uno-traseira'][i % 3], color: (i + 1) % 8 }); l.push({ s: new NetSession(RAPIER, tr('serra-branca'), room, null, tr), ai: null, t: '', idx: -1 }); room.send('ready', true); }
let last = performance.now(); setInterval(() => { const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; l.forEach((b, k) => { const t = b.s.track; if (b.t !== t.def.id) { b.t = t.def.id; b.ai = new AIController(t, new RacingLine(t), 'medio', k); b.idx = -1; } b.s.update(dt, () => { const i = neutralInput(), v = b.s.pred.car; b.idx = t.nearest(v.p.x, v.p.z, b.idx, 30); if (b.s.phase === 'racing') b.ai!.update(v, b.idx, [], i); return i; }); }); }, 1000 / 60);
setTimeout(() => process.exit(0), Number(secs) * 1000); console.log('robôs na sala');
