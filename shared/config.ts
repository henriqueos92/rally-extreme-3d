/** Constantes compartilhadas entre cliente e servidor. */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
/** Envio de snapshots (configurável por SNAPSHOT_RATE no servidor; 20–30 recomendado). */
export const DEFAULT_SNAPSHOT_RATE = 20;
export const MAX_PLAYERS = 30;
export const COUNTDOWN_SECONDS = 5;
/** Após o primeiro colocado chegar, tempo restante para os demais. */
export const FINISH_GRACE_SECONDS = 90;
/** Com a prova encerrada, a sala reabre sozinha depois deste tempo. */
export const REOPEN_SECONDS = 60;
/** Limite total de uma prova: ninguém segura a sala para sempre. */
export const raceLimit = (laps: number) => 300 + 300 * laps;
/** Quem caiu para de atrapalhar depois de GHOST e sai da pista depois de ABANDON segundos. */
export const DROP_GHOST_SECONDS = 2, ABANDON_SECONDS = 12;
export const PROTOCOL_VERSION = 3;
export const CHECKPOINTS = 12;
export const POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
