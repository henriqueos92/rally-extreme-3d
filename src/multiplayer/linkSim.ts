/** Condições de rede simuladas (testes e modo de depuração). Preserva a ordem, como o TCP:
 *  uma perda vira atraso de retransmissão que segura os pacotes seguintes. */
export interface LinkConditions { latency: number; jitter: number; loss: number }
export class LinkSim {
  private free = 0;
  constructor(public c: LinkConditions | null) {}
  pass(fn: () => void) {
    if (!this.c) return fn();
    const now = performance.now(), { latency, jitter, loss } = this.c;
    let at = now + latency / 2 + Math.random() * jitter; if (Math.random() < loss) at += Math.max(200, latency * 1.5);
    at = Math.max(at, this.free); this.free = at; setTimeout(fn, at - now);
  }
}
