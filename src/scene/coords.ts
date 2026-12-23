import { Vector3 } from 'three';
import type { Square } from '../game/game';

/** Conversión entre casillas ("e4") y posiciones 3D. Cada casilla mide 1 unidad. */
export const FILES = 'abcdefgh';

/** Altura de la superficie de las casillas: las piezas se apoyan en y = 0. */
export const BOARD_TOP = 0;

/** Columna y fila de 0 a 7. Las blancas quedan en +z, con la columna a en -x. */
export function gridToWorld(file: number, rank: number): { x: number; z: number } {
  return { x: file - 3.5, z: 3.5 - rank };
}

export function squareName(file: number, rank: number): Square {
  return `${FILES[file]}${rank + 1}` as Square;
}

export function squareToWorld(square: Square): Vector3 {
  const { x, z } = gridToWorld(FILES.indexOf(square[0]), Number(square[1]) - 1);
  return new Vector3(x, BOARD_TOP, z);
}
