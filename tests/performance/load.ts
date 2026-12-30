/**
 * Teste de carga: N pilotos guiados pela IA contra um servidor real em outro processo.
 * FULL (padrão 2) por processo usam o cliente completo do jogo (predição, reconciliação, interpolação);
 * os demais são leves. FULL=30 usa só clientes completos e exige uma máquina forte.
 * DROPS=n derruba a conexão de n pilotos leves por processo aos 15 s de prova (eles voltam sozinhos).
 * FINISH=1 leva a prova até o fim: acompanha as etapas da sala e mostra a classificação.
 * Uso: tsx tests/performance/load.ts [jogadores] [segundos] [latência ms] [jitter ms] [perda %]
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { fork, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AIController, RacingLine } from '../../shared/ai';
import { DT } from '../../shared/config';
import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';
import { decodeSnapshot, encodeInputs, MSG } from '../../shared/protocol';
import { getVehicleSpec, neutralInput, Vehicle, type CarInput } from '../../shared/vehicle';
import { LinkSim, type LinkConditions } from '../../src/multiplayer/linkSim';
import { NetworkManager } from '../../src/multiplayer/networkManager';
import { NetSession } from '../../src/multiplayer/netSession';

const TRACK_ID = process.env.TRACK ?? 'serra-branca';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

/** Piloto leve: mesmos pacotes e mesma IA, dirigindo pelo estado oficial, sem predição local.
 *  Poupa a máquina de teste; para o servidor é indistinguível de um cliente completo. */
class LightClient {
  car: Vehicle; id = -1; seq = 0; q: CarInput[] = []; acc = 0; idx = -1; start = 0; seen = 0; bytesIn = 0; bytesOut = 0; world; ok = false; others = new Map<number, { x: number; z: number; speed: number }>();
  constructor(public room: any, private track: Track, private ai: AIController, link: LinkConditions | null, vehicle: string) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 }); this.car = new Vehicle(RAPIER, this.world, getVehicleSpec(vehicle), track); const inn = new LinkSim(link), out = (this.out = new LinkSim(link)); void out;
    room.onMessage('welcome', (m: any) => (this.id = m.id)); for (const t of ['info', 'race', MSG.PONG]) room.onMessage(t, () => {});
    room.onMessage(MSG.SNAPSHOT, (b: Uint8Array) => { this.bytesIn += b.length; inn.pass(() => { const d = decodeSnapshot(b); if (d.self) { this.car.load(d.self); this.ok = true; } for (const c of d.cars) this.others.set(c.id, { x: c.x, z: c.z, speed: Math.hypot(c.vx, c.vz) }); }); });
  }
  private out: LinkSim;
  update(dt: number) {
    const ph = this.room.state?.phase; if (!this.start && ph === 'racing') this.start = Date.now(); this.acc = Math.min(this.acc + dt, 0.13);
    while (this.acc >= DT) { this.acc -= DT; this.seq++; const i = this.q.length ? { ...this.q[0] } : neutralInput(); if (!this.q.length && ph === 'racing' && this.ok) { const p = this.car.p; this.idx = this.track.nearest(p.x, p.z, this.idx, 30); this.ai.update(this.car, this.idx, [...this.others.values()].filter((o) => Math.abs(o.x - p.x) < 40 && Math.abs(o.z - p.z) < 40), i); }
      this.q.push(i); if (this.q.length === 2) { const b = encodeInputs(this.seq - 1, this.q); this.q = []; this.bytesOut += b.length; this.out.pass(() => this.room.sendBytes(MSG.INPUT, b)); } }
  }
  moved() { const g = this.track.gridSlot(this.id); return Math.hypot(this.car.p.x - g.x, this.car.p.z - g.z) > 10; }
}

if (process.argv[2] === 'worker') {
  process.on('disconnect', () => process.exit(0)); // sem órfãos se o teste for interrompido
  const [, , , port, code, count, base, secs, lat, jit, loss] = process.argv; await RAPIER.init();
  const track = new Track(getTrackDef(TRACK_ID)), line = new RacingLine(track), net = new NetworkManager(`ws://127.0.0.1:${port}`);
  const link = Number(lat) || Number(jit) || Number(loss) ? { latency: Number(lat), jitter: Number(jit), loss: Number(loss) / 100 } : null, cl: any[] = [], lt: LightClient[] = [], FULL = Number(process.env.FULL ?? 2);
  for (let i = 0; i < Number(count); i++) {
    const k = Number(base) + i, room = await net.join(code, { name: `Bot ${k}`, vehicle: ['uno-mille', 'uno-4x4', 'uno-traseira'][k % 3], color: k % 8 });
    if (i >= FULL) { lt.push(new LightClient(room, track, new AIController(track, line, 'medio', k), link, ['uno-mille', 'uno-4x4', 'uno-traseira'][k % 3])); continue; }
    const s = new NetSession(RAPIER, track, room, link); cl.push({ s, ai: new AIController(track, line, 'medio', k), idx: 0, remoteErr: [] as number[], start: 0 });
  }
  process.send!({ t: 'ready' });
  // quedas de verdade: o socket morre sem aviso e o cliente se reconecta sozinho
  const DROPS = Number(process.env.DROPS ?? 0), net2 = { quedas: 0, voltas: 0, perdidos: 0 }; for (const c of lt) { c.room.onDrop?.(() => net2.quedas++); c.room.onReconnect?.(() => net2.voltas++); c.room.onLeave(() => net2.perdidos++); }
  if (DROPS) setTimeout(() => lt.slice(0, DROPS).forEach((c, i) => setTimeout(() => (c.room.connection as any).transport.ws.close(4010), i * 150)), 22000);
  let last = performance.now(), moving = 0; const end = Date.now() + Number(secs) * 1000; const frame: number[] = [];
  await new Promise<void>((done) => { const h = setInterval(() => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; frame.push(dt * 1000);
    for (const c of cl) {
      const s: NetSession = c.s; if (!s.pred) continue; if (!c.start && s.phase === 'racing') c.start = Date.now();
      const near = [...s.cars.values()].filter((o) => o.id !== s.localId).map((o) => ({ x: o.x, z: o.z, speed: o.speed }));
      s.update(dt, () => { const i = neutralInput(); c.idx = track.nearest(s.pred.car.p.x, s.pred.car.p.z, c.idx || -1, 30); if (s.phase === 'racing') c.ai.update(s.pred.car, c.idx, near.filter((o) => Math.abs(o.x - s.pred.car.p.x) < 40), i); return i; });
      for (const r of s.remotes.values()) if (r.lastError) { c.remoteErr.push(r.lastError); r.lastError = 0; }
    }
    for (const c of lt) c.update(dt);
    if (Date.now() > end) { clearInterval(h); done(); }
  }, 1000 / 60); });
  void DT; moving = cl.filter((c) => { const v = c.s.cars.get(c.s.localId), g = track.gridSlot(c.s.localId); return v && Math.hypot(v.x - g.x, v.z - g.z) > 10; }).length + lt.filter((c) => c.moved()).length;
  process.send!({ t: 'result', net2: { ...net2 }, moving, cars: cl.map((c) => c.s.cars.size), starts: [...cl, ...lt].map((c) => c.start), rtt: cl.map((c) => c.s.rtt), frame: pct(frame, 0.95),
    pred: cl.map((c) => ({ ...c.s.pred.stats })), rerr: cl.flatMap((c) => c.remoteErr.filter((_: number, i: number) => i % 7 === 0)), inB: [...cl.map((c) => c.s.bytesIn), ...lt.map((c) => c.bytesIn)], outB: [...cl.map((c) => c.s.bytesOut), ...lt.map((c) => c.bytesOut)], n: cl.length,
    // posição de cada carro local, para comparar com o que os outros veem
    prog: cl.map((c) => [c.s.localId, c.s.cars.get(c.s.localId)!.progress, c.s.cars.get(c.s.localId)!.rank]) });
  await sleep(1200); for (const c of cl) c.s.dispose(); for (const c of lt) void c.room.leave(true); await sleep(300); process.exit(0);
} else {
  const N = Number(process.argv[2] ?? 30), secs = Number(process.argv[3] ?? 30), lat = process.argv[4] ?? '0', jit = process.argv[5] ?? '0', loss = process.argv[6] ?? '0';
  const port = 3000 + Math.floor(Math.random() * 3000), root = fileURLToPath(new URL('../..', import.meta.url));
  const srv = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], { cwd: root, env: { ...process.env, PORT: String(port), METRICS: '1', ...(process.env.FINISH ? { FINISH_GRACE_SECONDS: '20', RESULTS_SECONDS: '5' } : {}), TSX_TSCONFIG_PATH: 'server/tsconfig.json' }, stdio: ['ignore', 'pipe', 'inherit'] });
  for (const e of ['exit', 'SIGINT', 'SIGTERM'] as const) process.on(e, () => { srv.kill(); if (e !== 'exit') process.exit(1); });
  await new Promise<void>((r) => srv.stdout.on('data', (d) => String(d).includes('porta') && r()));
  const net = new NetworkManager(`ws://127.0.0.1:${port}`), host = await net.create({ name: 'Host', vehicle: 'uno-mille', color: 0, private: true, track: TRACK_ID, laps: 1, weather: 'limpo' });
  // o anfitrião ocupa a 1ª vaga e apenas observa
  for (const t of ['welcome', 'info', 'race', 2, 4]) host.onMessage(t as any, () => {});
  const W = Math.min(3, N - 1), per = Array.from({ length: W }, (_, i) => Math.floor((N - 1) / W) + (i < (N - 1) % W ? 1 : 0)); let base = 1; const res: any[] = [], ready: Promise<void>[] = [], fin: Promise<void>[] = [];
  for (const n of per) {
    const w = fork(fileURLToPath(import.meta.url), ['worker', String(port), host.roomId, String(n), String(base), String(secs), lat, jit, loss], { execArgv: ['--import', 'tsx'] }); base += n;
    ready.push(new Promise((r) => w.on('message', (m: any) => m.t === 'ready' && r()))); fin.push(new Promise((r) => w.on('message', (m: any) => { if (m.t === 'result') { res.push(m); r(); } })));
  }
  const etapas: string[] = [], t00 = Date.now(); let ata: any = null; host.onStateChange((s: any) => { if (etapas.at(-1)?.split(' ')[0] !== s.stage) { etapas.push(`${s.stage} ${((Date.now() - t00) / 1000).toFixed(0)}s`); if (s.stage === 'FINISHED' || s.stage === 'RESULTS') { const l = [...s.players.values()].map((p: any) => ({ nome: p.name, t: p.finish, gone: p.gone })); ata = { chegaram: l.filter((p: any) => p.t > 0).length, naoTerminaram: l.filter((p: any) => !(p.t > 0)).map((p: any) => p.nome), vencedor: l.filter((p: any) => p.t > 0).sort((a: any, b: any) => a.t - b.t)[0] }; } } });
  await Promise.all(ready); await sleep(400); host.send('start'); await sleep(7000);
  const m0: any = await (await fetch(`http://127.0.0.1:${port}/metrics`)).json(); await Promise.all(fin); const m1: any = await (await fetch(`http://127.0.0.1:${port}/metrics`)).json();
  const pr = res.flatMap((r) => r.pred), starts = res.flatMap((r) => r.starts), snaps = pr.reduce((a, p) => a + p.snapshots, 0), rerr = res.flatMap((r) => r.rerr), sum = (a: number[]) => a.reduce((x, y) => x + y, 0), room = m1.rooms[0];
  console.log(JSON.stringify({
    ...(process.env.FINISH ? { etapas, ata } : {}), quedas: sum(res.map((r) => r.net2.quedas)), voltaram: sum(res.map((r) => r.net2.voltas)), perdidos: sum(res.map((r) => r.net2.perdidos)),
    jogadores: N, clientesCompletos: sum(res.map((r) => r.n)), rede: { latencia: +lat, jitter: +jit, perdaPct: +loss }, conectados: room.players, emMovimento: res.reduce((a, r) => a + r.moving, 0), todosVeemTodos: res.every((r) => r.cars.every((c: number) => c === N)),
    servidor: { tickHz: room.tickRate, msPorTick: room.msPerTick, maxLoopMs: room.maxLoopMs, cpuPct: +(((m1.cpuMs - m0.cpuMs) / (m1.t - m0.t)) * 100).toFixed(1), rssMB: m1.rssMB, saidaKBps: room.snapshotKBps, overruns: room.overruns, entradasDescartadas: room.dropped },
    cliente: { entradaKBps: +(sum(res.flatMap((r) => r.inB)) / (N - 1) / 1024 / secs).toFixed(2), saidaKBps: +(sum(res.flatMap((r) => r.outB)) / (N - 1) / 1024 / secs).toFixed(2), rttMs: +(sum(res.flatMap((r) => r.rtt)) / sum(res.map((r) => r.n))).toFixed(1), frameP95ms: +Math.max(...res.map((r) => r.frame)).toFixed(1) },
    predicao: { erroMedioM: +(sum(pr.map((p) => p.sumErr)) / snaps).toFixed(4), correcoesPct: +((100 * sum(pr.map((p) => p.corrections))) / snaps).toFixed(1), saltos: sum(pr.map((p) => p.hard)) },
    remotos: { erroP50m: +pct(rerr, 0.5).toFixed(3), erroP95m: +pct(rerr, 0.95).toFixed(3) }, largadaDispersaoMs: starts.every(Boolean) ? Math.max(...starts) - Math.min(...starts) : 'nem todos largaram',
  }, null, 1));
  await sleep(1600); await host.leave(true); srv.kill(); process.exit(0);
}
