import type { Color, PromotionPiece } from '../game/game';
import { el, openDialog } from './dialog';
import { GLYPHS } from './messages';

const OPTIONS: [PromotionPiece, string][] = [
  ['q', 'Dama'],
  ['r', 'Torre'],
  ['b', 'Alfil'],
  ['n', 'Caballo'],
];

/** Pregunta en qué pieza se convierte el peón. Devuelve null si se cancela. */
export function askPromotion(color: Color): Promise<PromotionPiece | null> {
  return openDialog<PromotionPiece>(
    { className: `promotion promotion-${color}`, label: 'Elige la pieza de promoción' },
    (close) =>
      OPTIONS.map(([piece, name]) =>
        el(
          'button',
          { onclick: () => close(piece) },
          el('span', { className: 'glyph' }, GLYPHS[piece]),
          name,
        ),
      ),
  );
}
