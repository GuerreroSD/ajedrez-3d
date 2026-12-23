import { Game } from '../game/game';
import type { Role } from './link';
import { isState, isTimeControl } from './protocol';
import type { OnlineRecord } from './session';

const DAY = 86_400_000;
// Una clave por papel: permite probar con dos pestañas del mismo navegador.
const key = (role: Role) => `ajedrez3d.online.${role}`;

export function saveRecord(record: OnlineRecord): void {
  try {
    localStorage.setItem(key(record.role), JSON.stringify(record));
  } catch {
    // Sin almacenamiento se puede jugar igual, pero no continuar tras recargar.
  }
}

export function loadRecord(role: Role, room?: string): OnlineRecord | null {
  try {
    const record = JSON.parse(localStorage.getItem(key(role)) ?? 'null') as OnlineRecord | null;
    const valid =
      record?.version === 1 &&
      record.role === role &&
      (record.color === 'w' || record.color === 'b') &&
      isState(record.state) &&
      isTimeControl(record.time) &&
      (room === undefined || record.room === room) &&
      Game.fromMoves(record.state.moves) !== null;
    return valid ? record : null;
  } catch {
    return null;
  }
}

export function forgetRecord(record: OnlineRecord): void {
  try {
    if (loadRecord(record.role, record.room)) localStorage.removeItem(key(record.role));
  } catch {
    // Nada que olvidar.
  }
}

/** Partida online reciente que se quedó a medias. */
export function unfinishedRecord(): OnlineRecord | null {
  for (const role of ['host', 'guest'] as const) {
    const record = loadRecord(role);
    if (!record || record.state.moves.length === 0 || Date.now() - record.updated > DAY) continue;
    if (!Game.fromMoves(record.state.moves, record.state.declared)!.outcome) return record;
  }
  return null;
}

/** Enlace para el rival. El del anfitrión lleva una marca para que pueda recargar. */
export function roomHash(room: string, role: Role): string {
  return `#sala=${room}${role === 'host' ? '&anfitrion' : ''}`;
}

export function parseHash(hash: string): { room: string; host: boolean } | null {
  const match = /^#sala=([a-z2-9]{12})(&anfitrion)?$/.exec(hash);
  return match && { room: match[1], host: match[2] !== undefined };
}
