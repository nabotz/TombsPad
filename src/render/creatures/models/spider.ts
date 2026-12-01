// Spider 3D model - procedural geometry
// Black sphere body with 8 radial cylinder legs

import * as THREE from 'three';

/**
 * Create a spider creature model
 *
 * Visual design:
 * - Black sphere body
 * - 8 dark cylinder legs arranged radially
 * - Slight leg twitch animation
 * - Dark-warm palette
 *
 * @returns THREE.Group containing the spider model
 */
export function createSpider(): THREE.Group {
  const spider = new THREE.Group();
  spider.name = 'spider';

  // Body - black sphere
  const bodyGeometry = new THREE.SphereGeometry(0.22, 12, 12);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x0f0f12, // Nearly black
  });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = 0.25; // Body above the leg tips, which stay on the grid plane
  body.castShadow = true;
  spider.add(body);

  // Leg material
  const legMaterial = new THREE.MeshStandardMaterial({
    color: 0x1c1c22, // Dark gray
  });

  // Create 8 legs arranged radially
  const legs: THREE.Mesh[] = [];
  const legCount = 8;
  const legLength = 0.24;
  const legRadius = 0.02;

  for (let i = 0; i < legCount; i++) {
    const angle = (i / legCount) * Math.PI * 2;

    // Leg geometry - thin cylinder
    const legGeometry = new THREE.CylinderGeometry(legRadius, legRadius, legLength, 6);
    const leg = new THREE.Mesh(legGeometry, legMaterial);

    // Position leg extending from body
    const bodyRadius = 0.22;
    const startX = Math.cos(angle) * bodyRadius;
    const startZ = Math.sin(angle) * bodyRadius;

    // Rotate leg to point outward and down
    leg.rotation.z = -angle - Math.PI / 2;
    leg.rotation.x = Math.PI / 4; // Angle downward

    // Position at body edge, lifted enough that the leg tips stay above the grid plane
    leg.position.set(
      startX + Math.cos(angle) * legLength * 0.3,
      0.22,
      startZ + Math.sin(angle) * legLength * 0.3,
    );

    spider.add(leg);
    legs.push(leg);
  }

  // Animation function stored in userData
  // Called by CreatureRenderer during interpolation
  spider.userData.animate = (time: number, beatProgress: number) => {
    // Slight body rotation
    body.rotation.y = time * 0.3;

    // Leg twitch - alternate legs move slightly, wider spread on the beat
    legs.forEach((leg, index) => {
      const phase = (index % 2) * Math.PI;
      const twitch = Math.sin(time * 5.0 + phase) * 0.05;
      leg.rotation.x = Math.PI / 4 + twitch - beatProgress * 0.08;
    });

    // Body swells a little on the beat
    body.scale.setScalar(1 + beatProgress * 0.06);
  };

  return spider;
}
