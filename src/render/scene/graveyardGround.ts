import * as THREE from 'three';

function seededRandom(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function makeTurfTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const size = 256;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const random = seededRandom(3711);
    ctx.fillStyle = '#b7b7b7';
    ctx.fillRect(0, 0, size, size);
    ctx.lineWidth = 1;
    const flecks = ['#7e7e7e', '#929292', '#adadad', '#c6c6c6', '#dddddd', '#f0f0f0'];
    for (const shade of flecks) {
      ctx.strokeStyle = shade;
      ctx.beginPath();
      for (let i = 0; i < 830; i += 1) {
        const x = random() * size;
        const y = random() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (random() - 0.5) * 4, y - 1 - random() * 4);
      }
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(22);
  return texture;
}

function makeTurfGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(176, 176, 64, 64);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const deepGreen = new THREE.Color(0x303e32);
  const moss = new THREE.Color(0x657150);
  const shadow = new THREE.Color(0x252e28);
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const patches =
      0.5 + 0.24 * Math.sin(x * 0.44 + Math.cos(z * 0.53)) + 0.2 * Math.sin(z * 0.71 - x * 0.81);
    const distance = THREE.MathUtils.smoothstep(Math.hypot(x, z), 12, 39);
    color
      .copy(deepGreen)
      .lerp(moss, patches)
      .lerp(shadow, distance * 0.83);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function makeTuftGeometry(): THREE.BufferGeometry {
  const random = seededRandom(75);
  const vertices: number[] = [];
  const shades: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const angle = i * 2.39996;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const height = 0.31 + random() * 0.23;
    const bend = 0.13 + random() * 0.17;
    const width = 0.026 + random() * 0.019;
    const x = dx * 0.07;
    const z = dz * 0.07;
    const baseA = [x + dz * width, 0, z - dx * width];
    const baseB = [x - dz * width, 0, z + dx * width];
    const midA = [
      x + dx * bend * 0.34 + dz * width * 0.62,
      height * 0.63,
      z + dz * bend * 0.34 - dx * width * 0.62,
    ];
    const midB = [
      x + dx * bend * 0.34 - dz * width * 0.62,
      height * 0.63,
      z + dz * bend * 0.34 + dx * width * 0.62,
    ];
    const tip = [x + dx * bend, height, z + dz * bend];
    vertices.push(
      ...baseA,
      ...baseB,
      ...midA,
      ...baseB,
      ...midB,
      ...midA,
      ...midA,
      ...midB,
      ...tip,
    );
    for (const value of [0.38, 0.38, 0.74, 0.38, 0.74, 0.74, 0.74, 0.74, 1]) {
      shades.push(value, value, value);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Matte turf and low grass tufts outside the playable stone platform. */
export function addGraveyardGround(
  stage: THREE.Group,
  plinthSize: number,
  groundY: number,
): () => void {
  const texture = makeTurfTexture();
  const turfGeometry = makeTurfGeometry();
  const turfMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    vertexColors: true,
    roughness: 1,
  });
  const turf = new THREE.Mesh(turfGeometry, turfMaterial);
  turf.position.y = groundY;
  stage.add(turf);

  const tuftGeometry = makeTuftGeometry();
  const tuftMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  const edgeCount = 760;
  const fieldCount = 1200;
  const tufts = new THREE.InstancedMesh(tuftGeometry, tuftMaterial, edgeCount + fieldCount);
  const random = seededRandom(4459);
  const half = plinthSize / 2;
  const transform = new THREE.Object3D();
  const colors = [0x5f7152, 0x697f5d, 0x7d8860, 0x7a7852, 0x4e654b].map(
    (color) => new THREE.Color(color),
  );
  const distanceTint = new THREE.Color(0x333e34);
  const tint = new THREE.Color();
  for (let i = 0; i < tufts.count; i += 1) {
    const near = i < edgeCount;
    const distance = near ? 0.25 + random() ** 1.55 * 4 : 3.8 + random() ** 1.55 * 25;
    const edge = half + distance;
    const across = (random() * 2 - 1) * edge;
    const sign = i % 2 === 0 ? -1 : 1;
    if (i % 4 < 2) transform.position.set(sign * edge, groundY, across);
    else transform.position.set(across, groundY, sign * edge);
    transform.rotation.y = random() * Math.PI * 2;
    const width = 0.68 + random() * 0.74;
    const height = near ? 0.48 + random() * 0.85 : 0.4 + random() * 0.66;
    transform.scale.set(width, height, width);
    transform.updateMatrix();
    tufts.setMatrixAt(i, transform.matrix);
    tint
      .copy(colors[Math.floor(random() * colors.length)])
      .lerp(distanceTint, Math.min(0.78, distance / 28));
    tufts.setColorAt(i, tint);
  }
  stage.add(tufts);

  return () => {
    tufts.dispose();
    tuftMaterial.dispose();
    tuftGeometry.dispose();
    turfMaterial.dispose();
    turfGeometry.dispose();
    texture.dispose();
  };
}
