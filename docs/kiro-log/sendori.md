# Kiro log: sendori

Part A (Canvas & Audio). This log records how Kiro was used, as material for the write-up, the demo video and the blog. Dates are in WIB (UTC+7).

## Summary by Kiro feature

| Feature | How it was used | Where to see it |
| --- | --- | --- |
| Spec-driven development | Own spec `tombspad-core-engine`, made with Kiro's spec workflow (requirements, design, tasks): 5 requirements, 16 correctness properties, and 11 top-level tasks (28 with sub-tasks) in a dependency graph. It was run task by task, with checkpoints at tasks 5, 9 and 11. Later work came straight from teammates' specs: the "Needs from other parts" section of `core-model` and tasks 5–8 of `altar-update`. | `.kiro/specs/tombspad-core-engine/`, `.kiro/specs/altar-update/tasks.md`, PR #5, PR #33 |
| Task execution with sub-agents | Every task went to a task-execution sub-agent, which ran Prettier, tsc, lint, tests and the build before reporting. When a run was cancelled midway, the next run started from the partial diff instead of from scratch. | Task status in `tasks.md` and `tasks.meta.json` |
| Property-based testing | `tests/core/scale.prop.test.ts`: for all three scales, `colorToNote` is total, deterministic and non-decreasing on 0–7, and returns `null` out of range. Property 12 in `tests/core/model/defaultStep.prop.test.ts`: `step` equals `createStep(moveCritter)`. Property 9 in `tests/ui/initialState.prop.test.ts`: share links round-trip at grid sizes 8–32, over 100 runs. | Those files, PR #20, PR #33 |
| Steering and the ownership map | Work stayed inside the team steering (`tech.md` pure-core rules, `structure.md`, `ownership.md`) and `.kiro/ownership.json`. Every edit outside part A's folders waited for an ownership handoff from C (#19 for `defaultStep`, `15122ba` and `28eea00` for the altar-update UI files) instead of working around the scope-guard hook. Area steering for `src/audio/**` and `src/render/**` was proposed, then moved out of PR #5 because `.kiro/` belongs to C. | `.kiro/steering/`, `.kiro/ownership.json` |
| Agent hooks | C's scope-guard hook, and C's test hooks that run after a spec task (PR #6). A's first attempt at hooks used the wrong schema and was dropped in favour of C's. | `.kiro/hooks/` |
| Code review with Kiro | Teammates' PRs were checked out in a separate git worktree, so the working tree and the dev server stayed untouched. Kiro ran tsc, lint, tests and the build, and wrote the review. | Reviews on PR #24 and PR #32 |
| MCP and Kiro powers | Not used yet by A. Powers are planned for the write-up. | — |

## 28 November 2026: core engine spec and first PR

- Generated the `tombspad-core-engine` spec, then ran all its tasks (PR #5, commit `5a917d0`):
  - A Three.js canvas with raycast painting, erase and a 10-step undo.
  - A Web Audio engine with an oscillator, a lowpass filter, an ADSR envelope and a reverb impulse generated in code (no audio files).
  - Colour-to-note scale mapping.
  - A beat scheduler.

> Screenshot: the `tombspad-core-engine` `tasks.md` with the tasks done.

> Screenshot: a task running in a sub-agent, with its checks.

- The first version also had a share link and a toolbar, used plain JavaScript, and had its own folder layout. The spec had been generated before Kiro read the team's planning docs.
- C's review of PR #5 found these problems:
  - TypeScript 7 broke typescript-eslint.
  - The branch started from an old main.
  - `ownership.json` was overwritten.
  - `dist/` was committed.
  - The hook files used the wrong schema.
  - The scheduler had to drive `step()` instead of being called by critters.
- The share link went to C and the toolbar to B.
- While the share link was still in A's branch, its property tests found two problems:
  - Decode only caught errors from `JSON.parse`, so malformed compressed input could throw.
  - The "URI-safe" property was wrong, because `+` is in lz-string's alphabet.

## 1 December 2026: rebase on main and core-model wiring

- Kiro rebased PR #5 onto main. In every conflict it took main's versions of the shared config files, and it removed the files that belonged to B and C.
- `colorToNote(scaleId, colorIndex)` became a pure function, and the scheduler moved to `src/audio/` so it sat inside A's folder.
- Fixed lint and Prettier issues. PR #5 merged.
- PR #11:
  - Core-model types.
  - The scheduler calls `step()` once per beat on the AudioContext clock.
  - `triggerNote(note, scaleId)` with four voices, one per critter: ghost sine, pumpkin sawtooth, bat square, spider triangle.
  - `startAudio()`.
  - `getSceneHandles`, `setRenderOverride` and `onCellClick` for B.
- B's review of PR #11 asked for a cancellable `onCellClick` and a critter tool, so that placing a critter doesn't also paint the cell.
- Reviewed and approved teammates' PRs: core-model (#7, after asking for a `withCell` helper), the critters spec (#3) and CI (#6).

## 2 December 2026: integration fixes

- `onGridChange` and `getActiveTool`, so painted cells reach `state.grid` and critters play (B's request).
- A resize handler with an `onResize` hook for bloom.
- Found that main crashed on load: `main.ts` looked for `#canvas-container`, but `index.html` only has `#app`. Fixed in PR #14.
- C's review of #14 found that undo became useless while dragging, because every pointer move inside one cell pushed an undo entry. PR #15 skips writes that change nothing, clears undo on restore, and adds the HiDPI pixel ratio and pointer capture.
- A browser check found the canvas stuck at about 150 px tall. A new `<canvas>` is 300 by 150 by default, and Canvas measured its container after appending it, so the 512 px fallback never applied (fix `e9c25fb`). tsc, lint and every test had passed. Only running the app caught it.

> Screenshot: the canvas before and after the 150 px fix.

- C handed over `defaultStep.ts` (#19). PR #20 swapped the stub movement rule for B's `moveCritter`, and Property 12 now compares `step` with `createStep(moveCritter)`. The core-model spec still described the stub; C fixed that in #21.
- Reviewed PR #24 (hybrid audio, 62 Ogg samples) in a separate worktree. tsc, lint, 1551 tests and the build passed. Requested changes:
  - The scripts that generate the samples weren't in the repo, which the Kiroween rules require.
  - The PR conflicted with #22.
- Both were fixed in #32, which A approved.

> Screenshot: the PR #24 review on GitHub.

## 3 December 2026: altar update and graveyard symbols

- Took over sections 5–8 of the `altar-update` spec from B (PR #33). C first moved the UI wiring files to A in `ownership.json`, so the scope-guard hook allowed the edits.
- Canvas seams (`cd6a31a`):
  - `setGridSize` (accepts 1–64 per side; the UI clamps to 8–32), with the altar stage scaling to the grid.
  - `setCameraPose` for Freecam.
  - `setPaintingEnabled`.
  - A camera tilt of 30 degrees.
- Two mismatches were found and written up for B:
  - Canvas measures its tilt from straight down, while the Freecam module measures pitch from the horizon.
  - For grids above about 21 cells, the Freecam bounds would yank the camera on entry, so `startApp` widens the bounds to contain the camera.
- Wiring (`87eed7b`, `5458124`):
  - Grid size and Freecam in `startApp.ts`.
  - Share links accepted for grid sizes 8–32, with Property 9.
  - A Freecam button and grid inputs in the toolbar.
  - A single Esc order.
  - The demo groove merged into the Examples picker.

> Screenshot: the altar at 8, 16 and 32 cells, and Freecam.

> Screenshot: `npm test` passing, including the scale property tests and Property 9.

- Checked that C's 3D altar rewrite of `Canvas.ts` kept the fixes from #11, #14 and #15.
- PR #35 (`dbc4eeb`) replaced the eight runes with the approved graveyard symbols: melting candle, crescent moon, thorn branch, claw marks, old key, grave bell, peeking eye and broken bone.
  - The preview's canvas drawing calls were converted to SVG paths with the even-odd fill rule.
  - Each tile's carving glows in its slot colour when a critter plays its note.
  - The `colorIndex` order is unchanged, so old share links keep their notes.

> Screenshot: the graveyard symbols in the palette and on a glowing tile.

## Findings and lessons

- **Give Kiro the team's planning docs and steering before generating a spec.** The first spec was internally consistent but disagreed with the team's stack, folders and ownership. That cost a full rework of PR #5.
- **Specs and "Needs from other parts" sections made cross-part APIs explicit.** The pure `colorToNote(scaleId, colorIndex)`, `step()` with `NoteEvent`, `withCell`, and the Canvas seams for altar-update were all agreed in PR comments before the code was written.
- **Property tests caught real issues in the share-link code:** the uncaught decode error and the wrong URI-safe property. For the scale, they mostly pin the contract.
- **Passing tests weren't enough for rendering code.** The 150 px canvas and the startup crash were only found by running the app in a browser.
- **The ownership map and scope guard made handoffs explicit.** Each time A needed a file owned by someone else, C first moved it in `ownership.json` through a commit or PR.
- **Reviewing in a separate worktree** kept the working tree and the running dev server untouched.
- **Friction:**
  - Some sub-agent runs were cancelled midway. The next run read the partial diff and finished from there.
  - Windows PowerShell 5 doesn't support `&&`, and `git push` output shows up in red even when the push succeeds.
  - Long terminal output was sometimes cut off, so results were written to temporary files and read back.
  - Branching from an old main caused conflicts in shared files. Rebasing early avoids that.

## Screenshots to take

- The `tombspad-core-engine` `tasks.md` with the tasks done.
- A task running in a sub-agent, with its checks.
- `npm test` passing, including the scale property tests and Property 9.
- The PR #24 review on GitHub.
- The canvas before and after the 150 px fix.
- The altar at 8, 16 and 32 cells, Freecam, and the graveyard symbols in the palette and on a glowing tile.

## Next

- Merge PR #33 and PR #35.
- Mixer Preset export, import validation and apply in `src/audio/`, plus a change subscription for the mixer UI.
- Grid Pattern wiring, once the Grid Pattern format module is ready.
- The Frame_Manager seams in `Canvas.ts` for the 3D HUD, after #33 and #35.
- An area steering file, `audio.md`, and trying one Kiro power.
