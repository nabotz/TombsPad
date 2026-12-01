// The default `step` export: stepWith() with the default movement rule.
//
// This is the only file in src/core/model/ that picks the default movement rule, and the only
// one that will import from src/core/critters/ (Requirement 6.5). For now the rule is the stub
// from ./stubMovement.
//
// Planned swap: after B's src/core/critters/move.ts, which exports `moveCritter`, is merged to
// main, replace `stubMovementRule` with `moveCritter` in this file. That changes two lines here:
// the stub import becomes an import of `moveCritter` from `../critters/move`, and the first
// argument of stepWith() becomes `moveCritter`. No file in src/core/critters/ changes, and the
// MovementRule, CritterMove, and StepFunction types and the signatures of step and createStep
// stay the same.
//
// Keep `step` a function declaration. Do not rewrite it as `export const step = createStep(...)`.
// After the swap, the imports form the cycle index.ts → defaultStep.ts → critters/move.ts →
// index.ts. A function declaration is hoisted, so `step` is a function as soon as the imports
// finish, whichever module loads first. The rule is read only when `step` runs, after every
// module has finished loading. A module-level createStep(moveCritter) could run while
// `moveCritter` is not yet initialized (Requirement 6.8).

import { stepWith } from './step';
import { stubMovementRule } from './stubMovement';
import type { State, StepResult } from './types';

/** Moves every critter one cell with the default movement rule. It is a StepFunction. */
export function step(state: State): StepResult {
  return stepWith(stubMovementRule, state);
}
