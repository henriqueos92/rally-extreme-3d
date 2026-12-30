import { mkdirSync, writeFileSync } from 'node:fs';
import { Track } from '../../shared/track';
import { TRACKS } from '../../shared/tracks';
import { pack } from './trackStore';

// Roda no build: grava as pistas prontas para o servidor subir rápido e trocar de pista sem travar as salas.
const dir = new URL('./tracks/', import.meta.url); mkdirSync(dir, { recursive: true });
for (const d of TRACKS) { const b = pack(new Track(d)); writeFileSync(new URL(`${d.id}.bin`, dir), b); console.log(`${d.id}: ${(b.length / 1048576).toFixed(1)} MB`); }
