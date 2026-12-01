// Ghost 3D model - procedural geometry
// White transparent sphere with dark box eyes and vertical bob animation

import * as THREE from 'three';

/**
 * Create a ghost creature model
 *
 * Visual design (default placeholder, subject to team decision):
 * - White/gray semi-transparent sphere body
 * - Two dark box eyes
 * - Vertical bobbing animation
 * - Dark-warm palette
 *
 * @returns THREE.Group containing the ghost model
 */
export function createGhost(): THREE.Group {
  const ghost = new THREE.Group();
  ghost.name = 'ghost';

  // Body - semi-transparent white sphere
  const bodyGeometry = new THREE.SphereGeometry(0.4, 16, 16);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0f0f0, // White/light gray
    transparent: true,
    opacity: 0.85,
    emissive: 0x404040, // Slight glow
    emissiveIntensity: 0.2,
  });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0.4; // Hover above ground
  body.castShadow = true;
  ghost.add(body);

  // Left eye - small dark box
  const eyeGeometry = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: 0x101010, // Nearly black
  });

  const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
  leftEye.position.set(-0.15, 0.5, 0.35);
  ghost.add(leftEye);

  // Right eye - small dark box
  const rightEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
  rightEye.position.set(0.15, 0.5, 0.35);
  ghost.add(rightEye);

  // Animation function stored in userData
  // Called by CreatureRenderer during interpolation
  ghost.userData.animate = (time: number, beatProgress: number) => {
    // Vertical bob, upward only so the body never sinks below the grid plane
    const bobAmount = 0.12;
    const bobSpeed = 2.0;
    body.position.y = 0.4 + (1 - Math.cos(time * bobSpeed)) * 0.5 * bobAmount;

    // Slight sway for organic feel, kept small so the eyes stay inside the footprint
    ghost.rotation.y = Math.sin(time * 0.5) * 0.03;

    // Glow on the beat: material only, so the footprint never changes
    bodyMaterial.emissiveIntensity = 0.2 + beatProgress * 0.6;
  };

  return ghost;
}
