import { type CarInput, neutralInput } from '../../shared/vehicle';

/**
 * Fila de entradas de um jogador. O servidor consome no máximo UMA entrada por tick:
 * acelerar o relógio do cliente não rende velocidade extra.
 */
export class InputBuffer {
  private q: { seq: number; input: CarInput }[] = []; private lastRecv = 0;
  ack = 0; last: CarInput = neutralInput(); starved = 0; dropped = 0;
  constructor(private max = 14) {}
  get length() { return this.q.length; }
  push(firstSeq: number, list: CarInput[]) {
    // seq avança de forma contígua; saltos grandes indicam cliente inválido ou reconectado
    list.forEach((input, i) => { const seq = firstSeq + i; if (seq > this.lastRecv) { this.lastRecv = seq; this.q.push({ seq, input }); } });
    while (this.q.length > this.max) { this.q.shift(); this.dropped++; }
  }
  next(): CarInput {
    const e = this.q.shift();
    if (e) { this.ack = e.seq; this.last = e.input; this.starved = 0; return e.input; }
    this.starved++;
    // sem dados: repete por 0,5 s e depois solta os pedais
    if (this.starved > 30) this.last = { ...neutralInput(), steer: 0, brake: 0 };
    else if (this.last.reset) this.last = { ...this.last, reset: false };
    return this.last;
  }
  reset() { this.q.length = 0; this.ack = 0; this.lastRecv = 0; this.starved = 0; this.last = neutralInput(); }
}
