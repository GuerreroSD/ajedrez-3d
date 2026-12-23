import type { TimeControl } from '../game/clock';
import { type Color, Game, type Outcome } from '../game/game';

/** Lo que ambos jugadores deben compartir de la partida en curso. */
export interface State {
  /** Jugadas como e2e4 o e7e8q. */
  moves: string[];
  declared: Outcome | null;
  clock: Record<Color, number> | null;
}

export type Message =
  | { t: 'hello'; token: string; round: number; state: State }
  | { t: 'sync'; round: number; color: Color; time: TimeControl | null; state: State }
  | { t: 'move'; round: number; ply: number; move: string; left: number | null }
  | { t: 'resign' | 'flag' | 'offer' | 'accept' | 'rematch' | 'undo' | 'undo-ok'; round: number; ply: number }
  | { t: 'full' }
  | { t: 'bye' }
  | { t: 'ping' };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < 10_000;
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 86_400_000;
const isColor = (value: unknown): value is Color => value === 'w' || value === 'b';
const isMove = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value);

function isOutcome(value: unknown): value is Outcome {
  return (
    isObject(value) &&
    (value.winner === null || isColor(value.winner)) &&
    ['timeout', 'resign', 'agreement'].includes(value.reason as string)
  );
}

export function isState(value: unknown): value is State {
  if (!isObject(value) || !Array.isArray(value.moves) || value.moves.length > 2000) return false;
  const { clock, declared } = value;
  return (
    value.moves.every(isMove) &&
    (declared === null || isOutcome(declared)) &&
    (clock === null || (isObject(clock) && isTime(clock.w) && isTime(clock.b)))
  );
}

export function isTimeControl(value: unknown): value is TimeControl | null {
  return (
    value === null ||
    (isObject(value) && isCount(value.base) && value.base > 0 && isCount(value.increment))
  );
}

/** Lo que llega de la red no es de fiar: devuelve null si no tiene la forma esperada. */
export function parseMessage(data: unknown): Message | null {
  if (!isObject(data)) return null;
  let valid = false;
  switch (data.t) {
    case 'full':
    case 'bye':
    case 'ping':
      valid = true;
      break;
    case 'hello':
      valid =
        typeof data.token === 'string' &&
        data.token.length <= 64 &&
        isCount(data.round) &&
        isState(data.state);
      break;
    case 'sync':
      valid =
        isCount(data.round) && isColor(data.color) && isTimeControl(data.time) && isState(data.state);
      break;
    case 'move':
      valid =
        isCount(data.round) &&
        isCount(data.ply) &&
        isMove(data.move) &&
        (data.left === null || isTime(data.left));
      break;
    case 'resign':
    case 'flag':
    case 'offer':
    case 'accept':
    case 'rematch':
    case 'undo':
    case 'undo-ok':
      valid = isCount(data.round) && isCount(data.ply);
      break;
  }
  return valid ? (data as Message) : null;
}

/**
 * Al reconectar manda el estado del anfitrión, salvo lo que solo el invitado puede saber:
 * su última jugada, su abandono, su caída de bandera y su reloj, si no llegaron a enviarse.
 */
export function merge(host: State, guest: State, guestColor: Color): State {
  const game = Game.fromMoves(host.moves, host.declared);
  if (!game) return host;
  const result: State = { ...host };
  const isPrefix = host.moves.every((move, i) => guest.moves[i] === move);
  if (!isPrefix || game.outcome) return result;

  if (guest.moves.length === host.moves.length + 1 && game.turn === guestColor) {
    const extended = Game.fromMoves(guest.moves);
    if (extended) result.moves = guest.moves;
  }
  if (result.moves.length !== guest.moves.length) return result;
  if (host.clock && guest.clock) {
    result.clock = { ...host.clock, [guestColor]: guest.clock[guestColor] };
  }
  const end = guest.declared;
  if (end && end.reason !== 'agreement' && end.winner !== guestColor) {
    const final = Game.fromMoves(result.moves)!;
    if (end.reason === 'resign') final.resign(guestColor);
    else final.flag(guestColor);
    result.declared = final.declaredOutcome;
  }
  return result;
}

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Código aleatorio difícil de adivinar y sin caracteres que se confundan. */
export function randomCode(length: number): string {
  return [...crypto.getRandomValues(new Uint8Array(length))]
    .map((byte) => ALPHABET[byte % ALPHABET.length])
    .join('');
}

