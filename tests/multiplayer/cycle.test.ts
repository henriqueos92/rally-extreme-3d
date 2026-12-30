import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NetworkManager } from '../../src/multiplayer/networkManager';
import { opts, serve, sleep, tr, until, who, wrap } from './util';

let net: NetworkManager, stop: () => void; void sleep; void tr;
beforeAll(async () => { ({ net, stop } = await serve({ RACE_LIMIT_SECONDS: '10', RESULTS_SECONDS: '5', RECONNECT_SECONDS: '5' })); }); afterAll(() => stop?.());
describe('ciclo da prova', () => {
  it('ciclo completo só no servidor: limite, resultado, volta à sala e prova nova limpa', async () => {
    const a = wrap(await net.create(opts())), b = wrap(await net.join(a.room.roomId, who('Beto'))); await until(() => b.s.cars.size === 2); const log: string[] = [b.s.stage], h = setInterval(() => { if (log.at(-1) !== b.s.stage) log.push(b.s.stage); }, 15); a.input.throttle = 1; a.room.send('start');
    await until(() => b.s.stage === 'RESULTS', 25000); expect(b.s.phase).toBe('finished'); expect(b.s.left).toBeGreaterThan(0); expect([...b.s.cars.values()].every((c) => c.finish < 0 && c.points === 0)).toBe(true); await until(() => b.s.stage === 'WAITING', 9000); await sleep(60); clearInterval(h); expect(log).toEqual(['WAITING', 'COUNTDOWN', 'RACING', 'FINISHED', 'RESULTS', 'RETURNING', 'WAITING']);
    a.room.send('settings', { track: 'serra-branca', laps: 3 }); await until(() => b.s.track.def.id === 'serra-branca' && b.s.laps === 3); a.room.send('start'); await until(() => b.s.stage === 'RACING' && b.s.phase === 'racing', 9000); expect([...b.s.cars.values()].every((c) => c.lap <= 1 && c.best === 0 && c.finish < 0)).toBe(true); expect(b.s.raceTime).toBeLessThan(2); a.stop(); b.stop();
  }, 60000);
});
