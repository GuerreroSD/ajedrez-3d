import type { Color, EndReason, Game } from '../game/game';

export const COLOR_NAME: Record<Color, string> = { w: 'blancas', b: 'negras' };

const REASONS: Record<EndReason, string> = {
  checkmate: 'por jaque mate',
  resign: 'por abandono',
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
