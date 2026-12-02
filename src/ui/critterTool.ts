// Binds the critter tool to a Cell_Clicked_Event source (Part A's Canvas api).
//
// The source is typed structurally so Part B does not import Part A's module. Anything with an
// `onCellClick` slot works, including Canvas's `initCanvas()` api and plain test objects.
// This file does no rendering: the caller decides what to redraw inside `setState`.

import type { State } from '../core/model/types.js';
import {
  applyCellClick,
  type CritterSelection,
  type CritterToolMode,
} from '../core/critters/cellClick.js';
import { isValidCritterType, isValidDirection } from '../core/critters/placement.js';

export type { CritterSelection, CritterToolMode };

/** The part of Canvas's api this binder needs. Returning `false` cancels Canvas's tool action. */
export interface CellClickSource {
  onCellClick: ((col: number, row: number, event: PointerEvent) => boolean | void) | null;
}

export interface CritterToolOptions {
  getState(): State;
  setState(next: State): void;
  /** True while Canvas's active tool is 'critter'. When false the click passes through untouched. */
  isActive(): boolean;
  onError?(message: string): void;
  initialMode?: CritterToolMode; // default 'add'
  initialSelection?: CritterSelection; // default { type: 'ghost', direction: 'right' }
}

export interface CritterToolHandle {
  setMode(mode: CritterToolMode): void;
  getMode(): CritterToolMode;
  setSelection(selection: CritterSelection): void;
  getSelection(): CritterSelection;
  dispose(): void;
}

const DEFAULT_SELECTION: CritterSelection = { type: 'ghost', direction: 'right' };

function checkMode(mode: unknown): CritterToolMode {
  if (mode === 'add' || mode === 'remove') {
    return mode;
  }
  throw new RangeError(`Invalid critter tool mode: ${String(mode)} (expected 'add' or 'remove')`);
}

/** Validates a selection and returns a copy, so later changes to the caller's object have no effect. */
function checkSelection(selection: unknown): CritterSelection {
  if (typeof selection !== 'object' || selection === null) {
    throw new RangeError('Invalid critter selection: expected { type, direction }');
  }
  const { type, direction } = selection as { type?: unknown; direction?: unknown };
  if (!isValidCritterType(type)) {
    throw new RangeError(`Invalid critter type: ${String(type)}`);
  }
  if (!isValidDirection(direction)) {
    throw new RangeError(`Invalid direction: ${String(direction)}`);
  }
  return { type, direction };
}

/**
 * Install a critter-tool click handler on `source.onCellClick`.
 *
 * On each click the handler that was installed before binding runs first. If it returns `false`
 * the click stops there. If `isActive()` is false the previous handler's result is returned, so
 * paint/erase keep working. Otherwise the click is applied with `applyCellClick`; on success
 * `setState` receives the new state, on failure `onError` receives the message. Under the
 * critter tool the handler always returns `false` so Canvas runs no paint/erase action.
 */
export function bindCritterTool(
  source: CellClickSource,
  options: CritterToolOptions,
): CritterToolHandle {
  let mode = checkMode(options.initialMode ?? 'add');
  let selection = checkSelection(options.initialSelection ?? DEFAULT_SELECTION);
  let disposed = false;
  const previous = source.onCellClick;

  const handler = (col: number, row: number, event: PointerEvent): boolean | void => {
    const previousResult = previous ? previous(col, row, event) : undefined;
    if (previousResult === false) {
      return false;
    }
    if (disposed || !options.isActive()) {
      return previousResult;
    }

    const result = applyCellClick(options.getState(), { x: col, y: row }, mode, selection);
    if (result.success) {
      options.setState(result.state);
    } else {
      options.onError?.(result.error ?? 'Critter tool action failed');
    }
    return false;
  };

  source.onCellClick = handler;

  return {
    setMode(next) {
      mode = checkMode(next);
    },
    getMode() {
      return mode;
    },
    setSelection(next) {
      selection = checkSelection(next);
    },
    getSelection() {
      return selection;
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      // Only restore when our handler is still the installed one; if something wrapped it later,
      // overwriting would drop that wrapper. In that case the handler just delegates to `previous`.
      if (source.onCellClick === handler) {
        source.onCellClick = previous;
      }
    },
  };
}
