import type { Color, PromotionPiece } from '../game/game';

const OPTIONS: [PromotionPiece, string, string][] = [
  ['q', '♛', 'Dama'],
  ['r', '♜', 'Torre'],
  ['b', '♝', 'Alfil'],
  ['n', '♞', 'Caballo'],
];

/** Pregunta en qué pieza se convierte el peón. Devuelve null si se cancela. */
export function askPromotion(color: Color): Promise<PromotionPiece | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = `promotion promotion-${color}`;
    dialog.setAttribute('aria-label', 'Elige la pieza de promoción');
    let choice: PromotionPiece | null = null;
    for (const [piece, icon, name] of OPTIONS) {
      const button = document.createElement('button');
      const glyph = document.createElement('span');
      glyph.className = 'glyph';
      glyph.textContent = `${icon}\uFE0E`;
      button.append(glyph, name);
      button.addEventListener('click', () => {
        choice = piece;
        dialog.close();
      });
      dialog.append(button);
    }
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(choice);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
