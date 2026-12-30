import { MapSchema, Schema, type } from '@colyseus/schema';

/** Estado de baixa frequência (lobby, placar). O movimento segue em pacotes binários. */
export class PlayerState extends Schema {
  @type('uint8') id = 0;
  @type('string') name = '';
  @type('string') vehicle = 'uno-mille';
  @type('uint8') color = 0;
  @type('boolean') ready = false;
  @type('boolean') connected = true;
  @type('uint16') ping = 0;
  @type('uint8') lap = 0;
  @type('uint8') cp = 0;
  @type('uint8') rank = 0;
  @type('int32') finish = -1;
  @type('int32') best = 0;
  @type('uint16') points = 0;
  /** Entrou com a prova em andamento: assiste até a próxima largada. */
  @type('boolean') spectator = false;
  /** Saiu durante a prova: fica só na classificação. */
  @type('boolean') gone = false;
  /** Sem conexão há algum tempo: o carro foi recolhido, mas a vaga continua guardada. */
  @type('boolean') parked = false;
  /** Tick de prova em que a volta atual começou: quem reconecta retoma o cronômetro certo. */
  @type('int32') lapStart = 0;
}
export class RaceState extends Schema {
  @type('string') phase = 'grid';
  /** Estado da sala (shared/lifecycle.ts); `phase` é a fase da simulação. */
  @type('string') stage = 'WAITING';
  @type('string') track = 'serra-branca';
  @type('string') weather = 'limpo';
  @type('uint8') laps = 2;
  @type('string') host = '';
  @type('boolean') isPrivate = false;
  @type('uint32') phaseTick = 0;
  @type('uint32') tick = 0;
  @type('uint16') race = 0;
  /** Segundos que restam: para chegar (em prova) ou para a sala reabrir (encerrada). */
  @type('uint16') left = 0;
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}
