import * as THREE from 'three';
import type { Color, Square } from '../game/game';
import { squareToWorld } from './coords';
import { materials } from './themes';

interface Effect {
  age: number;
  delay: number;
  life: number;
  object: THREE.Object3D;
  update(t: number, dt: number): void;
}

const CHIP = new THREE.TetrahedronGeometry(0.055);
const RING = new THREE.RingGeometry(0.42, 0.52, 64).rotateX(-Math.PI / 2);

/** Efectos breves: astillas al capturar y onda roja en el jaque. */
export class Effects {
  readonly group = new THREE.Group();
  private effects: Effect[] = [];
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  capture(square: Square, color: Color): void {
    if (this.reduced.matches) return;
    const count = 22;
    const chips = new THREE.InstancedMesh(CHIP, materials[color], count);
    chips.frustumCulled = false;
    chips.castShadow = true;
    const origin = squareToWorld(square);
    const parts = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.6 + Math.random() * 1.5;
      const position = origin.clone().setY(0.15 + Math.random() * 0.5);
      return {
        position,
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          1.2 + Math.random() * 1.8,
          Math.sin(angle) * speed,
        ),
        spin: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      };
    });
    const dummy = new THREE.Object3D();
    this.add(chips, 0.8, 0.22, (t, dt) => {
      parts.forEach((part, i) => {
        part.velocity.y -= 9 * dt;
        part.position.addScaledVector(part.velocity, dt);
        if (part.position.y < 0.03) {
          part.position.y = 0.03;
          part.velocity.set(part.velocity.x * 0.5, -part.velocity.y * 0.3, part.velocity.z * 0.5);
        }
        dummy.position.copy(part.position);
        dummy.rotation.set(part.spin.x + t * 9, part.spin.y + t * 7, 0);
        dummy.scale.setScalar(1 - t ** 3);
        dummy.updateMatrix();
        chips.setMatrixAt(i, dummy.matrix);
      });
      chips.instanceMatrix.needsUpdate = true;
    });
  }

  check(square: Square): void {
    if (this.reduced.matches) return;
    const material = new THREE.MeshBasicMaterial({
      color: '#ff3b25',
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(RING, material);
    ring.position.copy(squareToWorld(square)).setY(0.03);
    ring.renderOrder = 10;
    this.add(ring, 0.9, 0.25, (t) => {
      ring.scale.setScalar(1 + t * 1.6);
      material.opacity = 1 - t;
    });
  }

  tick(dt: number): boolean {
    if (this.effects.length === 0) return false;
    this.effects = this.effects.filter((effect) => {
      effect.age += dt;
      const t = (effect.age - effect.delay) / effect.life;
      if (t >= 1) {
        this.remove(effect.object);
        return false;
      }
      effect.object.visible = t > 0;
      if (t > 0) effect.update(t, Math.min(dt, 0.05));
      return true;
    });
    return true;
  }

  clear(): void {
    for (const { object } of this.effects) this.remove(object);
    this.effects = [];
  }

  private add(
    object: THREE.Object3D,
    life: number,
    delay: number,
    update: Effect['update'],
  ): void {
    object.visible = false;
    this.group.add(object);
    this.effects.push({ age: 0, delay, life, object, update });
  }

  private remove(object: THREE.Object3D): void {
    this.group.remove(object);
    if (object instanceof THREE.InstancedMesh) object.dispose();
    else if (object instanceof THREE.Mesh) (object.material as THREE.Material).dispose();
  }
}
