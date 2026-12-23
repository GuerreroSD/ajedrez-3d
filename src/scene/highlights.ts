import * as THREE from 'three';
import type { Square } from '../game/game';
import { squareToWorld } from './coords';

export interface HighlightState {
  selected?: Square | null;
  quiet?: Square[];
  captures?: Square[];
  lastMove?: Square[];
  check?: Square | null;
  hint?: Square[];
}

const flat = (geometry: THREE.BufferGeometry) => geometry.rotateX(-Math.PI / 2);
const SQUARE = flat(new THREE.PlaneGeometry(1, 1));
const DOT = flat(new THREE.CircleGeometry(0.16, 32));
const RING = flat(new THREE.RingGeometry(0.4, 0.48, 48));

function material(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

const MATERIALS = {
  last: material('#e8c33a', 0.36),
  selected: material('#5ac46a', 0.6),
  move: material('#2f9e4f', 0.8),
  /** Deja ver la marca a través de una pieza que la tape. */
  ghost: material('#2f9e4f', 0.4),
  capture: material('#e0452f', 0.9),
  check: material('#ff2d1a', 0.6),
  hint: material('#3f9cff', 0.6),
};

MATERIALS.ghost.depthTest = false;

/** Marcas sobre las casillas: selección, jugadas legales, última jugada, jaque y pista. */
export class Highlights {
  readonly group = new THREE.Group();

  set(state: HighlightState): void {
    this.group.clear();
    let layer = 1;
    const add = (
      squares: (Square | null | undefined)[],
      geometry: THREE.BufferGeometry,
      mat: THREE.Material,
    ) => {
      for (const square of squares) {
        if (!square) continue;
        const mark = new THREE.Mesh(geometry, mat);
        mark.position.copy(squareToWorld(square));
        mark.position.y += 0.002 * layer;
        mark.renderOrder = layer;
        this.group.add(mark);
      }
      layer++;
    };
    add(state.lastMove ?? [], SQUARE, MATERIALS.last);
    add([state.check], SQUARE, MATERIALS.check);
    add(state.hint ?? [], SQUARE, MATERIALS.hint);
    add([state.selected], SQUARE, MATERIALS.selected);
    add(state.quiet ?? [], DOT, MATERIALS.move);
    add(state.quiet ?? [], DOT, MATERIALS.ghost);
    add(state.captures ?? [], RING, MATERIALS.capture);
  }
}
