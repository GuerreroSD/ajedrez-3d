import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from './themes';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';

/** 1 es el detalle normal; con menos, las curvas usan menos tramos. */
let detail = 1;
const segments = (count: number) => Math.max(4, Math.round(count * detail));

const CORNER = 0.006;

/** Contorno (radio, altura) que se tornea alrededor del eje vertical, de abajo arriba. */
class Profile {
  readonly points: THREE.Vector2[] = [];

  constructor(radius: number, y: number) {
    this.points.push(new THREE.Vector2(0, y), new THREE.Vector2(radius - CORNER, y));
    this.points.push(new THREE.Vector2(radius, y + CORNER));
  }

  private get last(): THREE.Vector2 {
    return this.points[this.points.length - 1];
  }

  /** Tramo recto; los puntos extra junto a los extremos mantienen nítidas las aristas. */
  line(r: number, y: number): this {
    const from = this.last.clone();
    const to = new THREE.Vector2(r, y);
    const length = from.distanceTo(to);
    if (length > CORNER * 3) {
      this.points.push(from.clone().lerp(to, CORNER / length));
      this.points.push(from.clone().lerp(to, 1 - CORNER / length));
    }
    this.points.push(to);
    return this;
  }

  /** Curva cuadrática con punto de control. */
  curve(cr: number, cy: number, r: number, y: number, steps = segments(9)): this {
    const curve = new THREE.QuadraticBezierCurve(
      this.last.clone(),
      new THREE.Vector2(cr, cy),
      new THREE.Vector2(r, y),
    );
    this.points.push(...curve.getPoints(steps).slice(1));
    return this;
  }

  /** Anillo redondeado que sobresale `bulge` y sube `height`. */
  bead(bulge: number, height: number): this {
    const { x, y } = this.last;
    const steps = segments(6);
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * Math.PI;
      this.points.push(
        new THREE.Vector2(x + Math.sin(a) * bulge, y + ((1 - Math.cos(a)) / 2) * height),
      );
    }
    return this;
  }

  /** Esfera (o elipsoide) que termina en el eje. */
  dome(radius: number, height: number, steps = segments(14)): this {
    const start = this.last.clone();
    const a0 = Math.asin(Math.min(1, start.x / radius));
    const half = height / (1 + Math.cos(a0));
    const cy = start.y + half * Math.cos(a0);
    for (let i = 1; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI - a0);
      this.points.push(
        new THREE.Vector2(Math.max(0, Math.sin(a) * radius), cy - Math.cos(a) * half),
      );
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    return new THREE.LatheGeometry(this.points, segments(40));
  }
}

/** Peana común a todas las piezas. */
function pedestal(radius: number): Profile {
  return new Profile(radius, 0)
    .line(radius, 0.05)
    .bead(0.018, 0.07)
    .line(radius * 0.86, 0.135)
    .curve(radius * 0.84, 0.2, radius * 0.66, 0.225)
    .bead(0.02, 0.04);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const indexed = parts.map((part) => (part.index ? part : mergeVertices(part)));
  const merged = mergeGeometries(indexed)!;
  merged.computeBoundingBox();
  return merged;
}

function pawn(): THREE.BufferGeometry {
  return pedestal(0.29)
    .curve(0.1, 0.36, 0.095, 0.56)
    .line(0.165, 0.585)
    .bead(0.015, 0.035)
    .line(0.09, 0.64)
    .dome(0.155, 0.29)
    .build();
}

function rook(): THREE.BufferGeometry {
  const body = pedestal(0.33)
    .curve(0.175, 0.38, 0.17, 0.72)
    .bead(0.02, 0.04)
    .curve(0.19, 0.8, 0.245, 0.82)
    .line(0.245, 0.93)
    .line(0.165, 0.93)
    .line(0.165, 0.88)
    .line(0, 0.88)
    .build();

  const parts = [body];
  const count = 6;
  const sweep = ((Math.PI * 2) / count) * 0.64;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 0.245, a, a + sweep, false);
    shape.absarc(0, 0, 0.165, a + sweep, a, true);
    const merlon = new THREE.ExtrudeGeometry(shape, {
      depth: 0.1,
      bevelEnabled: false,
      curveSegments: 5,
    });
    merlon.rotateX(-Math.PI / 2);
    merlon.translate(0, 0.925, 0);
    parts.push(merlon);
  }
  return merge(parts);
}

function bishop(): THREE.BufferGeometry {
  const headStart = 0.86;
  const head = new Profile(0.1, headStart);
  head.dome(0.165, 0.36, segments(48));
  const mitre = new THREE.LatheGeometry(head.points, segments(72));

  // Corte inclinado de la mitra: se hunden los vértices cercanos a un plano.
  const pos = mitre.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (x < 0) continue;
    const distance = Math.abs((y - 1.02) * 0.75 - (x - 0.06) * 0.66);
    if (distance < 0.02 && y > headStart + 0.1) {
      pos.setX(i, x * 0.72);
      pos.setZ(i, pos.getZ(i) * 0.86);
    }
  }
  mitre.computeVertexNormals();

  const body = pedestal(0.32)
    .curve(0.1, 0.4, 0.095, 0.74)
    .line(0.185, 0.765)
    .bead(0.015, 0.035)
    .line(0.115, 0.815)
    .bead(0.02, 0.05)
    .line(0, 0.866)
    .build();
  const tip = new THREE.SphereGeometry(0.045, 14, 9);
  tip.translate(0, 1.24, 0);
  return merge([body, mitre, tip]);
}

function queen(): THREE.BufferGeometry {
  const body = pedestal(0.35)
    .curve(0.115, 0.45, 0.11, 0.95)
    .line(0.21, 0.98)
    .bead(0.018, 0.04)
    .line(0.13, 1.035)
    .bead(0.02, 0.045)
    .curve(0.14, 1.24, 0.225, 1.34)
    .line(0.185, 1.34)
    .curve(0.15, 1.29, 0.12, 1.31)
    .curve(0.09, 1.42, 0, 1.43)
    .build();
  const parts = [body];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const pearl = new THREE.SphereGeometry(0.042, 10, 7);
    pearl.translate(Math.cos(a) * 0.203, 1.355, Math.sin(a) * 0.203);
    parts.push(pearl);
  }
  const top = new THREE.SphereGeometry(0.06, 16, 11);
  top.translate(0, 1.47, 0);
  parts.push(top);
  return merge(parts);
}

function king(): THREE.BufferGeometry {
  const body = pedestal(0.36)
    .curve(0.125, 0.48, 0.12, 1.03)
    .line(0.22, 1.06)
    .bead(0.018, 0.04)
    .line(0.14, 1.115)
    .bead(0.02, 0.045)
    .curve(0.15, 1.3, 0.215, 1.42)
    .bead(0.012, 0.03)
    .curve(0.16, 1.51, 0.05, 1.53)
    .line(0, 1.53)
    .build();

  // Cruz de brazos ensanchados.
  const cross = new THREE.Shape();
  const [n, w, l] = [0.022, 0.045, 0.095];
  const outline: [number, number][] = [
    [-w, -l], [w, -l], [n, -n], [l, -w], [l, w], [n, n],
    [w, l], [-w, l], [-n, n], [-l, w], [-l, -w], [-n, -n],
  ];
  outline.forEach(([x, y], i) => (i ? cross.lineTo(x, y) : cross.moveTo(x, y)));
  cross.closePath();
  const crossGeometry = new THREE.ExtrudeGeometry(cross, {
    depth: 0.035,
    bevelSize: 0.008,
    bevelThickness: 0.01,
    bevelSegments: 1,
  });
  crossGeometry.translate(0, 1.62, -0.0175);
  return merge([body, crossGeometry]);
}

function knight(): THREE.BufferGeometry {
  const base = pedestal(0.33).line(0.2, 0.275).line(0, 0.275).build();

  // Silueta mirando hacia +x.
  const s = new THREE.Shape();
  s.moveTo(-0.2, 0);
  s.lineTo(0.2, 0);
  s.bezierCurveTo(0.27, 0.14, 0.24, 0.27, 0.13, 0.38); // Pecho
  s.quadraticCurveTo(0.07, 0.45, 0.09, 0.51); // Garganta
  s.quadraticCurveTo(0.17, 0.49, 0.22, 0.45); // Mandíbula
  s.quadraticCurveTo(0.28, 0.4, 0.33, 0.44); // Barbilla
  s.lineTo(0.345, 0.475);
  s.lineTo(0.325, 0.49); // Boca
  s.quadraticCurveTo(0.4, 0.5, 0.375, 0.57); // Hocico
  s.quadraticCurveTo(0.28, 0.67, 0.2, 0.77); // Frente
  s.quadraticCurveTo(0.16, 0.82, 0.11, 0.83);
  s.quadraticCurveTo(0.1, 0.92, 0.05, 0.97); // Oreja
  s.quadraticCurveTo(0.01, 0.91, -0.01, 0.85);
  s.bezierCurveTo(-0.17, 0.8, -0.27, 0.6, -0.26, 0.38); // Crin
  s.bezierCurveTo(-0.26, 0.22, -0.19, 0.14, -0.2, 0);

  const depth = 0.15;
  const head = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelSize: 0.035,
    bevelThickness: 0.06,
    bevelOffset: -0.03,
    bevelSegments: segments(5),
    curveSegments: segments(9),
  });
  head.translate(0, 0, -depth / 2);

  // Más ancho en el cuello y más fino en hocico y orejas. La variación es lineal
  // para que las caras laterales sigan siendo planas y no se arruguen.
  const pos = head.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, pos.getZ(i) * (1.3 - 0.5 * pos.getY(i) - 0.35 * pos.getX(i)));
  }
  head.computeVertexNormals();

  const parts = [base, head];
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.026, 8, 6);
    eye.translate(0.17, 0.68, side * 0.118);
    parts.push(eye);
  }
  for (const part of parts.slice(1)) part.translate(-0.02, 0.27, 0);
  const geometry = merge(parts);
  geometry.rotateY(Math.PI / 2); // Las blancas miran hacia -z.
  return geometry;
}

const BUILDERS: Record<PieceType, () => THREE.BufferGeometry> = {
  p: pawn,
  n: knight,
  b: bishop,
  r: rook,
  q: queen,
  k: king,
};

let geometries = new Map<PieceType, THREE.BufferGeometry>();

function geometryFor(type: PieceType): THREE.BufferGeometry {
  let geometry = geometries.get(type);
  if (!geometry) {
    geometry = BUILDERS[type]();
    geometries.set(type, geometry);
  }
  return geometry;
}

export function createPiece(type: PieceType, color: PieceColor): THREE.Mesh {
  const piece = new THREE.Mesh(geometryFor(type), materials[color]);
  piece.userData.type = type;
  piece.castShadow = true;
  piece.receiveShadow = true;
  if (color === 'b') piece.rotation.y = Math.PI;
  return piece;
}

/** Cambia el detalle de las mallas, también en las piezas que ya están en el tablero. */
export function setPieceDetail(value: number, pieces: THREE.Object3D): void {
  if (value === detail) return;
  detail = value;
  for (const geometry of geometries.values()) geometry.dispose();
  geometries = new Map();
  pieces.traverse((object) => {
    if (object.userData.type) (object as THREE.Mesh).geometry = geometryFor(object.userData.type);
  });
}
