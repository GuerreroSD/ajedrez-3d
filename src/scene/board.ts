import * as THREE from 'three';
import { BOARD_TOP, FILES, gridToWorld, squareName } from './coords';
import { materials } from './themes';

const SQUARE_HEIGHT = 0.1;
const FRAME_WIDTH = 0.6;
const FRAME_HEIGHT = 0.35;

function createLabel(text: string): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.font = '600 88px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.42),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.7 }),
  );
  label.rotation.x = -Math.PI / 2;
  label.receiveShadow = true;
  label.userData.label = true; // El tema le da color.
  return label;
}

export function createBoard(): THREE.Group {
  const board = new THREE.Group();
  board.name = 'board';

  // Casillas: cada una guarda su nombre para poder seleccionarla en la fase 3.
  // Varios recortes de la textura evitan que todas parezcan iguales.
  const geometries = Array.from({ length: 11 }, (_, i) => {
    const geometry = new THREE.BoxGeometry(1, SQUARE_HEIGHT, 1);
    const uv = geometry.attributes.uv;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, uv.getX(k) * 0.4 + i * 0.37, uv.getY(k) * 0.4 + i * 0.61);
    }
    return geometry;
  });
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const square = new THREE.Mesh(
        geometries[(file * 3 + rank * 5) % geometries.length],
        (file + rank) % 2 === 0 ? materials.darkSquare : materials.lightSquare,
      );
      const { x, z } = gridToWorld(file, rank);
      square.position.set(x, BOARD_TOP - SQUARE_HEIGHT / 2, z);
      square.receiveShadow = true;
      square.name = squareName(file, rank);
      square.userData.square = square.name;
      board.add(square);
    }
  }

  // Marco macizo: queda bajo las casillas y sobresale por los lados.
  const outer = 8 + FRAME_WIDTH * 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(outer, FRAME_HEIGHT, outer), materials.frame);
  base.position.y = BOARD_TOP - 0.03 - FRAME_HEIGHT / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  board.add(base);

  // Coordenadas en los cuatro lados, legibles desde cada bando.
  const labelY = BOARD_TOP - 0.025;
  const edge = 4 + FRAME_WIDTH / 2;
  const addLabel = (text: string, x: number, z: number, flipped: boolean) => {
    const label = createLabel(text);
    label.position.set(x, labelY, z);
    if (flipped) label.rotation.z = Math.PI;
    board.add(label);
  };
  for (let i = 0; i < 8; i++) {
    const { x, z } = gridToWorld(i, i);
    addLabel(FILES[i], x, edge, false);
    addLabel(FILES[i], x, -edge, true);
    addLabel(String(i + 1), -edge, z, false);
    addLabel(String(i + 1), edge, z, true);
  }

  return board;
}
