import * as THREE from 'three';

/** A clay spider with an alternating, articulated gait. */
export function createSpider(): THREE.Group {
  const spider = new THREE.Group();
  spider.name = 'spider';

  const clay = new THREE.MeshStandardMaterial({
    color: 0x765867,
    emissive: 0x4a2536,
    emissiveIntensity: 0.12,
    roughness: 0.95,
  });
  const legsMaterial = new THREE.MeshStandardMaterial({ color: 0x857182, roughness: 0.94 });
  const body = new THREE.Group();
  body.position.y = 0.235;
  spider.add(body);

  const round = new THREE.SphereGeometry(1, 14, 10);
  const abdomen = new THREE.Mesh(round, clay);
  abdomen.scale.set(0.182, 0.144, 0.211);
  abdomen.position.z = -0.085;
  body.add(abdomen);

  const head = new THREE.Mesh(round, clay);
  head.scale.set(0.116, 0.092, 0.114);
  head.position.set(0, -0.032, 0.142);
  body.add(head);

  const eyes = new THREE.MeshBasicMaterial({ color: 0xf2cdb6 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(round, eyes);
    eye.scale.set(0.024, 0.022, 0.024);
    eye.position.set(side * 0.044, 0.028, 0.219);
    body.add(eye);
  }

  const segment = new THREE.CylinderGeometry(0.027, 0.031, 1, 6);
  const up = new THREE.Vector3(0, 1, 0);
  const attachBone = (leg: THREE.Group, base: THREE.Vector3, tip: THREE.Vector3): void => {
    const bone = new THREE.Mesh(segment, legsMaterial);
    const direction = tip.clone().sub(base);
    bone.position.copy(base).lerp(tip, 0.5);
    bone.scale.y = direction.length();
    bone.quaternion.setFromUnitVectors(up, direction.normalize());
    leg.add(bone);
  };

  const legs: { pivot: THREE.Group; side: number; phase: number }[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const spread = (i - 1.5) * 0.081;
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.115, 0.186, spread);
      const knee = new THREE.Vector3(side * 0.139, 0.044, spread * 0.48);
      const foot = new THREE.Vector3(side * 0.239, -0.107, spread * 0.81);
      attachBone(pivot, new THREE.Vector3(), knee);
      attachBone(pivot, knee, foot);
      spider.add(pivot);
      legs.push({ pivot, side, phase: (i + (side === 1 ? 1 : 0)) * Math.PI });
    }
  }

  spider.userData.animate = (_time: number, beatProgress: number) => {
    for (const { pivot, side, phase } of legs) {
      const stride = beatProgress * Math.PI * 4 + phase;
      pivot.rotation.y = Math.sin(stride) * side * 0.22;
      pivot.rotation.z = Math.max(0, Math.cos(stride)) * side * 0.24;
    }
    body.position.y = 0.235 + Math.abs(Math.sin(beatProgress * Math.PI * 4)) * 0.022;
  };
  return spider;
}
