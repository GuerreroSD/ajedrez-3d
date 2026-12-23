import type { TimeControl } from './clock';
import { type Color, Game, type Outcome } from './game';

export interface MatchConfig {
  mode: 'human' | 'ai' | 'online';
  /** Color de la persona cuando juega contra la IA o por internet. */
  humanColor: Color;
  /** Índice dentro de LEVELS. */
  level: number;
  time: TimeControl | null;
  /** Con dos jugadores, girar el tablero hacia quien mueve. */
  autoRotate: boolean;
}

export interface SavedMatch {
  version: 1;
  config: MatchConfig;
  pgn: string;
  declared: Outcome | null;
  clock: Record<Color, number> | null;
}

export const DEFAULT_CONFIG: MatchConfig = { mode: 'ai', humanColor: 'w', level: 1, time: null, autoRotate: false };

const KEY = 'ajedrez3d.partida';

export function saveMatch(match: SavedMatch): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(match));
  } catch {
    // Sin almacenamiento (modo privado o lleno) se puede jugar igual, pero no continuar.
  }
}

/** Interpreta una partida guardada; devuelve null si falta algo o está dañada. */
export function parseMatch(text: string | null): (SavedMatch & { game: Game }) | null {
  if (!text) return null;
  try {
    const saved = JSON.parse(text) as SavedMatch;
    if (saved.version !== 1 || !saved.config) return null;
    return { ...saved, game: Game.fromPgn(saved.pgn, saved.declared) };
  } catch {
    return null;
  }
}

export function loadMatch(): ReturnType<typeof parseMatch> {
  try {
    return parseMatch(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}
