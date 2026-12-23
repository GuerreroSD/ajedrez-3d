import type { Square } from './game/game';
import { squareToWorld } from './scene/coords';
import type { Stage } from './scene/stage';

/** Ayuda para probar en el navegador (solo en desarrollo): `await jugar('e2e4 e7e5')`. */
export function installDevTools(canvas: HTMLCanvasElement, stage: Stage): void {
  const { camera, renderer, scene } = stage;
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
  /** Milisegundos (mediana) que cuesta dibujar un fotograma a la escala dada. */
  const medir = (scale = 1, shadows = false, frames = 12) => {
    const ratio = renderer.getPixelRatio();
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const times: number[] = [];
    renderer.setPixelRatio(ratio * scale);
    for (let i = 0; i < frames + 2; i++) {
      const start = performance.now();
      renderer.shadowMap.needsUpdate = shadows;
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // Espera a que termine.
      if (i >= 2) times.push(performance.now() - start);
    }
    renderer.setPixelRatio(ratio);
    stage.invalidate();
    return Math.round(times.sort((a, b) => a - b)[frames >> 1] * 10) / 10;
  };
  Object.assign(window, { medir, jugar, clicCasilla: click });
}
