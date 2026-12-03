import * as THREE from 'three';

/** Scalloped wings rotate at their shoulders like a small poseable puppet. */
export function createBat(): THREE.Group {
  const bat = new THREE.Group();
  bat.name = 'bat';
  const figure = new THREE.Group();
  figure.position.y = 0.54;
  bat.add(figure);

  const clay = new THREE.MeshStandardMaterial({ color: 0x4c6668, roughness: 0.92 });
  const membrane = new THREE.MeshStandardMaterial({
    color: 0x718786,
    roughness: 0.94,
    emissive: 0x334746,
    emissiveIntensity: 0.16,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), clay);
  body.scale.set(0.155, 0.171, 0.19);
  figure.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10), clay);
  head.position.set(0, 0.071, 0.129);
  figure.add(head);

  const earGeometry = new THREE.ConeGeometry(0.062, 0.158, 7);
  const eyeGeometry = new THREE.SphereGeometry(0.025, 9, 6);
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0xd9dab8 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeometry, clay);
    ear.position.set(side * 0.08, 0.207, 0.125);
    ear.rotation.z = -side * 0.22;
    figure.add(ear);

    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
    eye.position.set(side * 0.054, 0.155, 0.208);
    eye.scale.set(1, 0.9, 0.62);
    figure.add(eye);
  }

  const panel = new THREE.Shape();
  panel.moveTo(0, 0.085);
  panel.quadraticCurveTo(0.123, 0.223, 0.276, 0.144);
  panel.lineTo(0.284, -0.142);
  panel.quadraticCurveTo(0.235, -0.055, 0.192, -0.159);
  panel.quadraticCurveTo(0.145, -0.075, 0.099, -0.142);
  panel.quadraticCurveTo(0.064, -0.097, 0, -0.071);
  panel.closePath();
  const wingGeometry = new THREE.ExtrudeGeometry(panel, {
    depth: 0.023,
    bevelSize: 0.009,
    bevelThickness: 0.009,
    bevelSegments: 1,
    curveSegments: 6,
  });
  wingGeometry.rotateX(Math.PI / 2);
  const makeWing = (side: number): THREE.Mesh => {
    const wing = new THREE.Mesh(wingGeometry, membrane);
    wing.position.set(side * 0.111, 0, -0.022);
    wing.scale.x = side;
    figure.add(wing);
    return wing;
  };
  const left = makeWing(-1);
  const right = makeWing(1);

  bat.userData.animate = (_time: number, beatProgress: number) => {
    const stroke = Math.cos(beatProgress * Math.PI * 4);
    left.rotation.z = -stroke * 0.66;
    right.rotation.z = stroke * 0.66;
    figure.position.y = 0.54 + Math.sin(beatProgress * Math.PI) * 0.11;
  };
  return bat;
}
