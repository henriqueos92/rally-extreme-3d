import RAPIER from '@dimforge/rapier3d-compat';
import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MAX_PLAYERS, PROTOCOL_VERSION } from '../../shared/config';
import { TRACKS } from '../../shared/tracks';
import { RaceRoom, roomMetrics } from './raceRoom';
import { getTrack } from './trackStore';

const port = Number(process.env.PORT) || 2567;
const origins = (process.env.ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim());

await RAPIER.init();
getTrack(TRACKS[0].id); // aquece o cache antes de aceitar conexões

const cors = (origin?: string) => (origins.includes('*') ? '*' : origin && origins.includes(origin) ? origin : origins[0]);

const transport = new WebSocketTransport({ maxPayload: 4096, pingInterval: 5000, pingMaxRetries: 3 });
const server = new Server({
  greet: false,
  transport,
  express: (app) => {
    app.use((req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', cors(req.headers.origin)); res.setHeader('Vary', 'Origin'); next();
    });
    app.get('/health', (_q, r) => { r.json({ ok: true, protocol: PROTOCOL_VERSION, uptime: Math.round(process.uptime()) }); });
    app.get('/rooms', async (_q, r) => {
      const l = await matchMaker.query({ name: 'race', private: false });
      r.json(l.map((x) => ({ id: x.roomId, clients: x.clients, max: MAX_PLAYERS, locked: x.locked, ...(x.metadata as object) })));
    });
    if (process.env.METRICS === '1') app.get('/metrics', (_q, r) => {
      const m = process.memoryUsage(), c = process.cpuUsage();
      r.json({ rssMB: +(m.rss / 1048576).toFixed(1), heapMB: +(m.heapUsed / 1048576).toFixed(1), cpuMs: (c.user + c.system) / 1000, t: Date.now(), rooms: [...roomMetrics.values()].map((f) => f()) });
    });
  },
});
server.define('race', RaceRoom);
await server.listen(port);
// o padrão de 5 s fecha a conexão no instante em que um proxy (Render) pode estar reaproveitando
if (transport.server) { const http = transport.server as import('node:http').Server; http.keepAliveTimeout = 75_000; http.headersTimeout = 80_000; }
console.log(`Rally Extreme 3D — servidor na porta ${port}`);
