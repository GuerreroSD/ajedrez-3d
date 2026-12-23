import * as THREE from 'three';
import type { Square } from '../game/game';
import { squareToWorld } from './coords';

const CLICK_TOLERANCE = 8;
const CENTER_RADIUS = 0.24;

export interface Picked {
  piece: Square | null;
  board: Square | null;
  /** El clic cae sobre la marca del centro de la casilla, aunque la tape una pieza. */
  centered: boolean;
}

/**
 * Traduce clics a casillas: la de la pieza tocada, si la hay, y la del tablero que hay detrás,
 * porque una pieza alta puede tapar otra casilla.
 */
export function createPicker(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  targets: { pieces: THREE.Object3D; board: THREE.Object3D },
  handlers: { click(picked: Picked): void; hover(picked: Picked): void },
): void {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pick(event: PointerEvent): Picked {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const find = (target: THREE.Object3D) =>
      raycaster.intersectObject(target).find((h) => h.object.userData.square);
    const ground = find(targets.board);
    const board: Square | null = ground?.object.userData.square ?? null;
    const offset = board ? squareToWorld(board).sub(ground!.point).setY(0).length() : Infinity;
    return {
      piece: find(targets.pieces)?.object.userData.square ?? null,
      board,
      centered: offset < CENTER_RADIUS,
    };
  }

  let down: { id: number; x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (event) => {
    // Un segundo dedo es un gesto de cámara, no un clic.
    down =
      event.isPrimary && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
  });
  canvas.addEventListener('pointercancel', () => (down = null));
  canvas.addEventListener('pointerup', (event) => {
    if (!down || down.id !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (distance <= CLICK_TOLERANCE) handlers.click(pick(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && event.buttons === 0) handlers.hover(pick(event));
  });
}
