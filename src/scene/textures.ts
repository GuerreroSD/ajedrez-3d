import * as THREE from 'three';

const SIZE = 512;

/** Ruido suave que se repite sin costuras cada (px, py) celdas. */
function createNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (u: number, v: number, px: number, py: number) => {
    const x = u * px;
    const y = v * py;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = (x - x0) ** 2 * (3 - 2 * (x - x0));
    const fy = (y - y0) ** 2 * (3 - 2 * (y - y0));
    const at = (i: number, j: number) => hash((x0 + i) % px, (y0 + j) % py);
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
    const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
    return top + (bottom - top) * fy;
  };
  return (u: number, v: number, px: number, py: number, octaves: number) => {
    let sum = 0;
    let total = 0;
    for (let o = 0, amplitude = 1; o < octaves; o++, amplitude /= 2) {
      sum += amplitude * noise(u, v, px << o, py << o);
      total += amplitude;
    }
    return sum / total;
  };
}

/** Textura en grises: el color lo pone el material. */
function createTexture(brightness: (u: number, v: number) => number): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const value = brightness((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE) * 255;
    image.data.set([value, value, value, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const wrap = (n: number) => n - Math.floor(n);

const GENERATORS = {
  /** Vetas a lo largo de v. */
  wood() {
    const noise = createNoise(7);
    return createTexture((u, v) => {
      const bend = (noise(u, v, 3, 2, 3) - 0.5) * 0.09;
      const x = wrap(u + bend);
      const bands = noise(x, v, 14, 1, 3);
      const fibres = noise(x, v, 90, 3, 2);
      return 0.68 + 0.24 * bands + 0.12 * fibres;
    });
  },
  marbleLight() {
    const noise = createNoise(21);
    return createTexture((u, v) => {
      const vein = 1 - Math.abs(2 * noise(u, v, 3, 3, 6) - 1);
      const cloud = noise(u, v, 4, 4, 4);
      return 0.99 - 0.36 * vein ** 14 - 0.12 * cloud;
    });
  },
  marbleDark() {
    const noise = createNoise(43);
    return createTexture((u, v) => {
      const vein = 1 - Math.abs(2 * noise(u, v, 3, 3, 6) - 1);
      const cloud = noise(u, v, 4, 4, 4);
      return Math.min(1, 0.34 + 0.16 * cloud + 0.6 * vein ** 26);
    });
  },
};

export type TextureName = keyof typeof GENERATORS;

const cache = new Map<TextureName, THREE.Texture>();

export function getTexture(name: TextureName): THREE.Texture {
  let texture = cache.get(name);
  if (!texture) {
    texture = GENERATORS[name]();
    cache.set(name, texture);
  }
  return texture;
}
