import * as THREE from 'three';

/** A clay sheet with a rippled hem and pressed-in eyes. */
export function createGhost(): THREE.Group {
  const ghost = new THREE.Group();
  ghost.name = 'ghost';

  const figure = new THREE.Group();
  ghost.add(figure);

  const profile = [
    [0.08, 0.16],
    [0.3, 0.15],
    [0.34, 0.22],
    [0.3, 0.38],
    [0.285, 0.52],
    [0.255, 0.65],
    [0.18, 0.75],
    [0.085, 0.79],
    [0, 0.8],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const clay = new THREE.LatheGeometry(profile, 32);
  const positions = clay.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const y = positions.getY(i);
    const hem = Math.max(0, 1 - (y - 0.15) / 0.34);
    const wave = Math.cos(6 * Math.atan2(x, z));
    positions.setXYZ(
      i,
      x * (1 + wave * hem * 0.12),
      y + wave * hem * 0.04,
      z * (1 + wave * hem * 0.12),
    );
  }
  clay.computeVertexNormals();

  const cloth = new THREE.MeshStandardMaterial({
    color: 0xc8ced5,
    emissive: 0x6f879d,
    emissiveIntensity: 0.16,
    roughness: 0.91,
  });
  figure.add(new THREE.Mesh(clay, cloth));

  const ink = new THREE.MeshStandardMaterial({ color: 0x292631, roughness: 1 });
  const faceGeometry = new THREE.SphereGeometry(1, 10, 8);
  for (const [x, y, z, width, height] of [
    [-0.098, 0.64, 0.223, 0.039, 0.058],
    [0.098, 0.64, 0.223, 0.039, 0.058],
    [0, 0.539, 0.281, 0.027, 0.033],
  ]) {
    const feature = new THREE.Mesh(faceGeometry, ink);
    feature.position.set(x, y, z);
    feature.scale.set(width, height, 0.023);
    feature.rotation.x = -0.42;
    figure.add(feature);
  }

  ghost.userData.animate = (time: number, beatProgress: number) => {
    figure.position.y = 0.035 + 0.058 * (1 - Math.cos(time * 2.3));
    figure.rotation.z = Math.sin(time * 2.1) * 0.045;
    cloth.emissiveIntensity = 0.15 + 0.14 * (1 - beatProgress);
  };
  return ghost;
}
