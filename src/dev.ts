import type { Camera } from 'three';
import type { Square } from './game/game';
import { squareToWorld } from './scene/coords';

/** Ayuda para probar en el navegador (solo en desarrollo): `await jugar('e2e4 e7e5')`. */
export function installDevTools(canvas: HTMLCanvasElement, camera: Camera): void {
  const click = (square: string, height = 0) => {
    const point = squareToWorld(square as Square).setY(height).project(camera);
    const rect = canvas.getBoundingClientRect();
    const init: PointerEventInit = {
      clientX: rect.left + ((point.x + 1) / 2) * rect.width,
      clientY: rect.top + ((1 - point.y) / 2) * rect.height,
      isPrimary: true,
      pointerId: 1,
      bubbles: true,
    };
    // OrbitControls captura el puntero, y con eventos simulados eso falla.
    canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
    canvas.dispatchEvent(new PointerEvent('pointerdown', init));
    canvas.dispatchEvent(new PointerEvent('pointerup', init));
    Reflect.deleteProperty(canvas, 'setPointerCapture');
    Reflect.deleteProperty(canvas, 'releasePointerCapture');
  };
  const jugar = async (moves: string, pause = 500) => {
    for (const move of moves.split(' ')) {
      click(move.slice(0, 2), 0.6);
      click(move.slice(2, 4));
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  };
  Object.assign(window, { jugar, clicCasilla: click });
}
