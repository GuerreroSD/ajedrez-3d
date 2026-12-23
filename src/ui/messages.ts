import type { Color, EndReason, Game, PieceSymbol } from '../game/game';

export const COLOR_NAME: Record<Color, string> = { w: 'blancas', b: 'negras' };

const REASONS: Record<EndReason, string> = {
  checkmate: 'por jaque mate',
  resign: 'por abandono',
  agreement: 'de mutuo acuerdo',
  timeout: 'por tiempo',
  stalemate: 'por rey ahogado',
  repetition: 'por triple repetición',
  material: 'por material insuficiente',
  fifty: 'por la regla de los 50 movimientos',
};

export function statusText(game: Game): string {
  const outcome = game.outcome;
  if (outcome) {
    const result = outcome.winner ? `Ganan las ${COLOR_NAME[outcome.winner]}` : 'Tablas';
    return `${result} ${REASONS[outcome.reason]}`;
  }
  return `Juegan las ${COLOR_NAME[game.turn]}${game.inCheck ? ' · ¡Jaque!' : ''}`;
}

/** U+FE0E evita que el sistema dibuje los símbolos como emoji. */
export const GLYPHS: Record<PieceSymbol, string> = {
  k: '♚\uFE0E',
  q: '♛\uFE0E',
  r: '♜\uFE0E',
  b: '♝\uFE0E',
  n: '♞\uFE0E',
  p: '♟\uFE0E',
};

const SPANISH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };

/** Notación española: Nf3 → Cf3. */
export function spanishSan(san: string): string {
  return san.replace(/[KQRBN]/g, (letter) => SPANISH[letter]);
}
