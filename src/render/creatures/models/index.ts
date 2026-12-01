// Creature model factory - creates 3D models for all critter types

import * as THREE from 'three';
import type { CritterType } from '../../../core/critters/types.js';
import { createGhost } from './ghost.js';
import { createPumpkin } from './pumpkin.js';
import { createBat } from './bat.js';
import { createSpider } from './spider.js';

/**
 * Create a 3D model for a creature type
 *
 * @param type - The type of creature to create
 * @returns THREE.Group containing the creature model with animate function in userData
 * @throws Error if the creature type is not recognized
 */
export function createCreatureModel(type: CritterType): THREE.Group {
  switch (type) {
    case 'ghost':
      return createGhost();
    case 'pumpkin':
      return createPumpkin();
    case 'bat':
      return createBat();
    case 'spider':
      return createSpider();
    default:
      throw new RangeError(`createCreatureModel: unknown critter type ${String(type)}`);
  }
}
