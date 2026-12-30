/** Constantes compartilhadas entre cliente e servidor. */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
/** Envio de snapshots (configurável por SNAPSHOT_RATE no servidor; 20–30 recomendado). */
export const DEFAULT_SNAPSHOT_RATE = 20;
export const MAX_PLAYERS = 30;
export const COUNTDOWN_SECONDS = 5;
/** Após o primeiro colocado chegar, tempo restante para os demais. */
export const FINISH_GRACE_SECONDS = 90;
export const PROTOCOL_VERSION = 1;
export const CHECKPOINTS = 12;
export const POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
