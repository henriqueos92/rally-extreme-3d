import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '../../shared/config';

export interface RoomInfo { id: string; clients: number; max: number; locked: boolean; host?: string; track?: string; weather?: string; laps?: number; phase?: string }
export interface JoinInfo { name: string; vehicle: string; color: number }

/** Descoberta do servidor e das salas. O endereço vem de config.json, em tempo de execução. */
export class NetworkManager {
  static async loadUrl(base = './'): Promise<string> {
    const q = new URLSearchParams(location.search).get('server'); if (q && /^wss?:\/\//.test(q) && /^(localhost|127\.0\.0\.1)$/.test(new URL(q).hostname)) return q;
    try { const c = await (await fetch(`${base}config.json`, { cache: 'no-store' })).json(); if (typeof c.serverUrl === 'string' && c.serverUrl) return c.serverUrl; } catch { /* usa o padrão */ }
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:2567`;
  }
  private client: Client; private http: string;
  constructor(url: string) { this.client = new Client(url); this.http = url.replace(/^ws/, 'http').replace(/\/$/, ''); }

  /** Serviços gratuitos hibernam: espera o servidor acordar. */
  async wake(onWait?: (s: number) => void, timeoutMs = 75000) {
    const t0 = Date.now();
    for (;;) {
      try { const r = await fetch(`${this.http}/health`, { signal: AbortSignal.timeout(6000) }); if (r.ok) { const j = await r.json(); if (j.protocol !== PROTOCOL_VERSION) throw new Error('versão'); return true; } } catch (e) { if ((e as Error).message === 'versão') throw new Error('Versão do servidor incompatível com a do jogo.'); }
      if (Date.now() - t0 > timeoutMs) return false;
      onWait?.(Math.round((Date.now() - t0) / 1000)); await new Promise((r) => setTimeout(r, 1500));
    }
  }
  async list(): Promise<RoomInfo[]> { return (await fetch(`${this.http}/rooms`, { signal: AbortSignal.timeout(6000) })).json(); }
  create(o: JoinInfo & { private: boolean; track: string; laps: number; weather: string }): Promise<Room> { return this.again(() => this.client.create('race', { ...o, v: PROTOCOL_VERSION })); }
  join(code: string, o: JoinInfo): Promise<Room> { return this.again(() => this.client.joinById(code, { ...o, v: PROTOCOL_VERSION })); }
  /** O pedido nem chegou ao servidor (rede oscilou, conexão reaproveitada já fechada): tenta mais uma vez. Recusas do servidor passam direto. */
  private async again<T>(f: () => Promise<T>): Promise<T> { try { return await f(); } catch (e) { if (!/fetch|network|load failed/i.test(String((e as Error)?.message))) throw e; await new Promise((r) => setTimeout(r, 400)); return f(); } }
  /** Retoma a vaga guardada; o servidor pode ainda não ter percebido a queda, por isso insiste um pouco. */
  async resume(token: string): Promise<Room> { for (let i = 0; ; i++) try { return await this.client.reconnect(token); } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 700)); } }
  /** Prefere uma sala que ainda não largou; sem nenhuma, abre outra. */
  async quick(o: JoinInfo): Promise<Room> {
    for (const r of (await this.list()).filter((x) => x.phase === 'grid' && !x.locked).sort((a, b) => b.clients - a.clients).slice(0, 3)) try { return await this.join(r.id, o); } catch { /* encheu ou largou agora: tenta a próxima */ }
    return this.client.create('race', { ...o, private: false, v: PROTOCOL_VERSION });
  }
}
