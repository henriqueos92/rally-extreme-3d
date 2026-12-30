import RAPIER from '@dimforge/rapier3d-compat';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MSG } from '../../shared/protocol';
import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';
import { neutralInput } from '../../shared/vehicle';
import { NetSession } from '../../src/multiplayer/netSession';
import { NetworkManager } from '../../src/multiplayer/networkManager';

const port = 21000 + Math.floor(Math.random() * 9000), url = `ws://127.0.0.1:${port}`; let srv: ChildProcess, net: NetworkManager; const tracks = new Map<string, Track>(), tr = (id: string) => { let t = tracks.get(id); if (!t) tracks.set(id, (t = new Track(getTrackDef(id)))); return t; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), until = async (f: () => unknown, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + f); await sleep(20); } };
const who = (name: string) => ({ name, vehicle: 'uno-mille', color: 1 }), opts = (o: object = {}) => ({ ...who('Ana'), private: true, track: 'vale-do-gelo', laps: 1, weather: 'limpo', ...o });
const wrap = (room: any, input = neutralInput()) => { const s = new NetSession(RAPIER, tr('vale-do-gelo'), room, null, tr); let l = performance.now(); const h = setInterval(() => { const n = performance.now(); s.update((n - l) / 1000, () => ({ ...input })); l = n; }, 16); return { s, room, stop: () => { clearInterval(h); s.dispose(); }, freeze: () => clearInterval(h), input }; };
beforeAll(async () => { await RAPIER.init(); srv = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, PORT: String(port), METRICS: '1', RECONNECT_SECONDS: '5', TSX_TSCONFIG_PATH: 'server/tsconfig.json' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise<void>((r) => srv.stdout!.on('data', (d) => String(d).includes('porta') && r())); net = new NetworkManager(url); });
afterAll(() => { srv?.kill(); });

describe('salas', () => {
  it('sala privada: fora da lista, acessível pelo código, nomes únicos e anfitrião', async () => {
    const a = wrap(await net.create(opts())); await until(() => a.room.state?.players?.size === 1); expect(a.room.roomId).toMatch(/^[A-HJKMNP-Z2-9]{5}$/); expect((await net.list()).some((r) => r.id === a.room.roomId)).toBe(false);
    const b = wrap(await net.join(a.room.roomId, who('Ana'))); await until(() => b.s.cars.size === 2 && a.s.cars.size === 2); expect([...a.s.cars.values()].map((c) => c.name).sort()).toEqual(['Ana', 'Ana 2']); expect(a.room.state.host).toBe(a.room.sessionId);
    b.room.send('start'); await sleep(250); expect(a.room.state.phase).toBe('grid'); // só o anfitrião larga
    a.stop(); await until(() => b.room.state.host === b.room.sessionId && b.s.cars.size === 1); b.stop();
  });
  it('sala pública aparece na lista com os dados da prova; código inexistente falha', async () => { const a = wrap(await net.create(opts({ private: false }))); await sleep(200); const r = (await net.list()).find((x) => x.id === a.room.roomId)!; expect(r).toMatchObject({ clients: 1, max: 30, host: 'Ana', track: 'vale-do-gelo', phase: 'grid' }); await expect(net.join('ZZZZZ', who('X'))).rejects.toThrow(); a.stop(); });
  it('valida configurações do lobby e troca a pista para todos', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b.s.cars.size === 2); a.room.send('settings', { laps: 999, weather: 'chuva', track: '../etc' }); a.room.send('color', 77); b.room.send('settings', { laps: 5 }); await sleep(300); expect([a.room.state.laps, a.room.state.weather, a.room.state.track]).toEqual([1, 'limpo', 'vale-do-gelo']); expect(a.room.state.players.get(a.room.sessionId).color).toBe(1);
    a.room.send('settings', { track: 'serra-branca', weather: 'nevasca' }); b.room.send('vehicle', 'uno-4x4'); b.room.send('ready', true); await until(() => b.s.track.def.id === 'serra-branca' && b.s.weather === 'nevasca' && a.room.state.players.get(b.room.sessionId).ready); await until(() => a.s.cars.get(b.s.localId)?.spec.id === 'uno-4x4'); a.stop(); b.stop();
  });
  it('largada sincronizada, movimento igual nos dois clientes, queda com retorno à mesma vaga', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => a.s.cars.size === 2 && b.s.cars.size === 2); let ta = 0, tb = 0; const h = setInterval(() => { if (!ta && a.s.phase === 'racing') ta = Date.now(); if (!tb && b.s.phase === 'racing') tb = Date.now(); }, 5); a.room.send('start'); b.input.throttle = 1; await until(() => ta && tb, 9000); clearInterval(h); expect(Math.abs(ta - tb)).toBeLessThan(60);
    await sleep(2500); const id = b.s.localId, real = b.s.cars.get(id)!, seen = a.s.cars.get(id)!; expect(real.speed).toBeGreaterThan(4); expect(Math.hypot(real.x - seen.x, real.z - seen.z)).toBeLessThan(1.2);
    // corta o socket sem aviso
    const st: string[] = []; b.s.onStatus = (x) => st.push(x); (b.room.connection as any).transport.ws.close(4010); await until(() => a.room.state.players.get(b.room.sessionId)?.connected === false, 6000); await until(() => a.room.state.players.get(b.room.sessionId)?.connected === true, 9000); expect(st).toContain('online'); expect(b.s.localId).toBe(id); const x0 = b.s.cars.get(id)!.x; b.input.throttle = 1; await sleep(2500); expect(Math.abs(b.s.cars.get(id)!.x - x0) + b.s.cars.get(id)!.speed).toBeGreaterThan(2);
    b.stop(); await until(() => a.s.cars.size === 1); a.stop();
  });
  it('sessão encerrada ignora quadros e encerramentos repetidos', async () => {
    const s = new NetSession(RAPIER, tr('vale-do-gelo'), await net.create(opts()), null, tr); await until(() => (s as any).latest && s.pred); // estado do servidor à espera do próximo quadro
    s.dispose(); expect(() => { s.update(1 / 60, neutralInput); s.dispose(); }).not.toThrow();
  });
  it('quem sai no meio perde, quem volta assiste, e a prova termina sem ninguém na pista', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))), c = wrap(await net.join(a.room.roomId, who('Caio'))); await until(() => c.s.cars.size === 3); a.room.send('start'); await until(() => b.s.phase === 'racing', 9000);
    b.stop(); await until(() => a.s.absent.length === 1 && a.s.cars.size === 2); expect(a.s.absent[0]).toMatchObject({ name: 'Beto', finish: -1 });
    // volta com o mesmo nome: reassume a linha, sem carro, e recebe a posição dos outros
    const b2 = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b2.s.spectator && b2.s.cars.size === 2 && a.s.absent.length === 0); expect(b2.s.cars.has(b2.s.localId)).toBe(false); expect(a.room.state.players.size).toBe(3); const x = a.s.cars.get(a.s.localId)!; a.input.throttle = 1; await sleep(2500); const seen = b2.s.cars.get(a.s.localId)!; expect(Math.hypot(seen.x - x.x, seen.z - x.z)).toBeLessThan(6); expect(seen.speed).toBeGreaterThan(3);
    a.stop(); c.stop(); await until(() => b2.s.phase === 'finished'); expect(b2.s.absent.length).toBe(2); expect(b2.room.state.host).toBe(b2.room.sessionId);
    b2.room.send('restart'); await until(() => b2.s.phase === 'countdown' && !b2.s.spectator && b2.s.pred && b2.s.absent.length === 0); await until(() => b2.s.phase === 'racing', 9000); b2.input.throttle = 1; await sleep(2000); expect(b2.s.cars.get(b2.s.localId)!.speed).toBeGreaterThan(3); b2.stop();
  });
  it('só o anfitrião encerra a prova, e todos voltam para a sala', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b.s.cars.size === 2); a.room.send('start'); await until(() => b.s.phase === 'racing', 9000); b.room.send('lobby'); b.room.send('restart'); await sleep(300); expect(a.s.phase).toBe('racing'); a.room.send('lobby'); await until(() => a.s.phase === 'grid' && b.s.phase === 'grid'); expect(b.s.cars.size).toBe(2); a.room.send('start'); await until(() => b.s.phase === 'countdown'); a.stop(); b.stop();
  });
  it('expulsa quem envia lixo binário e a sala continua', async () => { const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Mal'))); await until(() => a.s.cars.size === 2); b.freeze(); for (let i = 0; i < 40; i++) b.room.sendBytes(MSG.INPUT, new Uint8Array([99, 1, 2])); await until(() => a.s.cars.size === 1, 12000); expect(a.room.state.phase).toBe('grid'); b.stop(); a.stop(); });
  it('aceita 30 pilotos e recusa o 31º', async () => { const a = await net.create(opts()), l = [a]; for (const t of ['welcome', 'info', 'race', 2, 4]) a.onMessage(t as any, () => {}); for (let i = 1; i < 30; i++) { const r = await net.join(a.roomId, who(`P${i}`)); for (const t of ['welcome', 'info', 'race', 2, 4]) r.onMessage(t as any, () => {}); l.push(r); } await until(() => (a.state as any).players.size === 30); await expect(net.join(a.roomId, who('P31'))).rejects.toThrow(); await Promise.all(l.map((r) => r.leave(true))); });
});
