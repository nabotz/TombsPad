// Heading and hop for the critter models (Part B). Pure: no DOM, timers, Math.random, or scene
// objects. CreatureRenderer owns each model's group transform and applies both helpers to it:
// rotation.y = directionToAngle(direction), and position.y = hopHeight(beatProgress) on top of the
// lerp between cells. The models' own animate() only moves their children.
//
// The board lies on the XZ plane: grid x maps to world +x and grid y to world +z, so grid 'up'
// (y - 1) is drawn at -z. Every model faces +z (its forward axis), and three's rotation.y = θ
// turns the local +z axis to world (sin θ, 0, cos θ).

import type { Direction } from '../../core/model/types.js';

/** Peak height of the hop in world units (a cell is 1 unit), reached mid-beat. */
export const HOP_AMPLITUDE = 0.08;

/**
 * rotation.y that turns the model's forward axis +z onto the direction's grid step on XZ:
 * up -> -z, down -> +z, left -> -x, right -> +x.
 *
 * @throws RangeError if `direction` is not a Direction (possible only from untyped callers).
 */
export function directionToAngle(direction: Direction): number {
  switch (direction) {
    case 'down':
      return 0; // (sin 0, cos 0) = +z
    case 'up':
      return Math.PI; // (sin π, cos π) = -z
    case 'left':
      return -Math.PI / 2; // (sin -π/2, cos -π/2) = -x
    case 'right':
      return Math.PI / 2; // (sin π/2, cos π/2) = +x
    default: {
      const unknownDirection: never = direction;
      throw new RangeError(`Invalid direction: ${String(unknownDirection)}`);
    }
  }
}

/**
 * Height of the hop at `beatProgress`: HOP_AMPLITUDE * sin(π p), so 0 at both beat ends and
 * HOP_AMPLITUDE at p = 0.5. Returns 0 for input that is not a finite number in [0, 1].
 *
 * The beat ends return an exact 0 (sin(Math.PI) is about 1.2e-16, not 0), so a critter rests
 * exactly on the ground at each beat boundary.
 */
export function hopHeight(beatProgress: number): number {
  if (!Number.isFinite(beatProgress) || beatProgress <= 0 || beatProgress >= 1) return 0;
  return HOP_AMPLITUDE * Math.sin(Math.PI * beatProgress);
}
