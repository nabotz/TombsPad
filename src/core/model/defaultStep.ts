// The default `step` export: stepWith() with the default movement rule, which is B's
// `moveCritter` from src/core/critters/move.ts.
//
// This is the only file in src/core/model/ that picks the default movement rule, and the only
// one that imports from src/core/critters/ (Requirement 6.5). stubMovementRule in ./stubMovement
// is still exported from index.ts, but `step` no longer uses it.
//
// Keep `step` a function declaration. Do not rewrite it as `export const step = createStep(...)`.
// If move.ts, or a module it imports, imports a function or constant from index.ts, the imports
// form the cycle index.ts → defaultStep.ts → critters/move.ts → index.ts. Today move.ts has only
// an `import type` from ../model/types, which is erased at build time, but that can change. A
// function declaration is hoisted, so `step` is a function as soon as the imports finish,
// whichever module loads first. The rule is read only when `step` runs, after every module has
// finished loading. A module-level createStep(moveCritter) would read `moveCritter` while the
// modules are still loading, and inside a cycle it could still be uninitialized, for example if
// move.ts ever exports it as a `const` (Requirement 6.8).

import { moveCritter } from '../critters/move';
import { stepWith } from './step';
import type { State, StepResult } from './types';

/** Moves every critter one cell with the default movement rule. It is a StepFunction. */
export function step(state: State): StepResult {
  return stepWith(moveCritter, state);
}
