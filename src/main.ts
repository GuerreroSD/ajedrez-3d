import './style.css';
import { createBoard } from './scene/board';
import { gridToWorld } from './scene/coords';
import { createPiece, type PieceType } from './scene/pieces';
import { createStage } from './scene/stage';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const stage = createStage(canvas);
stage.scene.add(createBoard());

const BACK_RANK: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
for (let file = 0; file < 8; file++) {
  for (const [type, color, rank] of [
    [BACK_RANK[file], 'w', 0],
    ['p', 'w', 1],
    ['p', 'b', 6],
    [BACK_RANK[file], 'b', 7],
  ] as const) {
    const piece = createPiece(type, color);
    const { x, z } = gridToWorld(file, rank);
    piece.position.set(x, 0, z);
    stage.scene.add(piece);
  }
}

stage.start();
