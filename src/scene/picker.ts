import * as THREE from 'three';
import type { Square } from '../game/game';

const CLICK_TOLERANCE = 8;

/**
 * Traduce clics a casillas. Entrega primero la casilla de la pieza tocada y después
 * la del tablero que hay detrás, porque una pieza alta puede tapar otra casilla.
 */
export function createPicker(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  targets: { pieces: THREE.Object3D; board: THREE.Object3D },
  handlers: { click(squares: Square[]): void; hover(squares: Square[]): void },
): void {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pick(event: PointerEvent): Square[] {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    const found: Square[] = [];
    for (const target of [targets.pieces, targets.board]) {
      const hit = raycaster.intersectObject(target).find((h) => h.object.userData.square);
      if (hit) found.push(hit.object.userData.square);
    }
    return found;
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
