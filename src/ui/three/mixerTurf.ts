import * as THREE from 'three';
import { PLINTH_WIDTH } from './tombstoneGeometry.js';

function seededRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

/** Fine turf seen between the plinths and under the camera controls. */
export function createMixerTurfMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const size = 256;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5f6353';
    ctx.fillRect(0, 0, size, size);
    const random = seededRandom(3711);
    const colors = ['#464e41', '#555b4d', '#6c715e', '#848776'];
    for (const color of colors) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 900; i++) {
        const x = random() * size;
        const y = random() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (random() - 0.5) * 4, y + 1 + random() * 4);
      }
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Draw the sparse grass at one plinth in a single mesh. The roots cross the soil line. */
export function createPlinthGrass(seed: number): THREE.BufferGeometry {
  const random = seededRandom(seed);
  const positions: number[] = [];
  const colors: number[] = [];
  const tips = [0x657150, 0x7e7956, 0x48583c].map((hex) => new THREE.Color(hex));
  const soil = new THREE.Color(0x292c20);
  const half = PLINTH_WIDTH / 2;
  for (let tuft = 0; tuft < 23; tuft++) {
    const side = tuft % 2 === 0 ? -1 : 1;
    const rootX = side * (half + 0.14 - 0.91 * random() ** 3);
    const rootY = random() * 0.055 - 0.055;
    const z = 0.024 + random() * 0.024;
    for (const tip of tips) {
      const x = rootX + 0.08 * (random() - 0.5);
      const width = 0.008 + random() * 0.008;
      const height = 0.03 + random() * 0.09;
      const lean = (random() - 0.5) * height;
      positions.push(x - width, rootY, z, x + width, rootY, z, x + lean, rootY + height, z - 0.02);
      colors.push(soil.r, soil.g, soil.b, soil.r, soil.g, soil.b, tip.r, tip.g, tip.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
