import type { Phase, RaceEvent } from '../../shared/race';
import type { Stage } from '../../shared/lifecycle';
import { RaceSim } from '../../shared/race';
import { DT, TICK_RATE } from '../../shared/config';
import type { Difficulty } from '../../shared/ai';
import { newGroundSample, type Track } from '../../shared/track';
import { getVehicleSpec, neutralInput, type CarInput, type Rapier, type Vehicle, type VehicleSpec } from '../../shared/vehicle';

/** Visão de um carro para renderização, áudio e HUD: independe da origem (local ou rede). */
export class CarView {
  x = 0; y = 0; z = 0; qx = 0; qy = 0; qz = 0; qw = 1; vx = 0; vy = 0; vz = 0;
  steer = 0; rpm = 900; gear = 1; slip = 0; braking = false; throttle = false; grounded = true; ghost = false; connected = true; /** Sem conexão há tempo demais: o carro foi recolhido da pista. */ parked = false;
  comp = [0.07, 0.07, 0.07, 0.07]; spin = [0, 0, 0, 0]; omega = [0, 0, 0, 0];
  /** Por roda: em contato, superfície dominante, velocidade de escorregamento. */
  contact = [false, false, false, false]; surface = [0, 0, 0, 0]; wslip = [0, 0, 0, 0];
  lap = 0; cp = 0; rank = 0; finish = -1; best = 0; points = 0; progress = 0; wrongWay = false;
  constructor(public id: number, public name: string, public color: number, public spec: VehicleSpec) {}
  get speed() { return Math.hypot(this.vx, this.vy, this.vz); }
  /** Velocidade longitudinal (m/s). */
  get forward() { return this.vx * 2 * (this.qx * this.qz + this.qy * this.qw) + this.vy * 2 * (this.qy * this.qz - this.qx * this.qw) + this.vz * (1 - 2 * (this.qx ** 2 + this.qy ** 2)); }
}

export interface Absent { name: string; color: number; finish: number; best: number; points: number }
export interface RaceSession {
  readonly online: boolean; track: Track; laps: number; weather: string; localId: number;
  /** Assiste sem carro próprio (entrou com a prova em andamento). */
  spectator: boolean;
  /** Carro que a câmera acompanha quando não é o próprio. */
  focus: number;
  /** Quem abandonou, para a classificação. */
  absent: Absent[];
  /** Estado da sala no servidor; vazio na corrida individual. */
  stage: Stage | '';
  /** Segundos restantes para chegar ou para a sala reabrir; 0 quando não se aplica. */
  left: number;
  cars: Map<number, CarView>; phase: Phase; countdown: number; raceTime: number;
  events: RaceEvent[];
  /** Avança a simulação e atualiza as poses. `read` é chamado uma vez por tick fixo. */
  update(dt: number, read: () => CarInput): void;
  dispose(): void;
}

const g = newGroundSample();
/** Deriva compressão, contato e superfície das rodas a partir da pose (usado em carros remotos). */
export function deriveWheels(c: CarView, track: Track) {
  const s = c.spec, { qx, qy, qz, qw } = c;
  const lx = 1 - 2 * (qy * qy + qz * qz), ly = 2 * (qx * qy + qz * qw), lz = 2 * (qx * qz - qy * qw);
  const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
  const fx = 2 * (qx * qz + qy * qw), fy = 2 * (qy * qz - qx * qw), fz = 1 - 2 * (qx * qx + qy * qy);
  const top = s.radius + s.travel - (s.mass * 9.81) / 4 / s.spring;
  for (let i = 0; i < 4; i++) {
    const ox = i % 2 ? -s.trackW / 2 : s.trackW / 2, oz = i < 2 ? s.wheelBase / 2 : -s.wheelBase / 2;
    const bx = c.x + lx * ox + fx * oz, by = c.y + ly * ox + fy * oz, bz = c.z + lz * ox + fz * oz;
    track.sample(bx, bz, g);
    const t = (by + uy * top - g.h) / Math.max(0.3, uy + ux * g.nx + uz * g.nz), k = s.travel + s.radius - t;
    c.contact[i] = k > 0; c.comp[i] = Math.max(0, Math.min(k, s.travel));
    let b = 0; for (let m = 0; m < 5; m++) if (g.w[m] > b) { b = g.w[m]; c.surface[i] = track.fx[m]; }
    c.wslip[i] = c.slip;
  }
}

/** Copia o estado físico interpolado entre dois ticks. */
export class PoseLerp {
  private a = new Float64Array(7); private b = new Float64Array(7);
  constructor(v: Vehicle) { this.push(v); this.push(v); }
  push(v: Vehicle) { this.a.set(this.b); const b = this.b; b[0] = v.p.x; b[1] = v.p.y; b[2] = v.p.z; b[3] = v.q.x; b[4] = v.q.y; b[5] = v.q.z; b[6] = v.q.w; }
  snap(v: Vehicle) { this.push(v); this.push(v); }
  apply(c: CarView, t: number) {
    const { a, b } = this;
    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 4) t = 1; // reposicionamento
    c.x = a[0] + (b[0] - a[0]) * t; c.y = a[1] + (b[1] - a[1]) * t; c.z = a[2] + (b[2] - a[2]) * t;
    const s = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
    let x = a[3] + (b[3] * s - a[3]) * t, y = a[4] + (b[4] * s - a[4]) * t, z = a[5] + (b[5] * s - a[5]) * t, w = a[6] + (b[6] * s - a[6]) * t;
    const l = 1 / Math.hypot(x, y, z, w); x *= l; y *= l; z *= l; w *= l; c.qx = x; c.qy = y; c.qz = z; c.qw = w;
  }
}
export function copyVehicle(c: CarView, v: Vehicle, dt: number) {
  c.vx = v.v.x; c.vy = v.v.y; c.vz = v.v.z; c.steer = v.steer; c.rpm = v.rpm; c.gear = v.gear; c.braking = v.braking; c.throttle = v.throttleOut > 0.3; c.ghost = v.ghost > 0;
  let sl = 0, gr = false;
  v.wheels.forEach((w, i) => {
    const k = Math.hypot(w.slip, w.slipLat); c.contact[i] = w.grounded; c.surface[i] = w.surface; c.wslip[i] = w.grounded ? k : 0;
    c.comp[i] += (w.comp - c.comp[i]) * Math.min(1, dt * 40); c.omega[i] = w.omega; c.spin[i] = (c.spin[i] + w.omega * dt) % (Math.PI * 2);
    if (w.grounded) { gr = true; sl = Math.max(sl, k); }
  });
  c.slip = sl; c.grounded = gr;
}

/** Corrida individual: a mesma RaceSim do servidor, executada no navegador. */
export class LocalSession implements RaceSession {
  readonly online = false; readonly stage = '' as const; readonly spectator = false; focus = -1; absent: Absent[] = []; cars = new Map<number, CarView>(); localId = 0; events: RaceEvent[] = [];
  sim: RaceSim; laps: number; private acc = 0; private lerp = new Map<number, PoseLerp>();
  constructor(R: Rapier, public track: Track, public weather: string, o: { name: string; vehicle: string; color: number; laps: number; bots: number; difficulty: Difficulty; autopilot?: boolean }) {
    this.sim = new RaceSim(R, track, o.laps); this.laps = o.laps;
    const names = ['Zé da Escada', 'Tonhão', 'Marlene 4x4', 'Seu Osvaldo', 'Carlinhos', 'Dona Neide', 'Juca Freio', 'Beto Turbo', 'Nando', 'Cida Curva', 'Mauro Elétrica', 'Tião', 'Rosana', 'Paulão', 'Edu Neve', 'Vandinha', 'Gilson', 'Lúcia', 'Marquinhos', 'Alemão', 'Sandra', 'Wesley', 'Iara', 'Toninho', 'Helga', 'Dirceu', 'Kelly', 'Romeu', 'Bia'];
    const kinds = ['uno-mille', 'uno-4x4', 'uno-traseira'];
    // jogador larga no meio do pelotão
    const at = Math.floor(o.bots / 2);
    for (let i = 0, b = 0; i <= o.bots; i++) {
      if (i === at) this.sim.addCar(0, o.name, o.vehicle, o.color, o.autopilot ? o.difficulty : undefined);
      else { this.sim.addCar(b + 1, names[b % names.length], kinds[(b * 7 + 1) % 3], (b * 3 + 1) % 8, o.difficulty); b++; }
    }
    for (const c of this.sim.cars.values()) { this.cars.set(c.id, new CarView(c.id, c.name, c.color, getVehicleSpec(c.vehicle.spec.id))); this.lerp.set(c.id, new PoseLerp(c.vehicle)); }
    this.refresh(0);
  }
  get phase() { return this.sim.phase; }
  get left() { return Math.ceil(this.sim.graceLeft()); }
  get countdown() { return this.sim.countdownLeft(); }
  get raceTime() { const c = this.sim.cars.get(0)!; return c.finishTick >= 0 ? c.finishTick / TICK_RATE : this.sim.phase === 'finished' ? 0 : this.sim.raceTicks() / TICK_RATE; }
  start() { this.sim.startCountdown(); }
  restart() { this.sim.resetToGrid(); for (const c of this.sim.cars.values()) this.lerp.get(c.id)!.snap(c.vehicle); this.sim.startCountdown(); }
  update(dt: number, read: () => CarInput) {
    this.acc = Math.min(this.acc + dt, DT * 5);
    while (this.acc >= DT) {
      this.acc -= DT; const me = this.sim.cars.get(0)!; const i = read(); if (!me.ai) me.input = i;
      this.sim.step(); for (const c of this.sim.cars.values()) this.lerp.get(c.id)!.push(c.vehicle);
    }
    if (this.sim.events.length) { this.events.push(...this.sim.events); this.sim.events.length = 0; }
    this.refresh(dt);
  }
  private refresh(dt: number) {
    const t = this.acc / DT;
    for (const c of this.sim.cars.values()) {
      const v = this.cars.get(c.id)!; this.lerp.get(c.id)!.apply(v, t); copyVehicle(v, c.vehicle, dt);
      v.lap = c.lap; v.cp = c.nextCp; v.rank = c.rank; v.finish = c.finishTick; v.best = c.bestLap; v.points = c.points; v.progress = c.progress; v.wrongWay = c.wrongWay > 60;
    }
  }
  dispose() { this.sim.dispose(); }
}
void neutralInput;
