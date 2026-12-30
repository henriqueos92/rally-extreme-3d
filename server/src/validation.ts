import { VEHICLES } from '../../shared/vehicle';
import { TRACKS } from '../../shared/tracks';

/** Balde de fichas por cliente: limita mensagens abusivas sem punir rajadas de rede. */
export class RateLimiter {
  private tokens: number; private last: number;
  constructor(private rate: number, private burst: number, now = Date.now()) { this.tokens = burst; this.last = now; }
  take(now = Date.now(), cost = 1) {
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.rate); this.last = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost; return true;
  }
}
export const COLORS = 8;
export const validVehicle = (v: unknown): v is string => typeof v === 'string' && VEHICLES.some((x) => x.id === v);
export const validTrack = (v: unknown): v is string => typeof v === 'string' && TRACKS.some((x) => x.id === v);
export const validColor = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < COLORS;
export const validLaps = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10;
export const validWeather = (v: unknown): v is string => v === 'limpo' || v === 'nublado' || v === 'nevasca' || v === 'entardecer';
