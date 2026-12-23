import * as THREE from 'three';
import type { PieceInfo, Position, Square } from '../game/game';
import { squareToWorld } from './coords';
import { createPiece } from './pieces';

const MOVE_SECONDS = 0.38;
const FADE_SECONDS = 0.28;

interface Tween {
  elapsed: number;
  duration: number;
  delay: number;
  update(t: number): void;
  finish(): void;
}

interface Entry {
  mesh: THREE.Mesh;
  info: PieceInfo;
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Mantiene las piezas 3D iguales a la posición de la partida y anima los cambios. */
export class PieceSet {
  readonly group = new THREE.Group();
  private entries = new Map<Square, Entry>();
  private tweens: Tween[] = [];
  private toppled: { mesh: THREE.Mesh; square: Square } | null = null;

  /**
   * Lleva las piezas a `target`. `hint` indica la jugada (o su inversa al deshacer)
   * para que la pieza movida sea la correcta, incluso si cambia al promocionar.
   */
  apply(target: Position, hint?: { from: Square; to: Square }, animate = true): void {
    this.finishAll();
    this.standUp();
    const old = this.entries;
    const next = new Map<Square, Entry>();
    const missing = new Map(target);

    if (hint) {
      const mover = old.get(hint.from);
      const info = target.get(hint.to);
      if (mover && info && mover.info.color === info.color) {
        old.delete(hint.from);
        missing.delete(hint.to);
        const promoted = mover.info.type !== info.type;
        const entry = promoted ? this.create(info, hint.to) : { mesh: mover.mesh, info };
        if (promoted) {
          entry.mesh.visible = false;
          this.slide(mover.mesh, hint.to, mover.info.type === 'n', () => {
            this.group.remove(mover.mesh);
            entry.mesh.visible = true;
          });
        } else {
          this.slide(entry.mesh, hint.to, info.type === 'n');
        }
        next.set(hint.to, entry);
      }
    }

    // Piezas que no se han movido.
    for (const [square, info] of [...missing]) {
      const entry = old.get(square);
      if (entry && same(entry.info, info)) {
        old.delete(square);
        missing.delete(square);
        next.set(square, entry);
      }
    }
    // Piezas iguales en otra casilla: la torre del enroque o varias jugadas a la vez.
    for (const [square, info] of missing) {
      const match = [...old].find(([, entry]) => same(entry.info, info));
      if (match) {
        old.delete(match[0]);
        this.slide(match[1].mesh, square, info.type === 'n');
        next.set(square, match[1]);
      } else {
        const entry = this.create(info, square);
        this.scale(entry.mesh, 0.001, 1, 0);
        next.set(square, entry);
      }
    }
    // Las sobrantes han sido capturadas.
    for (const { mesh } of old.values()) {
      this.scale(mesh, 1, 0.001, MOVE_SECONDS * 0.55, () => this.group.remove(mesh));
    }

    for (const [square, entry] of next) entry.mesh.userData.square = square;
    this.entries = next;
    if (!animate) this.finishAll();
  }

  /** Tumba el rey vencido; la siguiente posición lo vuelve a levantar. */
  topple(square: Square): void {
    const mesh = this.entries.get(square)?.mesh;
    if (!mesh) return;
    this.toppled = { mesh, square };
    this.tweens.push({
      elapsed: 0,
      delay: 0.5,
      duration: 0.7,
      update: (t) => tilt(mesh, t * t),
      finish: () => tilt(mesh, 1),
    });
  }

  private standUp(): void {
    if (!this.toppled) return;
    const { mesh, square } = this.toppled;
    mesh.rotation.z = 0;
    mesh.position.copy(squareToWorld(square));
    this.toppled = null;
  }

  /** Avanza las animaciones; devuelve true si algo sigue moviéndose. */
  tick(dt: number): boolean {
    if (this.tweens.length === 0) return false;
    this.tweens = this.tweens.filter((tween) => {
      tween.elapsed += dt;
      const t = (tween.elapsed - tween.delay) / tween.duration;
      if (t >= 1) {
        tween.finish();
        return false;
      }
      if (t > 0) tween.update(t);
      return true;
    });
    return true;
  }

  private finishAll(): void {
    const pending = this.tweens;
    this.tweens = [];
    for (const tween of pending) tween.finish();
  }

  private create(info: PieceInfo, square: Square): Entry {
    const mesh = createPiece(info.type, info.color);
    mesh.position.copy(squareToWorld(square));
    this.group.add(mesh);
    return { mesh, info };
  }

  private slide(mesh: THREE.Mesh, to: Square, jump: boolean, done?: () => void): void {
    const start = mesh.position.clone();
    const end = squareToWorld(to);
    const lift = jump ? 1.1 : 0.16;
    this.tweens.push({
      elapsed: 0,
      delay: 0,
      duration: MOVE_SECONDS,
      update(t) {
        mesh.position.lerpVectors(start, end, ease(t));
        mesh.position.y = Math.sin(Math.PI * t) * lift;
      },
      finish() {
        mesh.position.copy(end);
        done?.();
      },
    });
  }

  private scale(
    mesh: THREE.Mesh,
    from: number,
    to: number,
    delay: number,
    done?: () => void,
  ): void {
    mesh.scale.setScalar(from);
    this.tweens.push({
      elapsed: 0,
      delay,
      duration: FADE_SECONDS,
      update: (t) => mesh.scale.setScalar(from + (to - from) * ease(t)),
      finish() {
        mesh.scale.setScalar(to);
        done?.();
      },
    });
  }
}

function same(a: PieceInfo, b: PieceInfo): boolean {
  return a.type === b.type && a.color === b.color;
}

/** Inclina la pieza hasta apoyarla de lado: `t` va de 0 a 1. */
function tilt(mesh: THREE.Mesh, t: number): void {
  const angle = t * Math.PI * 0.46;
  mesh.rotation.z = angle;
  mesh.position.y = Math.sin(angle) * 0.36; // Radio de la base del rey.
}
