// Bat 3D model - procedural geometry
// Dark gray cone body with box wings that flap

import * as THREE from 'three';

/**
 * Create a bat creature model
 *
 * Visual design:
 * - Dark gray cone body (bat torso)
 * - Two dark box wings that flap
 * - Wing-flapping animation
 * - Dark-warm palette
 *
 * @returns THREE.Group containing the bat model
 */
export function createBat(): THREE.Group {
  const bat = new THREE.Group();
  bat.name = 'bat';

  // Body - dark cone (bat torso)
  const bodyGeometry = new THREE.ConeGeometry(0.2, 0.4, 8);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x2b2b33, // Dark gray
  });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0.5; // Hover above ground
  body.castShadow = true;
  bat.add(body);

  // Wing material
  const wingMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b1b22, // Darker gray
  });

  // Left wing - thin box
  const leftWingGeometry = new THREE.BoxGeometry(0.3, 0.05, 0.3);
  const leftWing = new THREE.Mesh(leftWingGeometry, wingMaterial);
  leftWing.position.set(-0.24, 0.5, 0);
  bat.add(leftWing);

  // Right wing - thin box
  const rightWingGeometry = new THREE.BoxGeometry(0.3, 0.05, 0.3);
  const rightWing = new THREE.Mesh(rightWingGeometry, wingMaterial);
  rightWing.position.set(0.24, 0.5, 0);
  bat.add(rightWing);

  // Animation function stored in userData
  // Called by CreatureRenderer during interpolation with (time, beatProgress)
  bat.userData.animate = (time: number, beatProgress: number) => {
    // Vertical bob, upward only so the body never sinks through the grid plane
    const bobAmount = 0.08;
    const bobSpeed = 3.0;
    body.position.y = 0.5 + (1 - Math.cos(time * bobSpeed)) * 0.5 * bobAmount;

    // Wing flapping - rotate wings up and down, wider on the beat
    const flap = Math.sin(time * 4.0) * 0.4;
    const flapAngle = flap * (1 + beatProgress * 0.5);
    leftWing.rotation.z = flapAngle;
    rightWing.rotation.z = -flapAngle;

    // Wings stretch outward on the beat
    const reach = 1 + beatProgress * 0.15;
    leftWing.scale.set(reach, 1, 1);
    rightWing.scale.set(reach, 1, 1);

    // Keep wings attached to body position
    leftWing.position.y = body.position.y;
    rightWing.position.y = body.position.y;
  };

  return bat;
}
