# Kiro log: nabotz

Part C (Foundation, Sharing & Kiro). This log records how Kiro was used, as material for the write-up, the demo video, and the blog. Times are in WIB (UTC+7).

## Summary by Kiro feature

| Feature | How it was used | Where to see it |
| --- | --- | --- |
| Spec-driven development | Two specs written in Spec mode (requirements-first): `core-model` (70 of 70 tasks done) and `sharing` (18 of 42 tasks done) | `.kiro/specs/core-model/`, `.kiro/specs/sharing/`, PR #7, PR #8 |
| Steering | `tech.md`, `structure.md`, `product.md`, and `ownership.md` are always loaded. Because of the ownership steering, every task only touched paths owned by C, and anything needed from A or B went into a "Needs from other parts" section. | `.kiro/steering/` |
| Agent hooks | The scope-guard hook (`PreToolUse`) blocks edits to files owned by other members. The `PostTaskExec` and `PostFileSave` test hooks are in PR #6, not merged yet. | `.kiro/hooks/`, PR #6 |
| Property-based testing | 27 properties for core-model (all passing) and 14 planned for sharing (3 written and passing) | `tests/core/**/*.prop.test.ts` |
| Parallel sub-agents | Tasks that write different files ran up to 5 sub-agents at once, following the dependency graph in `tasks.md` | Task status in `tasks.md` and `tasks.meta.json` |

## 27–28 November 2026: foundation and scope guard

- Ownership map `.kiro/ownership.json`, ownership steering, and the scope-guard hook (commit `c0b5b7f`). Tested in a real Kiro session: writing my own files passed, and writing a file owned by `sendori` was blocked.
- `.github/CODEOWNERS` for shared files (commit `92d5e4a`) and the "Protect main" ruleset.
- Project setup: Vite, strict TypeScript, Vitest, fast-check, ESLint, Prettier (PR #4, merged as `b0c3f10`). ESLint enforces the pure-core rules in `src/core/**`: no DOM, Web Audio, timers, `Date`, or `Math.random`.
- GitHub Actions CI and test hooks (PR #6). CI passes on Ubuntu; the hooks haven't been tested in a real Kiro session yet.

## 29 November 2026: core-model spec

- **Requirements.** The prompt held the data-model decisions the team had already locked, plus A's and B's temporary types, read straight from their branches. The result was 12 requirements. Each requirement was then refined in parallel by 12 `requirement-detailer` sub-agents.
- **Problems found before any code existed:**
  - `isInBounds` treats `-0` as 0, while the validator rejects `-0`. Both behaviors were kept, and the difference is documented as intentional.
  - The test-file naming rule in Requirement 12 didn't allow tests for the shared generators. The requirement was fixed.
- **Design.** One concept per file in `src/core/model/`, 27 correctness properties, and a "Needs from other parts" section for A and B. Wiring in B's movement rule later creates an import cycle. To keep that safe, `step` is a function declaration that reads the movement rule only when called.
- **Tasks.** 14 tasks and 56 sub-tasks, all required, including the property tests.
- **Coordination with B.** B aligned their temporary types (commit `2b6653d` on `feature/critters`). Their two questions were answered: empty cells are stored as `null`, and `cellAt` returns `undefined` outside the grid.
- **Tasks 1–9 implemented** (commits `eea18c4` and `c964c6d`): types, `cellAt`, `isValidState`, shared fast-check generators, `createInitialState`, `allocateCritterId`, and the stub movement rule. Checkpoint task 6 passed with 634 tests.

## 30 November 2026: core-model done, sharing spec

- **Core-model tasks 10–14** (commit `b1e8d37`): `stepWith`, `createStep`, `step`, and checks on the public API.
- **Design synced with the code** (commit `bf65c09`). The validator uses `Reflect.ownKeys`, not `Object.keys` as the design said, so unknown symbol and non-enumerable keys are rejected too. The module dependency diagram was also corrected.
- **Final checkpoint on a clean checkout** (a temporary git worktree): `npm ci` left the lockfile unchanged, `npm test` passed 20 files and 888 tests, `npm run lint` and `npm run build` passed, and the diff contained only paths owned by C.
- **PR #7 opened** with `sendori` and `zenquessence` as reviewers. What A and B need to change was posted as comments on PRs #3, #5, and #7. PR communication switched to English.
- **Sharing spec.** Compression options were compared first in one table: a custom binary format, `lz-string`, or the browser's built-in `CompressionStream`. The decisions: a synchronous API, no new dependency, a compact binary format followed by hand-written base64url, a `v1.` version marker, and a decode result of `{ ok, state }` or `{ ok, reason }` with 8 reason codes.
- **Sharing design.**
  - Binary format v1: 4 bits per cell for colors, a separate list for `special` and `portalPair`, and varints for large numbers.
  - Limits derived from the largest valid State (24,341-byte payload, 32,458-character link): at most 40,000 input characters and 28,000 decoded bytes.
  - A 16×16 link with 8 critters is about 238 characters, roughly 25 times smaller than JSON.
  - 14 correctness properties.
- **Sharing tasks.** 10 tasks and 32 sub-tasks (commit `4f6b8c0`). PR #8 opened with `feature/core-model` as its base.
- **Sharing tasks 1–5** (commit `71ba850`): result types and limits, base64url, varint, and the byte reader and writer. 201 tests, including Properties 6, 7, and 14. The format, `encodeState`, and `decodeState` wait for the spec review.

## Findings and lessons

- **Property-based testing.** So far, no counterexample has shown up in the code written. PBT mattered more for the design:
  - The share-link format is canonical (one State has exactly one link), so it can be tested with the property "decoding then re-encoding gives the same link".
  - Every property checks that its important cases actually came up (for example overlapping critters or a 1-wide grid), so a test can't pass without testing anything.
  - Shrinking on 64×64 grids took 5.5 seconds, so the shrinking test for Property 21 is capped at 16×16 grids. Sizes up to 64 are still covered by the other Property 21 test.
- **The specs caught mismatches before and after coding:** the `-0` issue, the generator test-file naming, a design that had fallen behind the code (`Reflect.ownKeys`), and the base64url threshold in the sharing design (written as 37,338 characters; it is actually 37,335).
- **Ownership steering and the hook work together.** Sub-agents never edited A's or B's files. The scope-guard hook doesn't see shell commands, so file deletion (`git rm`) is guarded by the steering instead.
- **Friction:**
  - The task scheduler sometimes queued independent tasks later than needed, so a few tasks were run early by hand.
  - One sub-agent stopped during the core-model final checkpoint. It left nothing behind, and the task was rerun until it passed.
  - `@types/node` isn't installed, so the two test files that read files through `node:fs` use `// @ts-expect-error`.
  - Vitest 5's JSON reporter writes a `.vitest/` folder that isn't in `.gitignore`, so it has to be removed by hand.
  - In PowerShell, `git push` output shows up in red like an error even when the push succeeds.

## Screenshots to take

- The core-model `tasks.md` with 70 of 70 tasks done.
- `npm test` output with 888 tests passing.
- The scope-guard hook blocking an edit to another member's file.
- Several sub-agents running in parallel during task execution.
- PR #7 and PR #8 on GitHub.

## Next

- Waiting for reviews of PR #7 (core-model) and PR #8 (sharing).
- Sharing tasks 6–10 after the review: the format, `encodeState`, `decodeState`, and the final checkpoint.
- Decide hosting with the team, then set up automatic deploys.
- A PR to `ownership.json` for `src/scheduler/` and `src/core/cellState.ts`, once `sendori` replies.
- Make the CI `check` job a merge requirement once PR #6 is merged.