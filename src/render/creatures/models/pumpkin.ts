// Pumpkin 3D model - procedural geometry
// Orange flattened sphere body with green stem and carved triangle features

import * as THREE from 'three';

/**
 * Create a pumpkin creature model
 *
 * Visual design:
 * - Orange flattened sphere body (pumpkin shape)
 * - Green cylinder stem on top
 * - Black triangle cone eyes and mouth (carved lantern look)
 * - Dark-warm palette
 *
 * @returns THREE.Group containing the pumpkin model
 */
export function createPumpkin(): THREE.Group {
  const pumpkin = new THREE.Group();
  pumpkin.name = 'pumpkin';

  // Body - flattened orange sphere (pumpkin)
  const bodyGeometry = new THREE.SphereGeometry(0.4, 16, 12);
  bodyGeometry.scale(1, 0.7, 1); // Flatten vertically for pumpkin shape
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xff7a18, // Orange
  });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0.3; // Sit near ground
  body.castShadow = true;
  pumpkin.add(body);

  // Stem - green cylinder on top
  const stemGeometry = new THREE.CylinderGeometry(0.06, 0.08, 0.15, 8);
  const stemMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f7d32, // Green
  });
  const stem = new THREE.Mesh(stemGeometry, stemMaterial);
  stem.position.y = 0.58; // Top of body
  pumpkin.add(stem);

  // Eye features - black triangle cones
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: 0x15100c, // Nearly black
  });

  // Left eye - triangle cone
  const leftEyeGeometry = new THREE.ConeGeometry(0.08, 0.1, 3);
  leftEyeGeometry.rotateX(Math.PI / 2); // Point forward
  const leftEye = new THREE.Mesh(leftEyeGeometry, eyeMaterial);
  leftEye.position.set(-0.15, 0.35, 0.35);
  pumpkin.add(leftEye);

  // Right eye - triangle cone
  const rightEyeGeometry = new THREE.ConeGeometry(0.08, 0.1, 3);
  rightEyeGeometry.rotateX(Math.PI / 2); // Point forward
  const rightEye = new THREE.Mesh(rightEyeGeometry, eyeMaterial);
  rightEye.position.set(0.15, 0.35, 0.35);
  pumpkin.add(rightEye);

  // Mouth - asymmetric triangle cone (carved look)
  const mouthGeometry = new THREE.ConeGeometry(0.12, 0.08, 3);
  mouthGeometry.rotateX(Math.PI / 2); // Point forward
  mouthGeometry.rotateZ(Math.PI / 6); // Slight rotation for asymmetry
  const mouth = new THREE.Mesh(mouthGeometry, eyeMaterial);
  mouth.position.set(0.05, 0.2, 0.35);
  pumpkin.add(mouth);

  // Animation function stored in userData
  // Called by CreatureRenderer during interpolation
  pumpkin.userData.animate = (time: number, beatProgress: number) => {
    // Gentle wobble on body
    body.rotation.z = Math.sin(time * 1.5) * 0.03;

    // Slight scale pulse on beat
    const scale = 1.0 + beatProgress * 0.03;
    body.scale.set(scale, scale * 0.7, scale); // Maintain flattened shape
  };

  return pumpkin;
}
