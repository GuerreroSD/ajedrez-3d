import './style.css';
import { Game, type Square } from './game/game';
import { createBoard } from './scene/board';
import { Highlights } from './scene/highlights';
import { createPicker } from './scene/picker';
import { PieceSet } from './scene/pieceSet';
import { createStage } from './scene/stage';
import { statusText } from './ui/messages';
import { askPromotion } from './ui/promotion';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const statusLabel = document.querySelector<HTMLElement>('#status')!;

const stage = createStage(canvas);
const board = createBoard();
const pieces = new PieceSet();
const highlights = new Highlights();
stage.scene.add(board, pieces.group, highlights.group);

const game = new Game();
let selected: Square | null = null;

function refresh(): void {
  const moves = selected ? game.movesFrom(selected) : [];
  const last = game.history.at(-1);
  highlights.set({
    selected,
    quiet: moves.filter((m) => !m.captured).map((m) => m.to),
    captures: moves.filter((m) => m.captured).map((m) => m.to),
    lastMove: last ? [last.from, last.to] : [],
    check: game.inCheck ? game.kingSquare(game.turn) : null,
  });
  statusLabel.textContent = statusText(game);
  stage.invalidate();
}

async function tryMove(from: Square, to: Square): Promise<void> {
  const promotion = game.needsPromotion(from, to) ? await askPromotion(game.turn) : undefined;
  selected = null;
  if (promotion !== null && game.play({ from, to, promotion })) {
    pieces.apply(game.position(), { from, to });
  }
  refresh();
}

const isOwn = (square: Square) => !game.outcome && game.pieceAt(square)?.color === game.turn;
const canMove = (square: Square) => isOwn(square) && game.movesFrom(square).length > 0;
const isTarget = (square: Square) =>
  selected !== null && game.movesFrom(selected).some((move) => move.to === square);

createPicker(
  canvas,
  stage.camera,
  { pieces: pieces.group, board },
  {
    click(squares) {
      const target = squares.find(isTarget);
      if (selected && target) {
        void tryMove(selected, target);
        return;
      }
      // Una pieza alta sin jugadas no debe tapar a la que sí puede moverse.
      const own = squares.find(canMove) ?? squares.find(isOwn) ?? null;
      selected = own === selected ? null : own;
      refresh();
    },
    hover(squares) {
      canvas.style.cursor = squares.some((s) => isOwn(s) || isTarget(s)) ? 'pointer' : 'grab';
    },
  },
);

pieces.apply(game.position(), undefined, false);
refresh();
stage.start((dt) => pieces.tick(dt));

if (import.meta.env.DEV) {
  void import('./dev').then(({ installDevTools }) => installDevTools(canvas, stage.camera));
}
