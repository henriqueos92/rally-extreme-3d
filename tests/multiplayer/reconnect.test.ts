import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NetworkManager } from '../../src/multiplayer/networkManager';
import { opts, serve, sleep, tr, until, who, wrap } from './util';

let net: NetworkManager, stop: () => void; void sleep; void tr;
beforeAll(async () => { ({ net, stop } = await serve({ RECONNECT_SECONDS: '8', ABANDON_SECONDS: '2' })); }); afterAll(() => stop?.());
describe('queda e retorno', () => {
  it('o anfitrião cai: a prova segue, o carro é recolhido e a vaga volta com volta, checkpoint e tempo', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b.s.cars.size === 2); a.room.send('start'); await until(() => b.s.phase === 'racing', 9000); a.input.throttle = b.input.throttle = 1; await sleep(3000); const id = a.s.localId, key = a.room.sessionId, token = a.s.token, before = { ...a.room.state.players.get(key).toJSON() };
    // página fechada sem sair da sala
    a.freeze(); a.s.detach(); a.room.reconnection.enabled = false; (a.room.connection as any).transport.ws.close(4010); await until(() => b.room.state.host === b.room.sessionId); expect(b.s.phase).toBe('racing'); await until(() => b.s.cars.get(id)?.parked, 6000); expect(b.room.state.stage).toBe('RACING');
    const v = b.s.cars.get(b.s.localId)!.speed; expect(v).toBeGreaterThan(3); const a2 = wrap(await net.resume(token)); await until(() => a2.s.pred && b.s.cars.get(id)?.parked === false); expect([a2.s.localId, a2.room.sessionId, a2.s.spectator]).toEqual([id, key, false]); const now = a2.room.state.players.get(key); expect(now.lap).toBe(before.lap); expect(now.cp).toBeGreaterThanOrEqual(before.cp); await until(() => a2.s.raceTime > 5, 1000); await until(() => a2.room.state.host === key && b.room.state.host === key); // o comando da sala volta com quem a criou
   
    a2.input.throttle = 1; await sleep(2500); expect(a2.s.cars.get(id)!.speed).toBeGreaterThan(3); a2.stop(); b.stop();
  });
  it('sem retorno no prazo, quem caiu vira abandono e a prova dos outros continua', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b.s.cars.size === 2); a.room.send('start'); await until(() => a.s.phase === 'racing', 9000); b.freeze(); b.s.detach(); b.room.reconnection.enabled = false; (b.room.connection as any).transport.ws.close(4010);
    await until(() => a.s.absent.length === 1, 12000); expect(a.s.absent[0]).toMatchObject({ name: 'Beto', finish: -1 }); expect(a.s.phase).toBe('racing'); a.stop();
  }, 30000);
});
