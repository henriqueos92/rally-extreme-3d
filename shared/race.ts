import type RAPIER from '@dimforge/rapier3d-compat';
import { AIController, RacingLine, type Difficulty } from './ai';
import { ABANDON_SECONDS, CHECKPOINTS, COUNTDOWN_SECONDS, DROP_GHOST_SECONDS, DT, FINISH_GRACE_SECONDS, POINTS, TICK_RATE } from './config';
import { crushAll } from './contact';
import { CELL, GRID, WORLD_SIZE, type Track } from './track';
import { getVehicleSpec, neutralInput, STATIC_GROUPS, Vehicle, type CarInput, type Rapier } from './vehicle';

export type Phase = 'grid' | 'countdown' | 'racing' | 'finished';

export interface Car {
  id: number; name: string; color: number; vehicle: Vehicle; input: CarInput; ai: AIController | null;
  slot: number; idx: number; lap: number; nextCp: number; safeIdx: number;
  /** Progresso total em metros (monotônico por checkpoints). */
  progress: number; rank: number; lapStart: number; bestLap: number; lastLap: number;
  finishTick: number; retired: boolean;
  /** Saiu da sala: o carro deixa o mundo, mas o resultado continua na classificação. */
  gone: boolean;
  /** Ticks desde que a conexão caiu (0 = presente) e se o carro já foi recolhido da pista. */
  away: number; parked: boolean; resetCd: number; wrongWay: number; points: number;
}
export type RaceEvent =
  | { type: 'checkpoint'; id: number; cp: number; tick: number }
  | { type: 'lap'; id: number; lap: number; ticks: number }
  | { type: 'finish'; id: number; tick: number; rank: number }
  | { type: 'reset'; id: number }
  | { type: 'phase'; phase: Phase };

/** Cria o mundo Rapier com o relevo e os obstáculos sólidos. */
export function createWorld(R: Rapier, track: Track) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const V = GRID + 1, h = new Float32Array(V * V);
  for (let ix = 0; ix < V; ix++) for (let iz = 0; iz < V; iz++) h[ix * V + iz] = track.heights[iz * V + ix];
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const add = (d: RAPIER.ColliderDesc) => world.createCollider(d.setCollisionGroups(STATIC_GROUPS), fixed);
  add(R.ColliderDesc.heightfield(GRID, GRID, h, { x: WORLD_SIZE, y: 1, z: WORLD_SIZE }).setFriction(0.35));
  for (const t of track.trees) if (t.solid) add(R.ColliderDesc.cylinder(1.6, t.r + 0.05).setTranslation(t.x, t.y + 1.5, t.z).setFriction(0.3).setRestitution(0.15));
  for (const r of track.rocks) if (r.solid) add(R.ColliderDesc.ball(r.r * 0.86).setTranslation(r.x, r.y + r.r * 0.2, r.z).setFriction(0.4));
  // pontas em cunha que entram na peça vizinha: numa emenda reta o carro enroscaria ao passar de raspão
  for (const b of track.barriers) {
    const z = b.len / 2, p: number[] = []; for (const y of [-0.75, 0.75]) for (const e of [-1, 1]) p.push(-0.12, y, e * (z - 0.25), 0.12, y, e * (z - 0.25), 0, y, e * (z + 0.45));
    add(R.ColliderDesc.convexHull(new Float32Array(p))!.setTranslation(b.x, b.y + 0.5, b.z).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }).setFriction(0.12).setRestitution(0.2));
  }
  for (const b of track.solids) {
    const [x, , z] = [b.x, 0, b.z], q = { x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) };
    if (b.tip) { const y = -b.hy, p = new Float32Array([-b.hx, y, -b.hz, b.hx, y, -b.hz, b.hx, y, b.hz, -b.hx, y, b.hz, 0, b.hy, 0]); add(R.ColliderDesc.convexHull(p)!.setTranslation(x, b.y + b.hy, z).setRotation(q).setFriction(0.3)); }
    else if (Math.abs(track.lateral[Math.round((z + WORLD_SIZE / 2) / CELL) * V + Math.round((x + WORLD_SIZE / 2) / CELL)]) < 61.9 || b.hx > 20 || b.hz > 20) add(R.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(x, b.y + b.hy, z).setRotation(q).setFriction(0.25).setRestitution(0.08));
  }
  for (const p of track.props) if (p.type === 'chalet') add(R.ColliderDesc.cuboid(5.2, 4, 4.2).setTranslation(p.x, p.y + 3, p.z)
    .setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }));
  return world;
}

/**
 * Simulação completa de uma corrida. O servidor a executa como autoridade;
 * no modo individual o navegador executa exatamente a mesma classe.
 */
export class RaceSim {
  world: RAPIER.World; cars = new Map<number, Car>(); events: RaceEvent[] = [];
  phase: Phase = 'grid'; tick = 0; phaseTick = 0; firstFinish = -1; line: RacingLine | null = null;
  laps: number;
  /** Segundos: para chegar depois do vencedor, para a prova inteira e até recolher o carro de quem caiu. */
  grace = FINISH_GRACE_SECONDS; limit = Infinity; parkAfter = ABANDON_SECONDS;

  constructor(private R: Rapier, public track: Track, laps?: number) { this.world = createWorld(R, track); this.laps = laps ?? track.def.defaultLaps; }

  addCar(id: number, name: string, vehicleId: string, color: number, ai?: Difficulty): Car {
    const used = new Set([...this.cars.values()].map((c) => c.slot)); let slot = 0; while (used.has(slot)) slot++;
    if (ai && !this.line) this.line = new RacingLine(this.track);
    const car: Car = {
      id, name, color, vehicle: new Vehicle(this.R, this.world, getVehicleSpec(vehicleId), this.track), input: neutralInput(),
      ai: ai ? new AIController(this.track, this.line!, ai, id + 1) : null, slot, idx: 0, lap: 0, nextCp: 1, safeIdx: 0,
      progress: 0, rank: this.cars.size + 1, lapStart: 0, bestLap: 0, lastLap: 0, finishTick: -1, retired: false, gone: false, away: 0, parked: false, resetCd: 0, wrongWay: 0, points: 0,
    };
    this.cars.set(id, car); this.toGrid(car);
    return car;
  }

  setVehicle(car: Car, vehicleId: string) {
    if (car.vehicle.spec.id === vehicleId) return;
    car.vehicle.remove(); car.vehicle = new Vehicle(this.R, this.world, getVehicleSpec(vehicleId), this.track); this.toGrid(car);
  }

  removeCar(id: number) { const c = this.cars.get(id); if (c) { if (!c.gone) c.vehicle.remove(); this.cars.delete(id); } }
  /** O piloto foi embora: perde a prova, a não ser que já tenha chegado. */
  abandon(id: number) {
    const c = this.cars.get(id); if (!c || c.gone) return;
    c.vehicle.remove(); c.gone = true; c.parked = false; if (c.finishTick < 0) c.retired = true; this.rankCars();
  }

  /** A conexão caiu: o carro freia, vira fantasma e, se demorar, é recolhido. Volta, posição e tempo ficam guardados. */
  drop(id: number) { const c = this.cars.get(id); if (c && !c.gone && !c.away) c.away = 1; }
  /** Reconectou: retoma de onde parou, com o relógio da prova correndo o tempo todo. */
  comeBack(id: number) {
    const c = this.cars.get(id); if (!c || c.gone || !c.away) return; c.away = 0; c.input = neutralInput(); if (!c.parked) return;
    c.parked = false; c.vehicle.body.setEnabled(true); if (this.phase === 'grid' || this.phase === 'countdown') this.placeOnSlot(c); else this.respawn(c);
  }
  private park(c: Car) { c.parked = true; c.vehicle.ghost = 0; c.vehicle.body.setEnabled(false); }
  private placeOnSlot(c: Car) { const g = this.track.gridSlot(c.slot); c.vehicle.place(g.x, g.y + 0.05, g.z, g.yaw); }

  private toGrid(c: Car) {
    const g = this.track.gridSlot(c.slot);
    c.vehicle.place(g.x, g.y + 0.05, g.z, g.yaw);
    c.idx = this.track.nearest(g.x, g.z); c.safeIdx = c.idx; c.lap = 0; c.nextCp = 0; c.progress = this.rel(c.idx) - this.track.n;
    c.finishTick = -1; c.retired = false; c.bestLap = 0; c.lastLap = 0; c.lapStart = 0; c.wrongWay = 0;
  }

  /** Índice relativo à linha de largada. */
  rel(idx: number) { return (idx - this.track.startIndex + this.track.n) % this.track.n; }

  setPhase(p: Phase) { this.phase = p; this.phaseTick = this.tick; this.events.push({ type: 'phase', phase: p }); }

  resetToGrid() {
    for (const c of [...this.cars.values()]) if (c.gone) this.cars.delete(c.id);
    [...this.cars.values()].sort((a, b) => a.slot - b.slot).forEach((c, i) => { c.slot = i; this.toGrid(c); });
    this.firstFinish = -1; this.rankCars(); this.setPhase('grid');
  }
  /** Segundos até a prova ser encerrada para quem ainda corre; 0 antes da primeira chegada. */
  graceLeft() {
    if (this.phase !== 'racing') return 0; const lim = this.limit - (this.tick - this.phaseTick) / TICK_RATE;
    return this.firstFinish >= 0 ? Math.max(0, Math.min(lim, this.grace - (this.tick - this.firstFinish) / TICK_RATE)) : lim < 60 ? Math.max(0, lim) : 0;
  }
  /** Encerramento antecipado: congela a classificação do momento, sem pontos. */
  cancel() { if (this.phase !== 'racing' && this.phase !== 'countdown') return; this.rankCars(); this.setPhase('finished'); }
  startCountdown() { this.setPhase('countdown'); }

  /** Ticks de corrida desde a largada (0 antes dela). */
  raceTicks() { return this.phase === 'racing' ? this.tick - this.phaseTick : 0; }
  countdownLeft() { return this.phase === 'countdown' ? COUNTDOWN_SECONDS - (this.tick - this.phaseTick) / TICK_RATE : 0; }

  respawn(c: Car) {
    const i = c.safeIdx, lat = ((c.slot % 3) - 1) * 1.8, p = this.track.pointAt(i, lat);
    c.vehicle.place(p.x, p.y + 0.25, p.z, p.yaw); c.vehicle.ghost = 150; c.idx = i; c.resetCd = 120;
    this.events.push({ type: 'reset', id: c.id });
  }

  step() {
    this.tick++;
    if (this.phase === 'countdown' && this.tick - this.phaseTick >= COUNTDOWN_SECONDS * TICK_RATE) {
      this.setPhase('racing'); for (const c of this.cars.values()) c.lapStart = this.tick;
    }
    const frozen = this.phase === 'grid' || this.phase === 'countdown';
    const all = [...this.cars.values()].filter((c) => !c.gone && !c.parked);
    let pos: { x: number; z: number; speed: number; id: number }[] | null = null;
    for (const c of all) {
      if (c.ai && !frozen) {
        pos ??= all.map((o) => ({ x: o.vehicle.p.x, z: o.vehicle.p.z, speed: o.vehicle.speed, id: o.id }));
        const near = pos.filter((o) => o.id !== c.id && Math.abs(o.x - c.vehicle.p.x) < 40 && Math.abs(o.z - c.vehicle.p.z) < 40);
        c.ai.update(c.vehicle, c.idx, near, c.input);
      }
      if (c.away) {
        c.away++; c.input = { ...neutralInput(), brake: c.vehicle.speed > 1 ? 0.7 : 0, handbrake: c.vehicle.speed <= 1 }; if (c.away > DROP_GHOST_SECONDS * TICK_RATE) c.vehicle.ghost = 2;
        if (c.away > this.parkAfter * TICK_RATE) { this.park(c); continue; }
      }
      if (c.resetCd > 0) c.resetCd--;
      if (c.input.reset && c.resetCd === 0 && !frozen) this.respawn(c);
      const done = c.finishTick >= 0 || c.retired || this.phase === 'finished';
      if (done && !c.ai) { c.vehicle.step({ throttle: 0, brake: c.vehicle.speed > 1 ? 0.5 : 0, steer: c.input.steer, handbrake: c.vehicle.speed <= 1, reset: false }); }
      else c.vehicle.step(c.input, frozen);
    }
    const live = all.filter((c) => !c.parked); crushAll(live.map((c) => c.vehicle));
    this.world.step();
    for (const c of live) { c.vehicle.sync(); this.guard(c); this.progressCar(c); }
    if (this.tick % 6 === 0) this.rankCars();
    if (this.phase === 'racing') {
      // só conta quem ainda disputa; sem ninguém na pista a prova termina na hora
      const active = [...this.cars.values()].filter((c) => !c.gone && !c.retired), humans = active.filter((c) => !c.ai), pend = humans.length ? humans : active;
      if (pend.every((c) => c.finishTick >= 0) || (this.firstFinish >= 0 && this.tick - this.firstFinish > this.grace * TICK_RATE) || this.tick - this.phaseTick > this.limit * TICK_RATE) {
        this.rankCars(); this.award(); this.setPhase('finished');
      }
    }
  }

  /** Recupera carros que saíram do mundo ou divergiram numericamente. */
  private guard(c: Car) {
    const p = c.vehicle.p, lim = WORLD_SIZE / 2 - 12;
    if (!Number.isFinite(p.x + p.y + p.z) || Math.abs(p.x) > lim || Math.abs(p.z) > lim || p.y < (this.track.def.river?.level ?? this.track.def.sea?.level ?? -1e9) || p.y < this.track.heightAt(p.x, p.z) - 3) this.respawn(c);
  }

  private progressCar(c: Car) {
    const tr = this.track, n = tr.n, p = c.vehicle.p;
    c.idx = tr.nearest(p.x, p.z, c.idx, 12);
    if (c.finishTick >= 0 || this.phase !== 'racing') return;
    const r = this.rel(c.idx), seg = n / CHECKPOINTS, onTrack = Math.abs(tr.lateralAt(p.x, p.z, c.idx)) < tr.hw[c.idx] + 14;
    // checkpoint 0 = linha de largada/chegada; precisa ser cruzado em ordem
    const cpPos = c.nextCp * seg, past = c.nextCp === 0 ? r < seg * 0.5 : r >= cpPos && r < cpPos + seg * 0.6;
    if (past && onTrack) {
      if (c.nextCp === 0) {
        if (c.lap > 0) {
          const t = this.tick - c.lapStart; c.lastLap = t; if (!c.bestLap || t < c.bestLap) c.bestLap = t;
          this.events.push({ type: 'lap', id: c.id, lap: c.lap, ticks: t }); c.lapStart = this.tick;
        }
        c.lap++;
        if (c.lap > this.laps) {
          c.finishTick = this.tick - this.phaseTick; c.progress = this.laps * n;
          if (this.firstFinish < 0) this.firstFinish = this.tick;
          this.rankCars(); this.events.push({ type: 'finish', id: c.id, tick: c.finishTick, rank: c.rank }); return;
        }
      }
      this.events.push({ type: 'checkpoint', id: c.id, cp: c.nextCp, tick: this.tick - this.phaseTick });
      c.nextCp = (c.nextCp + 1) % CHECKPOINTS;
    }
    // o progresso nunca ultrapassa o próximo checkpoint não validado (impede atalhos)
    const lo = c.nextCp === 0 ? (CHECKPOINTS - 1) * seg : (c.nextCp - 1) * seg, hi = c.nextCp === 0 ? n : c.nextCp * seg;
    const lapBase = (c.lap - 1) * n;
    if (c.lap === 0) c.progress = (r > n / 2 ? r - n : 0) ;
    else c.progress = lapBase + Math.min(hi, Math.max(lo, r));
    if (onTrack && r >= lo - 5 && r <= hi && c.vehicle.isGrounded() && c.vehicle.upY() > 0.6) c.safeIdx = c.idx;
    const dir = c.vehicle.v.x * tr.tx[c.idx] + c.vehicle.v.z * tr.tz[c.idx];
    c.wrongWay = dir < -4 ? c.wrongWay + 1 : 0;
  }

  rankCars() {
    const l = [...this.cars.values()].sort((a, b) => {
      const fa = a.finishTick >= 0, fb = b.finishTick >= 0;
      if (fa && fb) return a.finishTick - b.finishTick || a.id - b.id;
      if (fa !== fb) return fa ? -1 : 1;
      if (a.retired !== b.retired) return a.retired ? 1 : -1;
      return b.progress - a.progress || a.slot - b.slot;
    });
    l.forEach((c, i) => { c.rank = i + 1; });
    return l;
  }
  private award() { for (const c of this.cars.values()) if (c.finishTick >= 0 && !c.gone) c.points += POINTS[c.rank - 1] ?? 0; }

  dispose() { this.world.free(); }
}
