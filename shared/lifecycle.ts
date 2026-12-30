/** Ciclo de uma corrida na sala. O servidor é o único que muda de estado; os clientes só acompanham. */
export type Stage = 'WAITING' | 'COUNTDOWN' | 'RACING' | 'FINISHING' | 'FINISHED' | 'RESULTS' | 'RETURNING' | 'CANCELLED';

/** De cada estado, para onde é permitido ir. Qualquer outra mudança é recusada. */
export const NEXT: Record<Stage, readonly Stage[]> = {
  WAITING: ['COUNTDOWN'],
  COUNTDOWN: ['RACING', 'CANCELLED'],
  RACING: ['FINISHING', 'FINISHED', 'CANCELLED'],
  FINISHING: ['FINISHED', 'CANCELLED'],
  FINISHED: ['RESULTS', 'RETURNING'],
  RESULTS: ['RETURNING'],
  CANCELLED: ['RETURNING'],
  RETURNING: ['WAITING'],
};

/** Segundos em cada estado de passagem. */
export const FINISHED_SECONDS = 3, CANCELLED_SECONDS = 3, RETURNING_SECONDS = 1;

export class Lifecycle {
  stage: Stage = 'WAITING'; since = 0;
  constructor(private changed?: (to: Stage, from: Stage) => void) {}
  can(to: Stage) { return NEXT[this.stage].includes(to); }
  go(to: Stage, now: number) {
    if (!this.can(to)) return false; const from = this.stage; this.stage = to; this.since = now; this.changed?.(to, from); return true;
  }
  /** Prova em curso: dá para encerrar antes da hora. */
  get running() { return this.stage === 'COUNTDOWN' || this.stage === 'RACING' || this.stage === 'FINISHING'; }
}
