import * as THREE from 'three';

/** Ribbed terracotta body, a crooked stem, and a stamped face. */
export function createPumpkin(): THREE.Group {
  const pumpkin = new THREE.Group();
  pumpkin.name = 'pumpkin';

  const figure = new THREE.Group();
  pumpkin.add(figure);

  const clay = new THREE.SphereGeometry(0.36, 40, 16);
  const positions = clay.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const ribs = 0.94 + Math.cos(Math.atan2(z, x) * 8) * 0.068;
    positions.setXYZ(i, x * ribs, positions.getY(i) * 0.75, z * ribs);
  }
  clay.computeVertexNormals();
  const body = new THREE.Mesh(
    clay,
    new THREE.MeshStandardMaterial({ color: 0xc06a39, roughness: 0.93 }),
  );
  body.position.y = 0.285;
  figure.add(body);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.062, 0.18, 7),
    new THREE.MeshStandardMaterial({ color: 0x62724c, roughness: 0.92 }),
  );
  stem.position.set(0.033, 0.598, -0.025);
  stem.rotation.z = -0.3;
  figure.add(stem);

  const face = new THREE.Group();
  face.position.set(0, 0.394, 0.305);
  face.rotation.x = -0.51;
  figure.add(face);

  const cut = new THREE.MeshBasicMaterial({ color: 0x3b221d, side: THREE.DoubleSide });
  const eyeProfile = new THREE.Shape();
  eyeProfile.moveTo(-0.062, -0.04);
  eyeProfile.lineTo(0.058, -0.026);
  eyeProfile.lineTo(-0.023, 0.058);
  eyeProfile.closePath();
  const eyeGeometry = new THREE.ShapeGeometry(eyeProfile);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeometry, cut);
    eye.position.set(side * 0.121, 0.049, -0.005);
    eye.scale.x = -side;
    face.add(eye);
  }

  const smile = new THREE.Shape();
  smile.moveTo(-0.144, -0.046);
  smile.lineTo(-0.035, -0.069);
  smile.lineTo(-0.006, -0.048);
  smile.lineTo(0.025, -0.071);
  smile.lineTo(0.145, -0.043);
  smile.quadraticCurveTo(0.03, -0.151, -0.144, -0.046);
  const mouth = new THREE.Mesh(new THREE.ShapeGeometry(smile), cut);
  mouth.position.z = 0.013;
  face.add(mouth);

  pumpkin.userData.animate = (_time: number, beatProgress: number) => {
    const airborne = Math.sin(beatProgress * Math.PI);
    const squash = 1 - 0.11 * (1 - airborne) ** 3;
    figure.position.y = airborne * 0.24;
    figure.scale.set(1 + (1 - squash) * 0.53, squash, 1 + (1 - squash) * 0.53);
    figure.rotation.z = Math.sin(beatProgress * Math.PI * 2) * 0.062;
  };
  return pumpkin;
}
