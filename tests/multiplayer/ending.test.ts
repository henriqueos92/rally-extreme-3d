import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NetworkManager } from '../../src/multiplayer/networkManager';
import { opts, serve, sleep, tr, until, who, wrap } from './util';

let net: NetworkManager, stop: () => void; void sleep; void tr;
beforeAll(async () => { ({ net, stop } = await serve()); }); afterAll(() => stop?.());
describe('saída e encerramento', () => {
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
  it('encerramento antecipado passa por CANCELLED, avisa quem encerrou e não dá pontos', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))), info: any[] = []; b.s.onInfo = (i) => info.push(i); await until(() => b.s.cars.size === 2); a.room.send('start'); await until(() => b.s.phase === 'racing', 9000); a.room.send('lobby'); await until(() => b.s.stage === 'CANCELLED'); expect(b.s.phase).toBe('finished'); expect(info).toContainEqual({ k: 'end', name: 'Ana' }); await until(() => b.s.stage === 'WAITING'); expect([...b.s.cars.values()].every((c) => c.points === 0)).toBe(true); a.stop(); b.stop();
  });
});
