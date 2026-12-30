import { Track } from '../../shared/track';
import { getTrackDef } from '../../shared/tracks';

/** Gera o relevo e o percurso fora da linha principal, para a tela não travar. */
onmessage = (e: MessageEvent<string>) => {
  const t = new Track(getTrackDef(e.data)), own = { ...t } as Record<string, unknown>, move = new Set<ArrayBuffer>();
  for (const v of Object.values(own)) if (ArrayBuffer.isView(v)) move.add(v.buffer as ArrayBuffer);
  (postMessage as (m: unknown, t: Transferable[]) => void)({ id: e.data, own }, [...move]);
};
