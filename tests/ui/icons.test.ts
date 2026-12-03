// Unit tests for the icon path table in icons.ts. Node only: ICON_PATHS is plain data, so the
// check needs no DOM; icon() itself builds elements and is covered in the browser checkpoint.

import { describe, expect, it } from 'vitest';
import { ICON_PATHS } from '../../src/ui/icons.js';
import type { IconName } from '../../src/ui/icons.js';

/** Every IconName. `satisfies` fails to compile if a name here is not an IconName. */
const ICON_NAMES = [
  'play',
  'pause',
  'share',
  'undo',
  'brush',
  'eraser',
  'paw',
  'settings',
  'mixer',
  'close',
  'chevron',
  'ghost',
  'pumpkin',
  'bat',
  'spider',
] as const satisfies ReadonlyArray<IconName>;

const GRID = 24;

/**
 * The coordinates in absolute path data, parsed roughly: every number, except that an arc (A)
 * contributes only its end point, since its radii, rotation and flags are not positions.
 */
function pathCoordinates(d: string): number[] {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const coordinates: number[] = [];
  let command = '';
  let arcIndex = 0;
  for (const token of tokens) {
    if (/^[A-Za-z]$/.test(token)) {
      command = token;
      arcIndex = 0;
      continue;
    }
    const value = Number(token);
    if (command === 'A') {
      // rx ry rotation large-arc sweep x y
      if (arcIndex % 7 >= 5) coordinates.push(value);
      arcIndex += 1;
    } else {
      coordinates.push(value);
    }
  }
  return coordinates;
}

describe('ICON_PATHS', () => {
  it('has a non-empty entry for every IconName and nothing else', () => {
    expect(Object.keys(ICON_PATHS).sort()).toEqual([...ICON_NAMES].sort());
    for (const name of ICON_NAMES) {
      const parts = ICON_PATHS[name];
      expect(parts.length, name).toBeGreaterThan(0);
      for (const part of parts) {
        expect(part.d.trim().length, name).toBeGreaterThan(0);
        expect(typeof part.solid, name).toBe('boolean');
      }
    }
  });

  it('draws every path with absolute commands inside the 24-unit grid', () => {
    for (const name of ICON_NAMES) {
      for (const part of ICON_PATHS[name]) {
        const commands = part.d.match(/[A-Za-z]/g) ?? [];
        expect(commands.length, `${name}: ${part.d}`).toBeGreaterThan(0);
        // Lower-case commands are relative, which would make the range check meaningless.
        expect(commands.join(''), name).toBe(commands.join('').toUpperCase());

        const coordinates = pathCoordinates(part.d);
        expect(coordinates.length, name).toBeGreaterThan(0);
        for (const value of coordinates) {
          expect(Number.isFinite(value), `${name}: ${part.d}`).toBe(true);
          expect(value, `${name}: ${part.d}`).toBeGreaterThanOrEqual(0);
          expect(value, `${name}: ${part.d}`).toBeLessThanOrEqual(GRID);
        }
      }
    }
  });
});
