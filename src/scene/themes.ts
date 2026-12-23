import * as THREE from 'three';
import { getTexture, type TextureName } from './textures';

interface Finish {
  color: string;
  roughness: number;
  texture?: TextureName;
  clearcoat?: number;
}

type Part = 'lightSquare' | 'darkSquare' | 'frame' | 'w' | 'b' | 'table';

interface Theme {
  name: string;
  background: string;
  label: string;
  finishes: Record<Part, Finish>;
}

export const THEMES = {
  wood: {
    name: 'Madera',
    background: '#1d1b1a',
    label: '#ecd3a4',
    finishes: {
      lightSquare: { color: '#eccf9f', roughness: 0.5, texture: 'wood' },
      darkSquare: { color: '#94572f', roughness: 0.5, texture: 'wood' },
      frame: { color: '#5b321b', roughness: 0.45, texture: 'wood' },
      w: { color: '#f4d29a', roughness: 0.38, texture: 'wood', clearcoat: 0.4 },
      b: { color: '#3d2318', roughness: 0.34, texture: 'wood', clearcoat: 0.5 },
      table: { color: '#33302e', roughness: 0.9 },
    },
  },
  marble: {
    name: 'Mármol',
    background: '#181b1f',
    label: '#e9e4d8',
    finishes: {
      lightSquare: { color: '#e9e5dc', roughness: 0.2, texture: 'marbleLight' },
      darkSquare: { color: '#7f9a8c', roughness: 0.2, texture: 'marbleDark' },
      frame: { color: '#4c5054', roughness: 0.25, texture: 'marbleDark' },
      w: { color: '#fff6e6', roughness: 0.22, texture: 'marbleLight', clearcoat: 0.6 },
      b: { color: '#5a5553', roughness: 0.2, texture: 'marbleDark', clearcoat: 0.7 },
      table: { color: '#2b3036', roughness: 0.85 },
    },
  },
  night: {
    name: 'Noche',
    background: '#10131c',
    label: '#a9bbe6',
    finishes: {
      lightSquare: { color: '#8d9cc4', roughness: 0.55 },
      darkSquare: { color: '#3b4872', roughness: 0.55 },
      frame: { color: '#1d2440', roughness: 0.5 },
      w: { color: '#eef1fa', roughness: 0.4, clearcoat: 0.3 },
      b: { color: '#1a1b26', roughness: 0.32, clearcoat: 0.6 },
      table: { color: '#1b2030', roughness: 0.9 },
    },
  },
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof THEMES;

/** Materiales compartidos por toda la escena; cambiar de tema solo los modifica. */
export const materials = {
  lightSquare: new THREE.MeshPhysicalMaterial(),
  darkSquare: new THREE.MeshPhysicalMaterial(),
  frame: new THREE.MeshPhysicalMaterial(),
  w: new THREE.MeshPhysicalMaterial(),
  b: new THREE.MeshPhysicalMaterial(),
  // Ocupa casi toda la pantalla: conviene el material más barato.
  table: new THREE.MeshLambertMaterial(),
};

export const labelColor = new THREE.Color();

export function applyTheme(name: ThemeName, scene: THREE.Scene, shiny: boolean): void {
  const theme: Theme = THEMES[name];
  for (const [part, finish] of Object.entries(theme.finishes) as [Part, Finish][]) {
    const material = materials[part];
    material.color.set(finish.color);
    if (material instanceof THREE.MeshPhysicalMaterial) {
      material.roughness = finish.roughness;
      // El barniz es una segunda capa de brillo: se omite en calidad baja.
      material.clearcoat = shiny ? (finish.clearcoat ?? 0) : 0;
      material.clearcoatRoughness = 0.25;
    }
    material.map = finish.texture ? getTexture(finish.texture) : null;
    material.needsUpdate = true;
  }
  labelColor.set(theme.label);
  scene.traverse((object) => {
    if (object.userData.label) {
      ((object as THREE.Mesh).material as THREE.MeshStandardMaterial).color.copy(labelColor);
    }
  });
  (scene.background as THREE.Color).set(theme.background);
  scene.fog!.color.set(theme.background);
}
