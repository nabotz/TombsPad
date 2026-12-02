# Design Document: Visual Polish

## Overview

Visual polish ships as five small PRs, merged after the UI PR #22 and before the Friday 10:00 WIB freeze. Each PR is visual-only and self-contained, so it can be reverted alone:

1. **PR 1, Note glow.** Retune bloom to fire only above linear luminance 1.0, add a cell flash layer, pulse the critter that played, and glow the particles. Idle scenes show no bloom.
2. **PR 2, Lighting.** A cool hemisphere sky light plus a warm directional key, so the ghost reads white-ish and the pumpkin orange, while no creature reaches the bloom threshold.
3. **PR 3a, Ghost and pumpkin models** redrawn for the top-down camera, facing their heading with a hop on the beat.
4. **PR 3b, Bat and spider models**, same treatment, with glowing eyes and a lighter rim so they stand out from the background.
5. **PR 4, Board decoration (optional).** A frame, ground, tombstones, and fog in the margin outside the board.

The guiding rule is the repo architecture: pure, Node-testable helpers carry the logic worth testing (`noteGlow.ts`, `luminance.ts`, `facing.ts`), and the Three.js objects they feed (`noteFlash.ts`, the pulse inside `CreatureRenderer`, the redrawn models, `boardDecor.ts`) get Node render tests that build the objects without a WebGL context, exactly like the existing `bloom.test.ts`, `lighting.test.ts`, and `models.test.ts`. The look on screen and the frame rate are judged in the browser at each PR's checkpoint.

`State`, `step()`, and the share-link format are untouched. Canvas.ts (A) is read-only: B's code only calls `canvas.getSceneHandles()` and `canvas.onResize`, and B's objects never take raycast hits, because Canvas raycasts only its own cell meshes (`raycaster.intersectObjects(meshGrid)`).

Code examples are TypeScript (the repo's language, strict mode), three 0.187.

## Architecture

All work stays inside B's render and wiring paths. Pure helpers hold the testable logic; Three.js objects and the `startApp` glue consume them.

```
src/render/effects/          [B]
  bloom.ts        EDIT  (PR 1) new DEFAULT_BLOOM
  noteGlow.ts     NEW   (PR 1) pure: palette mirror, targets, noteGlowColor(), cellFlashColor(), glowEnvelope()
  noteFlash.ts    NEW   (PR 1) render: one InstancedMesh cell flash layer with a radial falloff map
  lighting.ts     EDIT  (PR 2) hemisphere + warm key rig
  luminance.ts    NEW   (PR 2) pure: estimateLitColor(), Idle_Limit / contrast helpers
  boardDecor.ts   NEW   (PR 4) render: frame, ground, tombstones, fog (optional)
src/render/creatures/        [B]
  facing.ts            NEW   (PR 3a) pure: directionToAngle(), hopHeight()
  CreatureRenderer.ts  EDIT  (PR 1 pulse; PR 3a heading + hop; updateParticles -> updateEffects)
  particles.ts         EDIT  (PR 1) burst colour from noteGlowColor
  models/ghost.ts, pumpkin.ts   EDIT (PR 3a) top-down redraw
  models/bat.ts, spider.ts      EDIT (PR 3b) top-down redraw, glowing eyes, lighter rim
src/ui/
  startApp.ts     EDIT  (PR 1, PR 4) create + drive the flash and decoration   [B]
tests/render/effects/, tests/render/creatures/   NEW / EDIT per PR              [B]
```

Shared architecture rules this feature follows:

- **One clock.** The flash, pulse, and particles all advance from the per-frame `dt` the existing `startApp` loop already computes. No effect reads `Date`, `Math.random`, or a timer; the only input is `dt`. The audio scheduler (A) remains the only step loop.
- **Pure core stays pure.** The logic worth testing (glow colour, fade envelope, lit-colour estimate, heading, hop) is pure functions in `src/render/`, not touching `src/core/`. They are imported by the render objects.
- **Scene access through A's getters only.** B reads `canvas.getSceneHandles()` and hooks `canvas.onResize`; it never edits `src/render/scene/`. Every B object disables its own raycast, and Canvas only tests its cell meshes, so pointer input is unaffected.
- **Each PR adds or edits only its own files**, so any single PR reverts cleanly and the rest still builds and tests.

## Why bloom only yellow and white today

UnrealBloomPass extracts bloom with a luminance high-pass: `alpha = smoothstep(threshold, threshold + 0.01, luminance)`, where `luminance` uses the Rec.709 weights three generates into the shader, `0.2126 R + 0.7152 G + 0.0722 B`, on **linear** RGB. The pass chain is RenderPass, UnrealBloomPass, OutputPass, and the EffectComposer render targets are `HalfFloatType` (confirmed in `three/examples/jsm/postprocessing/EffectComposer.js` and `UnrealBloomPass.js`, three 0.187), so linear values above 1.0 survive the composer until OutputPass applies the sRGB/tone-mapping conversion. That is what makes an HDR flash (linear luminance well above 1) possible.

Measured linear luminance of each palette colour (sRGB hex converted to linear by THREE.Color):

| idx | colour | hex | linear luminance |
| --- | --- | --- | --- |
| 0 | orange | 0xff6b00 | 0.318 |
| 1 | purple | 0x8b00ff | 0.127 |
| 2 | green | 0x00ff41 | 0.719 |
| 3 | red | 0xff0040 | 0.216 |
| 4 | yellow | 0xffff00 | 0.928 |
| 5 | cyan | 0x00cfff | 0.518 |
| 6 | pink | 0xff69b4 | 0.347 |
| 7 | white | 0xffffff | 1.000 |
| — | unpainted | 0x1a0a2e | 0.006 |

With the current default threshold 0.75, yellow (0.928) and white (1.000) clear it, so those cells bloom while they sit idle, and radius 0.4 spreads a wide grey haze. Raising the threshold to **1.0** drops every static surface below the bloom line: `smoothstep(1.0, 1.01, L) = 0` for all `L <= 1.0`, and white sits exactly at 1.0 (its float32 luminance is exactly 1.0, since `0.2126 + 0.7152 + 0.0722 = 1.0` and each channel is 1.0). So nothing static blooms, and only the HDR flashes, pulses, and particles, which are pushed above 1.0 on purpose, do.

## Components and Interfaces

The components are grouped by the PR that introduces them. Each sub-section gives the module's responsibility and its public API. PR 1 (note glow) is fully specified; PRs 2–4 give the interfaces and the measured targets, with final tuning confirmed at each checkpoint.

## PR 1: Note glow

### Module organization (PR 1)

```
src/render/effects/
  bloom.ts        # EDIT (B) DEFAULT_BLOOM: threshold 1.0, radius 0.3, strength 0.5
  noteGlow.ts     # NEW (B) pure: NOTE_PALETTE, targets, noteGlowColor(), cellFlashColor(), glowEnvelope()
  noteFlash.ts    # NEW (B) render: createNoteFlash(scene, gridSize)
src/render/creatures/
  CreatureRenderer.ts  # EDIT (B) critter pulse; updateParticles -> updateEffects
  particles.ts         # EDIT (B) burst colour from noteGlowColor at PARTICLE_TARGET
src/ui/
  startApp.ts     # EDIT (B) create flash, trigger it, updateEffects + flash.update each frame

tests/render/effects/
  bloom.test.ts   # EDIT new defaults
  noteGlow.test.ts / noteGlow.prop.test.ts   # NEW
  noteFlash.test.ts                          # NEW (Node render test)
tests/render/creatures/
  creatureRenderer.pulse.test.ts             # NEW (Node render test)
  creatureRenderer.update.test.ts            # NEW (Node render test, checkpoint 2 visual lead)
  particles.test.ts                          # NEW or extend (burst colour)
```

### Checkpoint 2 retune

At the PR 1 browser checkpoint the user found the first glow too strong: it glared and looked like a camera flash, where they wanted a warm, soft glow. Four causes were found and changed:

1. The flash added a luminance-1.5 glow on top of its own painted cell, so the pixel on screen was the cell plus 1.5 (about 1.63 for purple up to 2.5 for white), and dark colours needed gains up to 11.8 (purple) and 6.9 (red). Now `cellFlashColor` tops the cell up to `FLASH_TARGET = 1.25`, the same on-screen luminance for every colour.
2. The envelope `(1 - t)²` started at full brightness on the first frame. Now it fades in over `GLOW_ATTACK = 0.06` s before it decays.
3. The quad filled the whole cell evenly, so the whole square blew out. Now it is a 1.3-cell quad with a soft radial falloff map, so the light sits in the cell centre.
4. Bloom strength 0.9 with radius 0.18 made a strong, tight halo. Now 0.5 with radius 0.3.

| setting | first version | checkpoint 2 |
| --- | --- | --- |
| flash peak, on-screen luminance at the cell centre | cell + 1.5 (about 1.63 to 2.5) | 1.25 for every colour (`FLASH_TARGET`) |
| critter pulse peak, emissive luminance | 1.5 | 1.15 (`PULSE_TARGET`) |
| particle colour luminance | 1.5 | 1.2 (`PARTICLE_TARGET`) |
| envelope | `(1 - t)²`, full brightness at age 0 | 0.06 s smoothstep fade-in, then `(1 - u)²` |
| flash / pulse lifetime | 0.3 s / 0.35 s | 0.45 s / 0.45 s |
| flash shape | 1 x 1 quad, flat colour | 1.3 x 1.3 quad, radial falloff map |
| bloom strength / radius / threshold | 0.9 / 0.18 / 1.0 | 0.5 / 0.3 / 1.0 |

`GLOW_TARGET` is gone: every caller passes its own target, so `noteGlowColor` has no default.

### Checkpoint 2: visual lead of one beat

At the same checkpoint the user saw the glow fire first and the critter step onto the cell only afterwards. The cause was the movement timing, not the glow. At each beat boundary the scheduler (A) runs the step and plays its notes, and the step wrapper fires the flash and the pulse for those notes. But `CreatureRenderer.update(state)` only set each model's target to the new state cell, and the frame loop lerped toward it over the next beat. So the critter arrived one full beat after its own sound, flash and pulse.

The fix moves the models one beat ahead of the state. `State`, `step()`, the scheduler and the audio are unchanged.

- `update(state, next?)` sets each critter's current position to its cell in `state` and its target to its cell in `next` (or to its `state` cell when `next` is absent or lacks that id). With one argument a critter stands still on its state cell.
- `startApp` passes `next = step(state).state`. `step` is pure, so this preview is exactly what the scheduler's next step returns unless an edit lands first, and every edit (paint, erase, undo, critter tool, initial load) recomputes it. The preview is only read for positions. It is never pushed to the scheduler and its notes are never fired.
- During the beat from boundary N to N+1 the critter travels from its state cell to the cell step N+1 will give it, and `interpolate(phase)` lands it there exactly at boundary N+1. That step then runs, its note sounds, and the cell flash and critter pulse start on the cell the critter has just reached. Arrival, sound, flash and pulse coincide at the beat boundary.
- Paused: `update(state)`, so critters rest on the cell where their last note played (a small snap back when paused mid-beat), and clicking to remove a critter matches what is on screen. Resume: `update(state, step(state).state)`. The frame loop clears its beat-boundary hold while paused and on the first frame after resuming, so a hold left over from a paused beat cannot park a critter on its next cell before that cell's note.
- Before audio starts, `getBeatPhase()` is 0, so critters show their state cells. A critter placed mid-beat starts travelling at once and appears part of the way toward its next cell. Tempo and scale changes need no position update.
- PR 3a (heading): during a beat the model travels toward its cell in `next`, so the heading it faces should come from that move (the direction in `next`, which already includes a bounce at the edge), not from the direction in `state`.

### Decided design (settled at checkpoint 2)

1. **Bloom threshold 1.0.** `DEFAULT_BLOOM = { strength: 0.5, radius: 0.3, threshold: 1.0 }`. The threshold keeps every static surface out of the bloom. Strength and radius are the checkpoint 2 retune: the first 0.9 / 0.18 (radius from the original 0.15–0.20 band) gave a strong, tight halo that read as glare, and 0.5 / 0.3 gives a dimmer halo that spreads softly around the cell. The pass order and the `setOptions` validation (threshold in [0, 1]) are unchanged.

2. **Equal on-screen brightness for every colour.** The flash quad blends additively over its own painted cell, so the pixel on screen is the cell plus the flash. `cellFlashColor(colorIndex, FLASH_TARGET)` returns only the part that brings the cell to `FLASH_TARGET = 1.25`: `noteGlowColor(i, target) - palette(i)`, which is the palette colour times `target / L_palette - 1`. That only scales the palette colour, so the hue is kept, and at the envelope peak the cell centre (falloff map 1.0) has linear luminance 1.25 for all eight colours (measured error at most 2.2e-16). 1.25 is 0.25 over the threshold, so the flash blooms softly and only near the cell centre. Measured at the cell centre over `FLASH_LIFETIME = 0.45` s:

   | idx | colour | cell L | flash linear RGB (additive) | centre at peak, on screen | above 1.0 (of 450 ms) | centre hue off by > 10° |
   | --- | --- | --- | --- | --- | --- | --- |
   | 0 | orange | 0.318 | 2.934, 0.431, 0.000 | 0xffc800 | 77 ms | 191 ms |
   | 1 | purple | 0.127 | 2.281, 0.000, 8.836 | 0xff00ff | 65 ms | 322 ms |
   | 2 | green | 0.719 | 0.000, 0.738, 0.039 | 0x00ff55 | 135 ms | 0 ms |
   | 3 | red | 0.216 | 4.779, 0.000, 0.245 | 0xff0094 | 70 ms | 183 ms |
   | 4 | yellow | 0.928 | 0.347, 0.347, 0.000 | 0xffff00 | 247 ms | 0 ms |
   | 5 | cyan | 0.518 | 0.000, 0.880, 1.411 | 0x00ffff | 97 ms | 187 ms |
   | 6 | pink | 0.347 | 2.607, 0.368, 1.190 | 0xffbdff | 79 ms | 275 ms |
   | 7 | white | 1.000 | 0.250, 0.250, 0.250 | 0xffffff | 450 ms (365 ms above 1.01) | 0 ms |

   "Centre at peak, on screen" is the cell plus the flash, converted to sRGB and clamped per channel, as OutputPass does under the renderer's default NoToneMapping. "Above 1.0" is how long the centre pixel stays over the bloom threshold. White sits at exactly 1.0, so any flash lifts it over, but its bloom weight `smoothstep(1.0, 1.01, L)` is full only for 365 ms. Equal luminance does not stop channel clipping: purple's blue and red's red are already 1.0, so brightening them clamps that channel and moves the hue at the very centre toward magenta (purple), pink (red), yellow-orange (orange), and lighter (cyan, pink). The falloff map keeps this to the inner spot of the cell, and the hue comes back as the flash decays.

3. **Glow colour helpers (pure).** `noteGlowColor(colorIndex, targetLuminance)` scales a palette colour to a target, for glow drawn on its own rather than over the cell: the critter pulse at `PULSE_TARGET = 1.15` (lower than the flash because the scene lights add the diffuse colour on top of the emissive) and the particles at `PARTICLE_TARGET = 1.2`. `cellFlashColor(colorIndex, targetLuminance)` gives the additive top-up for the flash, and returns black if the target is at or below the cell's own luminance. Both live in `noteGlow.ts` with the palette mirror, the targets, and the envelope, so all effects share one source of colour. Neither has a default target.

4. **Attack-decay envelope.** `glowEnvelope(age, lifetime, attack = GLOW_ATTACK)` fades in with a smoothstep over `GLOW_ATTACK = 0.06` s (about 4 frames at 60 fps), so a glow swells in instead of starting at full brightness on its first frame. It then decays as `(1 - u)²` to 0 at the lifetime. Measured over 0.45 s: 0 s gives 0, 0.03 s gives 0.5, 0.06 s gives 1, 0.15 s gives 0.592, 0.3 s gives 0.148, and 0.45 s gives 0. With attack 0 it is exactly the first version's `(1 - age / lifetime)²`.

5. **Cell flash layer.** `noteFlash.ts` owns one `THREE.InstancedMesh` of flat 1.3 x 1.3 quads (`FLASH_QUAD_SIZE`), one instance per possible simultaneous flash (`MAX_CRITTERS` = 64), recycled oldest-first. Each quad carries the Flash_Falloff_Map, a 65 x 65 DataTexture built in code from `(1 - smoothstep(0, 1, r))²`, and the additive output is instance colour x map. The centre texel is 1.0, so the cell centre still reaches `FLASH_TARGET`. The map is 0.0196 at the middle of a cell edge and 0 at the quad edge, so the light sits in the centre and only a faint rim spills onto the neighbours. Only the inner part of the spot crosses the bloom threshold, which is intended. Additive blending, `depthWrite` false, a quad at y = 0.005 just above the cell plane. The fade scales the instance colour by the envelope; additive blending makes colour scaling behave like opacity, so the whole layer stays one draw call. `update(dt)` is the only clock.

6. **Critter pulse.** `CreatureRenderer` blends the pulsing critter's MeshStandardMaterial emissive from its stored base to `noteGlowColor(colorIndex, PULSE_TARGET)` by the envelope over `PULSE_LIFETIME = 0.45` s (the same as the flash, so a critter and its cell fade together), then restores the exact base. A renamed per-frame method `updateEffects(dt)` (was `updateParticles`) drives it.

7. **Glowing particles.** `particles.ts` colours each burst with `noteGlowColor(index, PARTICLE_TARGET)` instead of the flat palette colour, so fresh particles clear the threshold.

### 1. Glow colour and envelope (`src/render/effects/noteGlow.ts`, pure)

**Responsibility:** Mirror the palette, hold the glow targets, turn a palette index into an HDR glow colour or an additive cell flash colour, and provide the shared fade shape.

```typescript
import * as THREE from 'three';
import { COLOR_COUNT } from '../../core/model/index.js';

export const FLASH_TARGET = 1.25;     // cell + flash at the centre of a flashed cell, at the peak
export const PULSE_TARGET = 1.15;     // critter emissive at the peak (the lights add diffuse on top)
export const PARTICLE_TARGET = 1.2;   // fresh particle colour
export const GLOW_ATTACK = 0.06;      // fade-in, s
export const FLASH_LIFETIME = 0.45;   // s

/** sRGB palette, index 0..7. Mirrors COLOR_PALETTE in Canvas.ts (A), which keeps it private. */
export const NOTE_PALETTE: readonly number[] = Object.freeze([
  0xff6b00, 0x8b00ff, 0x00ff41, 0xff0040, 0xffff00, 0x00cfff, 0xff69b4, 0xffffff,
]);

/** Rec.709 linear luminance, the same weights UnrealBloomPass's high-pass uses. */
export function linearLuminance(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Shared checks: RangeError naming the caller on a bad index or a non-finite / <= 0 target. */
function checkedPaletteColor(caller: string, colorIndex: number, target: number): THREE.Color;

/** Palette colour scaled to targetLuminance (hue kept). Used for the pulse and the particles. */
export function noteGlowColor(colorIndex: number, targetLuminance: number): THREE.Color {
  const base = checkedPaletteColor('noteGlowColor', colorIndex, targetLuminance);
  return base.multiplyScalar(targetLuminance / linearLuminance(base));
}

/**
 * Additive part that brings a cell painted with colorIndex to targetLuminance:
 * noteGlowColor(i, target) - palette(i) = palette(i) * (target / L - 1). Black if target <= L.
 */
export function cellFlashColor(colorIndex: number, targetLuminance: number): THREE.Color {
  const cell = checkedPaletteColor('cellFlashColor', colorIndex, targetLuminance);
  const cellLuminance = linearLuminance(cell);
  if (targetLuminance <= cellLuminance) return new THREE.Color(0, 0, 0);
  return cell.multiplyScalar(targetLuminance / cellLuminance - 1);
}

/** Attack-decay weight in [0, 1]: smoothstep fade-in over attack, then (1 - u)^2 to 0 at lifetime. */
export function glowEnvelope(age: number, lifetime: number, attack: number = GLOW_ATTACK): number {
  if (!Number.isFinite(age) || !Number.isFinite(lifetime) || !Number.isFinite(attack)) return 0;
  if (lifetime <= 0 || age >= lifetime) return 0;
  const rise = Math.min(Math.max(attack, 0), lifetime);
  if (age <= 0) return rise > 0 ? 0 : 1; // attack 0 keeps the original weight 1 at age 0
  if (age < rise) {
    const s = age / rise;
    return s * s * (3 - 2 * s);
  }
  const k = 1 - (age - rise) / (lifetime - rise); // age < lifetime, so rise < lifetime
  return k * k;
}
```

Every palette colour has linear luminance in (0, 1], so the gain is always a finite positive number; white's gain is exactly `targetLuminance`. Because `cellFlashColor` is the palette colour times one factor, the cell plus the flash is the palette colour times `target / L`, which has luminance `target` whatever the colour. With attack 0, `glowEnvelope` computes `1 - (age - 0) / (lifetime - 0)`, the same floating-point result as the first version's `1 - age / lifetime`.

### 2. Cell flash layer (`src/render/effects/noteFlash.ts`, render, Node-tested)

**Responsibility:** Draw and fade one soft coloured spot per recently played cell, in one draw call, off the raycast path.

```typescript
import type { NoteEvent } from '../../core/model/index.js';

export const FLASH_QUAD_SIZE = 1.3;     // quad side in world units (a cell is 1)
export const FLASH_FALLOFF_SIZE = 65;   // falloff map side in texels (odd: one texel on the centre)

export interface NoteFlash {
  /** Start a flash on cell (note.x, note.y) in the note's flash colour. Ignores a bad note. */
  trigger(note: NoteEvent): void;
  /** Advance every active flash by dt seconds. The only clock. Ignores non-finite / <= 0 dt. */
  update(dt: number): void;
  /** Remove the mesh from the scene and free its geometry, material and falloff texture. */
  dispose(): void;
}

export function createNoteFlash(
  scene: THREE.Scene,
  gridSize: { width: number; height: number },
): NoteFlash;
```

**Construction.**
- A falloff map built once in code: a 65 x 65 `THREE.DataTexture` (`RGBAFormat`, `UnsignedByteType`) whose RGB is `round(255 * (1 - smoothstep(0, 1, r))²)` and whose alpha is 255. r is the texel centre's distance from the quad centre, normalised so the middle of a quad edge is 1, and the value is 0 for `r >= 1`. The size is odd, so texel (32, 32) sits exactly on UV 0.5 and holds 255 (1.0). The edge texels are 0, and the texel at the middle of a cell edge (r = 0.769) is 0.0196. `colorSpace = NoColorSpace`, so the data is uploaded as RGBA8 and sampled as is (an sRGB map would be decoded and bend the curve). `magFilter` and `minFilter` are `LinearFilter`, because DataTexture defaults to `NearestFilter`, and `generateMipmaps = false`. Alpha is 1, so under additive blending (`SRC_ALPHA, ONE`) the quad adds exactly instance colour x map.
- One `THREE.PlaneGeometry(1.3, 1.3)` rotated flat (rotate -PI/2 on X, matching the cells), and one `THREE.MeshBasicMaterial({ color: 0xffffff, map: falloff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true })`, wrapped in a `THREE.InstancedMesh(geometry, material, MAX_CRITTERS)` with per-instance colour.
- `mesh.instanceMatrix.setUsage(THREE.DynamicDraw)`, `mesh.frustumCulled = false` (the grid is always on screen; this is one draw call and avoids a stale bounding-sphere cull), and **`mesh.raycast = () => {}`** so a ray never hits it. The brief notes Canvas only tests its own cell meshes, but disabling raycast on the layer makes that independent of how the scene is traversed.
- All instances start with a zero-scale matrix and black colour; `mesh.visible = false`. `mesh.renderOrder` is set above the cells so the additive quad draws over its cell.

**State.** A fixed array of `MAX_CRITTERS` slots `{ active, age, glow: THREE.Color }` plus a `next` cursor for oldest-first recycling and an `activeCount`, and a table `flashColors` of `cellFlashColor(i, FLASH_TARGET)` for each palette index, built once.

**`trigger(note)`.**
```
reject if note.colorIndex not in 0..COLOR_COUNT-1, or (x,y) outside the grid
slot = slots[next]; next = (next + 1) % MAX_CRITTERS
if not slot.active: activeCount += 1          // else we are reusing the oldest, count unchanged
slot.active = true; slot.age = 0
slot.glow = flashColors[note.colorIndex]      // cellFlashColor(i, FLASH_TARGET), built once per index
write instance matrix: translate to cell centre, y = 0.005
write instance colour = slot.glow * glowEnvelope(0, FLASH_LIFETIME)   // 0 with the fade-in: black
mesh.visible = true
```
The cell centre matches Canvas and the renderer: `x_world = x - width/2 + 0.5`, `z_world = y - height/2 + 0.5` (for the default 16×16, `x - 7.5`).

**`update(dt)`.**
```
ignore if dt not finite or dt <= 0
for each active slot:
  slot.age += dt
  if slot.age >= FLASH_LIFETIME:
     slot.active = false; activeCount -= 1
     instance colour = black; instance matrix = zero scale
  else:
     w = glowEnvelope(slot.age, FLASH_LIFETIME)
     instance colour = slot.glow * w
mark instanceColor / instanceMatrix needsUpdate
mesh.visible = activeCount > 0
```
No `Date.now`, no `Math.random`, no timers: a given `trigger` + `update(dt)` sequence is fully determined, which the determinism property checks.

`FLASH_LIFETIME` is 0.45 s and `glowEnvelope` uses its default attack, `GLOW_ATTACK` (0.06 s).

**`dispose`** removes the mesh, disposes the shared geometry, material, and falloff texture, and flips a `disposed` flag so later `trigger`/`update`/`dispose` calls are no-ops.

### 3. Critter pulse (`src/render/creatures/CreatureRenderer.ts`, render, Node-tested)

The renderer records each model's base emissive once and runs the pulse from a renamed per-frame method.

```typescript
interface MaterialBase {
  material: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;   // material.emissive.clone() at model creation
  baseIntensity: number;       // material.emissiveIntensity at model creation
}

interface CritterMesh {
  group: THREE.Group;
  targetPosition: THREE.Vector3;
  currentPosition: THREE.Vector3;
  critter: Critter;
  materials: MaterialBase[];   // every MeshStandardMaterial in the model
  pulseAge: number | null;     // null = not pulsing
  pulseGlow: THREE.Color;      // current glow colour
}
```

- **On model creation** (inside `update(state)` when a critter first appears): walk the group, collect every `MeshStandardMaterial`, and store `baseEmissive` / `baseIntensity`. The ghost body, for example, keeps its base emissive 0x404040 @ 0.2.
- **`triggerNoteEffect(note)`:** look up the mesh by `note.critterId`. If none, skip (and still fire the particle burst as today). Otherwise set `pulseAge = 0`, `pulseGlow = noteGlowColor(note.colorIndex, PULSE_TARGET)`, and apply the blend below at `w = glowEnvelope(0, PULSE_LIFETIME)`. With the fade-in that weight is 0, so the critter shows its rest emissive and the glow swells in over the next frames. A re-trigger just resets `pulseAge` to 0 with the new colour.
- **`updateEffects(dt)`** (replaces `updateParticles(dt)`): advance the particle system (unchanged), then for each pulsing mesh:
  ```
  pulseAge += dt
  if pulseAge >= PULSE_LIFETIME (0.45):
     restore each material.emissive = baseEmissive, emissiveIntensity = baseIntensity
     pulseAge = null
  else:
     w = glowEnvelope(pulseAge, PULSE_LIFETIME)       // default attack GLOW_ATTACK
     applyPulseWeight(mesh, w)
  ```
  where `applyPulseWeight` sets, for each material, `emissive = lerp(baseEmissiveColor, pulseGlow, w)` and `emissiveIntensity = 1`, with `baseEmissiveColor = baseEmissive * baseIntensity` (the emissive contribution at rest). So the blend shows exactly the stored rest state at `w = 0`. `updateEffects` ignores a non-finite or non-positive dt.
- **Removal:** `update(state)` already drops meshes whose id vanished; the pulse state lives on the mesh, so it is discarded with it.

`startApp` is the only caller of the old `updateParticles`; it switches to `updateEffects`. No other file references it (checked).

### 4. Glowing particles (`src/render/creatures/particles.ts`, render, Node-tested)

`trigger(position, colorIndex, critterType)` replaces its flat `new THREE.Color(NOTE_COLORS[color])` with `noteGlowColor(colorIndex, PARTICLE_TARGET)` (linear luminance 1.2), importing `noteGlowColor` / `PARTICLE_TARGET` from `../effects/noteGlow.js`. This removes the second palette mirror (`NOTE_COLORS`) in favour of the one in `noteGlow.ts`. A burst whose `colorIndex` is out of range spawns nothing (the helper would throw, so `trigger` guards the index first and returns). The additive shader already multiplies `vColor.rgb * vColor.a`, so the brighter HDR colour blooms without other changes.

### 5. Wiring (`src/ui/startApp.ts`, browser-checked)

```typescript
const flash = createNoteFlash(scene, { width: state.grid.width, height: state.grid.height });

// inside the step wrapper (not paused), where notes are handled today. The models lead by one
// beat (see "Checkpoint 2: visual lead of one beat"), so every critter stands on the cell whose
// note fires here and heads for the next one:
state = result.state;
creatures.update(state, step(state).state); // preview for positions only
for (const note of result.notes) {
  creatures.triggerNoteEffect(note);
  flash.trigger(note);
}

// inside the frame loop, replacing updateParticles:
const clamped = Math.min(dt, MAX_FRAME_DT);
creatures.interpolate(pausable.isPaused() || holding ? 1 : phase);
creatures.updateEffects(clamped);
flash.update(clamped);
bloom.render();
```

The per-frame updates run whether paused or not, so a flash or pulse in flight when the user hits pause still fades out (the step wrapper already stops producing new notes while paused). `startApp` has no teardown today; if one is added, it calls `flash.dispose()` and `creatures.dispose()`.

## PR 2: Lighting

### Module organization (PR 2)

```
src/render/effects/
  lighting.ts     # EDIT (B) hemisphere + warm key; new DEFAULT_LIGHTING
  luminance.ts    # NEW (B) pure: estimateLitColor(), the shared Idle_Limit check
tests/render/effects/
  lighting.test.ts     # EDIT structure, white-ish / hue / contrast / idle bound
  luminance.test.ts / luminance.prop.test.ts   # NEW
```

### Problem

The cell grid uses `MeshBasicMaterial`, so the lights only touch the `MeshStandardMaterial` creatures. Under the critters-spec rig (ambient 0x402010 @ 0.3, key 0xff9944 @ 0.6) the measured lit bodies are ghost 0x76533f (brownish) and pumpkin 0x701900 (near-black), with bat and spider effectively invisible (contrast ~1.05 against 0x0d0d1a). The goal: ghost white-ish, pumpkin orange, a cool-moonlight-plus-warm-accent mood, and no creature reaching the bloom threshold (ties back to PR 1).

### Lit estimate (`src/render/effects/luminance.ts`, pure)

A small Lambert model, enough to choose light colours and to prove nothing blooms, without a GPU. For a MeshStandardMaterial with albedo `a` (linear), emissive `e` (linear) and intensity `ei`, under a set of lights, the outgoing linear colour for a surface normal `n` is:

```
HemisphereLight(sky, ground, I):  a * mix(ground, sky, 0.5 + 0.5 * n·up) * I / PI
AmbientLight(c, I):               a * c * I / PI
DirectionalLight(c, I at dir d):  a * c * I * max(0, n·d) / PI
plus emissive:                    e * ei
```

Every light term is divided by PI. three 0.187 applies `BRDF_Lambert(diffuseColor) = RECIPROCAL_PI * diffuseColor` (`shaders/ShaderChunk/common.glsl.js:103`) to the directional key in `RE_Direct_Physical` (`lights_physical_pars_fragment.glsl.js:618`) and to the summed ambient and hemisphere irradiance in `RE_IndirectDiffuse_Physical` (`lights_physical_pars_fragment.glsl.js:651`). An earlier version of this block left `/ PI` off the ambient and hemisphere terms. `luminance.ts` and the measured numbers below always divided every term by PI.

```typescript
export interface LightSample { /* discriminated union mirroring the rig's lights */ }

/** Outgoing linear colour for a given normal. */
export function estimateLitColor(
  material: { color: number; emissive?: number; emissiveIntensity?: number },
  lights: LightSample[],
  normal: { x: number; y: number; z: number },
): THREE.Color;

/** Upper bound of estimateLitColor over all unit normals (each light at its most favourable). */
export function estimateLitUpperBound(
  material: { color: number; emissive?: number; emissiveIntensity?: number },
  lights: LightSample[],
): THREE.Color;

export const IDLE_LIMIT = 0.9;           // 10% headroom below the 1.0 bloom threshold
export const BACKGROUND = 0x0d0d1a;

export function wcagContrast(a: THREE.Color, b: THREE.Color): number; // (L1+0.05)/(L2+0.05)
export function isWhiteIsh(c: THREE.Color): boolean;                  // max/min <= 1.25 and L >= 0.35
export function srgbHueDegrees(c: THREE.Color): number;
```

The model leaves out the specular lobe, so the `IDLE_LIMIT` keeps a 10% margin below 1.0 to absorb it. The key light's `n·d` uses the key direction from its position to the origin; `estimateLitUpperBound` takes each light at its most favourable normal (`n·d = 1` for the directional, the sky colour for the hemisphere), which is a true upper bound used for the "nothing blooms" guard.

### New lighting rig (`src/render/effects/lighting.ts`)

```typescript
export const DEFAULT_LIGHTING = Object.freeze({
  skyColor: 0x9aa8d8,      // cool moonlight
  groundColor: 0x201a2a,   // dim warm-violet bounce
  hemiIntensity: 2.6,
  keyColor: 0xffa060,      // warm accent
  keyIntensity: 1.2,
  keyPosition: { x: 5, y: 10, z: 5 },
});
```

`setupLighting(scene, options?)` adds a `THREE.HemisphereLight(skyColor, groundColor, hemiIntensity)` and a `THREE.DirectionalLight(keyColor, keyIntensity)` at `keyPosition` aimed at the origin. It keeps the existing shape: validate every option first (RangeError naming the bad option, nothing added on failure), return `{ hemisphere, key, dispose() }`, and `dispose()` removes and disposes every light.

### Checkpoint 4: measured lit colours

Measured at the PR 2 checkpoint (task 4) with a throwaway Vitest file, deleted afterwards, the way the critters spec measured its lighting. Each of the four models was built with `createCreatureModel`, and every MeshStandardMaterial was run through `luminance.ts` under the lights `setupLighting` adds with `DEFAULT_LIGHTING`. The ghost was measured a second time after `animate(0, 1)`, which raises its body `emissiveIntensity` from 0.2 to the beat-peak value 0.8 (`0.2 + beatProgress * 0.6` in `ghost.ts`). "Lit sRGB" and "linear L" are `estimateLitColor` at the normal facing the camera, `n = +y`, where the hemisphere gives the full sky colour and the key gives `n·d = 0.8165`. "Upper-bound L" is `estimateLitUpperBound`, which must stay below `IDLE_LIMIT` 0.9. Contrast is WCAG against the background 0x0d0d1a.

| material | albedo | emissive @ intensity | lit sRGB | linear L | upper-bound L | contrast | white-ish | hue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ghost body, rest | 0xf0f0f0 | 0x404040 @ 0.2 | 0xbea7c2 | 0.426 | 0.455 | 8.74 | yes (max/min 1.157) | 291.7° |
| ghost body, beat peak (superseded, see below) | 0xf0f0f0 | 0x404040 @ 0.8 | 0xc3adc7 | 0.457 | 0.486 | 9.30 | yes (max/min 1.146) | 291.7° |
| ghost eyes | 0x101010 | none | 0x0a070a | 0.002 | 0.003 | 1.04 | no | 291.1° |
| pumpkin body | 0xff7a18 | none | 0xc85211 | 0.184 | 0.202 | 4.29 | no | 21.3° |
| pumpkin stem | 0x2f7d32 | none | 0x235426 | 0.069 | 0.073 | 2.18 | no | 124.0° |
| pumpkin eyes and mouth | 0x15100c | none | 0x0e0707 | 0.003 | 0.003 | 1.03 | no | 0.7° |
| bat body | 0x2b2b33 | none | 0x1f1a27 | 0.012 | 0.013 | 1.14 | no | 264.8° |
| bat wings | 0x1b1b22 | none | 0x130f19 | 0.005 | 0.006 | 1.02 | no | 262.3° |
| spider body | 0x0f0f12 | none | 0x09070c | 0.002 | 0.002 | 1.04 | no | 266.8° |
| spider legs | 0x1c1c22 | none | 0x131019 | 0.006 | 0.006 | 1.02 | no | 264.6° |

**Superseded by the task 5.6 ghost redraw:** the ghost's beat-synced emissive ramp (`0.2 + 0.6 × beat`) is gone, so the "beat peak" row and every beat-peak figure in this section no longer apply; the ghost body now stays at 0x404040 @ 0.2 and only the note pulse raises it (new numbers in "Checkpoint 6: measured ghost and pumpkin materials").

Requirement 8 targets, all met:

- 8.2: the ghost body is White_Ish at rest (max/min 1.157, L 0.426) and at the beat peak (1.146, L 0.457).
- 8.3: the pumpkin body hue is 21.3°, inside 15–45°.
- 8.4: ghost body contrast is 8.74 at rest and 9.30 at the peak, and pumpkin body contrast is 4.29. All are at or above 3:1. The ghost body is transparent (opacity 0.85), which the estimate ignores. Blended 0.85 over the background it is still 0xb19cb4 at rest (contrast 7.58) and 0xb5a1b9 at the peak (8.06).
- 8.5 and Property 8: the highest upper bound is the ghost body at the beat peak, 0.486, below `IDLE_LIMIT` 0.9. The cells use unlit MeshBasicMaterial, so their bound is the palette luminance itself: the highest is white at 1.000, then yellow at 0.928, and the unpainted colour is 0.006. All are at most 1.0.

Before and after, the four bodies at `n = +y`. "Before" is the rig on `origin/main` (5c2cbc2): ambient 0x402010 @ 0.3 and key 0xff9944 @ 0.6 at (5, 10, 5). The models are the same on main and on this branch.

| body | before lit sRGB | before contrast | after lit sRGB | after contrast |
| --- | --- | --- | --- | --- |
| ghost, rest | 0x6c4225 | 2.25 | 0xbea7c2 | 8.74 |
| ghost, beat peak | 0x76533f | 2.81 | 0xc3adc7 | 9.30 |
| pumpkin | 0x701900 | 1.68 | 0xc85211 | 4.29 |
| bat | 0x0d0401 | 1.05 | 0x1f1a27 | 1.14 |
| spider | 0x030100 | 1.08 | 0x09070c | 1.04 |

Bat (0x2b2b33) and spider (0x0f0f12) stay near the background under this rig as expected: their albedo is the limit, not the light, as the `lighting.ts` comment on main recorded. The spider body was a silhouette darker than the background before and is now about as bright as the background, so its contrast falls from 1.08 to 1.04. PR 3b fixes both with glowing eyes and a lighter rim, not with more light.

The PR 2 numbers above are final for this rig (`DEFAULT_LIGHTING` sky 0x9aa8d8, ground 0x201a2a, hemi 2.6, key 0xffa060 @ 1.2 at (5, 10, 5)).

## PR 3a and PR 3b: Top-down creature models

### Module organization (PR 3)

```
src/render/creatures/
  facing.ts                 # NEW (B) pure: directionToAngle(), hopHeight()
  models/ghost.ts           # EDIT (3a) blob + wavy tail, top-face eyes
  models/pumpkin.ts         # EDIT (3a) ribbed disc + stem + carved top face
  models/bat.ts             # EDIT (3b) spread flapping wings, glowing eyes, lighter rim
  models/spider.ts          # EDIT (3b) 8 twitching legs, glowing eyes, lighter rim
  CreatureRenderer.ts       # EDIT (3a) apply heading + hop; models animate children only
tests/render/creatures/
  facing.test.ts / facing.prop.test.ts   # NEW (3a)
  models.test.ts                         # EDIT (3a, 3b) keep footprint/arity; add rim contrast
  creatureRenderer.facing.test.ts        # NEW (3a) heading + hop applied
```

### The camera

Canvas uses an `OrthographicCamera` at `(0, 10, 0)` looking straight down, `up = (0, 0, -1)` (A's, fixed). The current models put their faces on the +z side, so from above the pumpkin and ghost read as plain balls and the bat as a dark bar. The redesign moves the silhouette and features onto the top face.

### Heading and hop (`src/render/creatures/facing.ts`, pure)

```typescript
import type { Direction } from '../../core/model/index.js';

export const HOP_AMPLITUDE = 0.08;

/**
 * rotation.y that turns the model's forward axis +z onto the direction's grid step on XZ:
 * up -> -z, down -> +z, left -> -x, right -> +x. (Grid up is y-1, drawn at -z.)
 */
export function directionToAngle(direction: Direction): number {
  switch (direction) {
    case 'down':  return 0;            // +z
    case 'up':    return Math.PI;      // -z
    case 'left':  return -Math.PI / 2; // -x
    case 'right': return Math.PI / 2;  // +x
  }
}

/** Small hop: 0 at the beat ends, peak HOP_AMPLITUDE mid-beat. 0 for input outside [0,1]. */
export function hopHeight(beatProgress: number): number {
  if (!Number.isFinite(beatProgress) || beatProgress < 0 || beatProgress > 1) return 0;
  return HOP_AMPLITUDE * Math.sin(Math.PI * beatProgress);
}
```

The renderer owns the group transform: `update(state)` sets `group.rotation.y = directionToAngle(critter.direction)`, and `interpolate(beatProgress)` adds `group.position.y = hopHeight(beatProgress)` on top of the lerp. The models' `userData.animate(time, beatProgress)` only move their **children** (wings, legs, body wobble, eye glow), never the group's position or rotation, so heading and hop stay the renderer's job. This keeps the existing footprint test honest (the group sits at the cell; children stay within budget) and is checked by a property that calls `animate` over many frames and asserts the group transform is untouched.

### Model redesign

Each model keeps `name`, the two-arg `userData.animate(time, beatProgress)`, the `<= 0.85` footprint on X and Z, and `y >= 0` across animated frames (the existing `models.test.ts` guards, kept green). Forward is +z so the heading helper points the features the way the critter walks.

- **Ghost (3a):** a rounded blob (flattened sphere) with a wavy tail of two or three small trailing spheres toward -z; two eyes on the top face (+y) with a faint emissive. Body keeps a low emissive so the pulse has something to lift.
- **Pumpkin (3a):** a ribbed disc (flattened sphere with a few vertical ridges or a low-segment lathe) read from above, a short green stem at the centre top, and carved eyes and mouth as dark insets on the top face. Orange body (lit to orange by PR 2).
- **Bat (3b):** a small body with two wings spread on the XZ plane that flap by rotating about their root over `time`; glowing eyes on top; a lighter rim (a thin emissive edge or wing trim) so the near-black body reads against the background.
- **Spider (3b):** a round body with eight legs spread on XZ that twitch over `time`; glowing eyes; a lighter rim on the body.

**Eyes and rim.** Eyes use a MeshStandardMaterial with a faint emissive whose `estimateLitUpperBound` luminance stays below `IDLE_LIMIT`, so they do not bloom while idle, and the PR 1 pulse lifts them with the rest of the body (the pulse walks every MeshStandardMaterial). The bat and spider rim uses an emissive colour whose own WCAG contrast against 0x0d0d1a is at least 3:1, which is what makes those two readable; measured at the PR 3b checkpoint and asserted in `models.test.ts`.

### Checkpoint 6: measured ghost and pumpkin materials

The materials of the 5.6 ghost and 5.7 pumpkin redraws, measured the same way as checkpoint 4 (`luminance.ts` under `DEFAULT_LIGHTING`, lit colour at `n = +y`, upper bound over all normals, which must stay below `IDLE_LIMIT` 0.9). The ghost's `animate` no longer writes any material. The pumpkin's `animate` flickers the glow's `emissiveIntensity` by ±8% around 0.45 (0.414 to 0.486). The skin (bound 0.202) and stem (0.073) are unchanged from checkpoint 4.

| material | albedo | emissive @ intensity | lit sRGB | upper-bound L | source |
| --- | --- | --- | --- | --- | --- |
| ghost body | 0xf0f0f0 | 0x404040 @ 0.2, constant | 0xbea7c2 | 0.4548 | 5.6 agent; re-measured at checkpoint 6 |
| ghost eyes | 0x101010 | 0x3048c0 @ 0.3 | 0x1c2870 | 0.0298 | 5.6 agent; re-measured at checkpoint 6 |
| pumpkin glow | 0x2a1206 | 0xffb040 @ 0.45 ±8% | 0xb77d2c | 0.249 to 0.261 | 5.7 agent, over its sampled frames |
| pumpkin glow, full flicker | 0x2a1206 | 0xffb040 @ 0.414 to 0.486 | 0xaf7629 to 0xbb7f2d (0xb57b2b at 0.45) | 0.223 to 0.261 (0.242 at 0.45) | checkpoint 6, 20,000 `animate` frames |
| pumpkin carving | 0x1a0d05 | none | 0x120603 | 0.003 | checkpoint 6 (replaces the old eyes-and-mouth 0x15100c) |

The 5.7 lower bound 0.249 matches an intensity of about 0.463, so its frames did not reach the flicker minimum; the upper end 0.261 agrees. Every bound is far below `IDLE_LIMIT`, so neither model blooms while idle (Property 8 holds for the redrawn materials).

### Checkpoint 8: bat and spider

Measured at the PR 3b checkpoint (task 8) on the combined 7.1 + 7.2 tree with a throwaway Vitest file, deleted afterwards, the same way as checkpoints 4 and 6: `luminance.ts` under `DEFAULT_LIGHTING`, lit colour at `n = +y`, upper bound over all normals (must stay below `IDLE_LIMIT` 0.9), WCAG contrast against 0x0d0d1a. "Emissive contrast" is the emissive colour times its intensity on its own, the Requirement 10.6 check. Neither model's `animate` writes a material, so these are the values in every frame.

| model | material (meshes) | albedo | emissive @ intensity | lit sRGB | contrast | emissive contrast | upper-bound L |
| --- | --- | --- | --- | --- | --- | --- | --- |
| bat | fur (body + head) | 0x2e2430 | none | 0x221524 | 1.10 | – | 0.0109 |
| bat | membrane (2 wings) | 0x3a3048 | none | 0x2b1e38 | 1.23 | – | 0.0184 |
| bat | bones (2 wings) | 0x4a4060 | 0x504070 @ 0.35 | 0x4a3864 | 1.88 | 1.34 | 0.0543 |
| bat | rim (2 wing rims + ears) | 0x6a6088 | 0x9080b8 @ 0.55 | 0x8672ac | 4.61 | 3.42 | 0.2057 |
| bat | eyes | 0x3a0808 | 0xff2a2a @ 0.9 | 0xf62929 | 4.84 | 4.73 | 0.2145 |
| spider | body (cephalothorax, abdomen, 8 leg segments) | 0x15121c | none | 0x0e0914 | 1.02 | – | 0.0035 |
| spider | rim (abdomen ring + 8 leg strips) | 0x4a4460 | 0x8a82b2 @ 1 | 0x9389be | 6.01 | 5.43 | 0.2794 |
| spider | hourglass marking | 0x2a2538 | 0x463c64 @ 1 | 0x4d416c | 2.11 | 1.92 | 0.0656 |
| spider | eyes (8, merged) | 0x0b1f10 | 0x39ff6a @ 0.7 | 0x31db5b | 10.44 | 10.35 | 0.5192 |

Both rims clear 3:1 on emissive alone (bat 3.42, spider 5.43). The highest idle bound per model over a 20,000-frame `animate` sweep is ghost 0.4548 (body), pumpkin 0.2613 (glow), bat 0.2145 (eyes), spider 0.5192 (eyes), all below 0.9. The same sweep (`Box3.setFromObject`, as in `models.test.ts`) gives max X / Z / min y of ghost 0.551 / 0.807 / 0.095, pumpkin 0.800 / 0.800 / -4.2e-9 (float32 noise on the skin's bottom pole, which sits on y = 0), bat 0.820 / 0.352 / 0.188, spider 0.772 / 0.792 / 0.017. Property 7 held for all four: with the group at (1, 2, 3) and `rotation.y` 0.7, 50 `animate` calls left position, rotation, quaternion and scale unchanged.

Meshes and triangles. Every mesh has one material, so one mesh is one draw call.

| model | meshes | triangles per model | 16 critters: draw calls | 16 critters: triangles |
| --- | --- | --- | --- | --- |
| ghost | 6 | 1,116 | 96 | 17,856 |
| pumpkin | 4 | 976 | 64 | 15,616 |
| bat | 9 (fur 220, ears 12, eyes 128; per wing membrane 23, bones 4, rim 48) | 510 | 144 | 8,160 |
| spider | 21 (cephalothorax 120, abdomen 168, abdomen rim 64, marking 32, eyes 248; per leg segments 20, rim strip 4) | 824 | 336 | 13,184 |
| **64 critters** | | | **640** | **54,816** |

640 is over the 500 draw-call line set for this checkpoint, and the spider's 16 leg meshes per model (8 segment meshes of 20 triangles and 8 rim strips of 4) are 256 of them. Proposed, not implemented: put each leg's rim strip into its segment mesh with one leg material (vertex colours for the two albedos, a 2-texel `emissiveMap` picked by UV so only the strip emits), saving 8 per spider (128), and merge the cephalothorax and abdomen with `mergeGeometries` (same material, same parent, never move apart), saving 1 per spider (16). Together 144, so 640 becomes 496. The cost is that the note pulse would lift only the strips, not the dark leg segments. Merging the pumpkin's skin, stem and carving (all non-emissive, one parent) with vertex colours would save another 32 (464) with no visible change, but that edits PR 3a's file. These counts cover the creatures only; Canvas's 256 cell meshes (A) add 256 more draw calls per frame.

## PR 4: Board decoration (optional)

### Module organization (PR 4)

```
src/render/effects/
  boardDecor.ts     # NEW (B) createBoardDecor(scene, gridSize)
src/ui/startApp.ts  # EDIT (B) create decor, forward canvas.onResize, dispose on teardown
tests/render/effects/
  boardDecor.test.ts   # NEW (Node render test + determinism / off-board / raycast)
```

```typescript
export interface BoardDecor {
  /** Show margin items inside the frustum rect, hide the rest. Called from canvas.onResize. */
  layout(frustum: { left: number; right: number; top: number; bottom: number }): void;
  dispose(): void;
}
export function createBoardDecor(scene: THREE.Scene, gridSize: { width: number; height: number }): BoardDecor;
```

- A frame around the `width × height` board, a ground plane just below y = 0, and a fixed set of tombstones and fog billboards in the margin outside the board rectangle. Every position is derived only from the grid size (no `Date`, no `Math.random`), so two builds are identical.
- The board rectangle on XZ is `[-width/2, width/2] × [-height/2, height/2]`. Every item that reaches y = 0 or above sits entirely outside that rectangle, so nothing floats over a cell. The ground plane sits below y = 0.
- `layout(frustum)` is wired to `canvas.onResize` (alongside the existing `bloom.setSize` / particle-scale calls): a margin item is visible iff its XZ footprint lies inside the refitted camera rect, so decoration never pops in over the board when the window narrows.
- Every decor object sets `raycast = () => {}`, so it takes no hits even though Canvas only tests its own cells.
- Materials pass the same `estimateLitUpperBound < IDLE_LIMIT` guard, so decoration never blooms. `dispose()` removes the objects and frees their geometries and materials.

PR 4 is optional: if the Friday freeze is close, it is dropped without touching PRs 1–3.

## Data Models

No persisted data and no change to the shared model. The feature reads `NoteEvent`, `Direction`, `COLOR_COUNT` (8), and `MAX_CRITTERS` (64) from `src/core/model/` (C), read-only. The new shapes are the module interfaces above (`NoteFlash`, `BoardDecor`, `LightSample`, `MaterialBase`) and the pure helper signatures (`noteGlowColor`, `glowEnvelope`, `estimateLitColor`, `directionToAngle`, `hopHeight`).

## Needs From Other Parts

None required for the merge. One **proposal to sendori (A)**, not a dependency: if the team later wants the painted cells themselves to glow with real HDR rather than an additive quad above them, Canvas's `MeshBasicMaterial` cells would need HDR-capable colours and `toneMapped` handling. That is a change to the cell meshes, which are A's, so it stays a written proposal; PR 1 deliberately avoids it by flashing a separate quad just above each cell.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties bridge the human-readable specification and machine-verifiable tests.*

The pure helpers (`noteGlow.ts`, `luminance.ts`, `facing.ts`) carry the property-testable logic. The render objects (`noteFlash.ts`, the pulse in `CreatureRenderer`, the redrawn models, `boardDecor.ts`) get Node render tests that build Three.js objects without WebGL and read their attributes; the look on screen, the wiring in `startApp`, and the frame rate are browser checks at each checkpoint.

### Property 1: Glow colour hits the target luminance

*For any* note colour index in 0..7 and any finite target luminance greater than 0, the linear luminance of `noteGlowColor(index, target)` equals `target` within a relative error of 1e-9. The linear luminance of the palette colour plus `cellFlashColor(index, target)` equals the larger of `target` and the palette colour's own luminance within the same error, and `cellFlashColor` is black when the target is at or below that luminance.

**Validates: Requirements 3.2, 3.3, 3.5**

### Property 2: Glow colour preserves the palette hue

*For any* note colour index in 0..7 and any finite target luminance greater than 0, every channel of `noteGlowColor(index, target)` equals the corresponding linear channel of the palette colour times one shared positive factor (the channel ratios, and so the hue, are preserved). The same holds for `cellFlashColor(index, target)` whenever the target is above the palette colour's luminance.

**Validates: Requirements 3.1, 3.3**

### Property 3: Glow colour rejects invalid input

*For any* value that is not an integer in 0..7, or any target luminance that is not a finite number greater than 0, `noteGlowColor` and `cellFlashColor` throw a RangeError.

**Validates: Requirements 3.4**

### Property 4: Fade envelope shape and guards

*For any* lifetime greater than 0 and any finite attack, with `a` the attack clamped to [0, lifetime], `glowEnvelope(age, lifetime, attack)` stays within [0, 1] and is 0 at and past the lifetime. When `a > 0`, it is 0 at age 0 and rises monotonically over (0, a). When `a < lifetime`, it is 1 at age `a` and decreases monotonically to 0 as age goes from `a` to the lifetime. With attack 0 it equals `(1 - age / lifetime)²` for ages in [0, lifetime). *For any* non-finite age, lifetime, or attack, or any lifetime of 0 or less, it is 0.

**Validates: Requirements 4.3, 5.2**

### Property 5: Heading maps the forward axis onto the grid step

*For any* Direction, rotating the model's forward unit vector (0, 0, 1) about the y-axis by `directionToAngle(direction)` yields that direction's unit grid step on the XZ plane (up to -z, down to +z, left to -x, right to +x) within a tolerance of 1e-9.

**Validates: Requirements 9.1**

### Property 6: Hop height shape and guards

*For any* beatProgress in [0, 1], `hopHeight` is in [0, HOP_AMPLITUDE] and is 0 at 0 and at 1; *for any* input that is not a finite number in [0, 1] it is 0.

**Validates: Requirements 9.4**

### Property 7: Models animate only their children

*For any* Creature_Model and any sequence of `animate(time, beatProgress)` calls over generated time and beatProgress values, the model group's own position and rotation are unchanged from their values before the calls (only descendant objects move).

**Validates: Requirements 9.5, 10.8**

### Property 8: No material blooms while idle

*For any* material in any Creature_Model (and, in PR 4, any Board_Decor object), the upper bound of `estimateLitColor` over all normals under the active lighting rig has a linear luminance below the Idle_Limit (0.9), so its bloom weight at threshold 1.0 is 0. The same holds for every palette colour and the unpainted colour, whose linear luminance is at most 1.0.

**Validates: Requirements 2.1, 2.2, 8.5, 10.5, 11.6**

### Property 9: Cell flash recycles the oldest slot and is deterministic

*For any* sequence of more than 64 (`MAX_CRITTERS`) triggers, the Note_Flash keeps at most 64 active flashes and reuses the oldest slot first; and *for any* two Note_Flash layers given identical `trigger` and `update(dt)` sequences, their instance colours are identical at every step (no `Date`, random, or timer).

**Validates: Requirements 4.5, 4.7**

### Property 10: Board decoration is deterministic and stays off the board

*For any* grid size, two `createBoardDecor` builds place every item at identical positions; every decor item that reaches y = 0 or above lies entirely outside the board rectangle on the XZ plane; and a ray cast straight down anywhere over the board or margin hits no decor object.

**Validates: Requirements 11.2, 11.4, 11.5**

## Error Handling

- **Bad note into the flash or particles:** a colorIndex outside 0..7 or an out-of-grid cell is ignored (no instance activated, no particles spawned), so a decoded share link with an odd value cannot throw in the render loop.
- **Bad dt:** `NoteFlash.update`, `CreatureRenderer.updateEffects`, and the particle update all ignore a non-finite or non-positive dt, so a background tab or a clock glitch cannot jump or crash the effects.
- **Pulse for a missing critter:** `triggerNoteEffect` skips the pulse when no model has that id; the particle burst still fires (it is keyed by position, not id).
- **Invalid lighting or bloom options:** validated before anything is added or changed, throwing a RangeError that names the bad option (the existing pattern in `lighting.ts` and `bloom.ts`).
- **Use after dispose:** `NoteFlash` and `BoardDecor` flip a `disposed` flag; later `trigger`/`update`/`layout`/`dispose` calls are no-ops.
- **Removed critter mid-pulse:** the pulse state lives on the critter mesh, so `update(state)` dropping the mesh discards the pulse with no dangling material writes.

## Testing Strategy

**Dual approach.** Pure helpers get unit tests (specific values, edge cases) and property tests (100+ iterations with fast-check). Render objects get Node render tests that build the Three.js objects and read their attributes (instance colours and matrices, material fields, group transforms, raycast results) with no WebGL, DOM, or Web Audio, exactly like the existing `tests/render/effects/bloom.test.ts`, `lighting.test.ts`, and `tests/render/creatures/models.test.ts`.

**Property tests** (`tests/render/**/*.prop.test.ts`), each tagged `Feature: visual-polish, Property N: ...`, `{ numRuns: 100 }` minimum:
- Properties 1–3 in `noteGlow.prop.test.ts` (`fc.integer(0, 7)`, `fc.double` targets, and invalid-input generators).
- Property 4 in `noteGlow.prop.test.ts` (ages, lifetimes, and attacks, plus non-finite inputs).
- Property 5 in `facing.prop.test.ts` (`fc.constantFrom(...directions)`).
- Property 6 in `facing.prop.test.ts` (`fc.double` in [0, 1] and out of range).
- Property 7 in `models.prop.test.ts` / per-model tests (generated time and beatProgress).
- Property 8 in `luminance.prop.test.ts` (sweeps every model material and the palette under the active rig; re-run as PR 2 and PR 4 land).
- Property 9 in `noteFlash.test.ts` (over-capacity trigger sequence; two layers fed identical sequences).
- Property 10 in `boardDecor.test.ts` (PR 4, optional).

**Unit / Node render tests** (`tests/render/**/*.test.ts`):
- `bloom.test.ts`: updated to the new `DEFAULT_BLOOM` (threshold 1.0, radius 0.3, strength 0.5); pass order and validation kept.
- `noteGlow.test.ts`: the measured flash colours and centre luminance of 1.25 for a few indices (e.g. white adds 0.25, purple and red clamp toward magenta and pink at the centre); `cellFlashColor` is black at or below the cell luminance; the envelope values at 0, 0.03, 0.06, 0.15, 0.3, and 0.45 s.
- `noteFlash.test.ts`: trigger writes the cell-centred matrix and a black colour (envelope 0 at age 0); the colour follows the envelope, peaks at the flash colour at 0.06 s, and is black and freed at 0.45 s; the 1.3 quad carries the falloff map (centre texel 1.0, edge texel 0, NoColorSpace, linear filtering); one InstancedMesh with additive blending and depthWrite false; invisible while idle; raycast returns nothing; dispose frees geometry, material, and texture, and guards.
- `creatureRenderer.pulse.test.ts`: rest emissive at intensity 1 on trigger, glow colour at 0.06 s, blends to base by 0.45 s, restores base, re-trigger resets, removed critter drops its pulse, unknown id is skipped, `updateEffects` replaces `updateParticles`, bad dt is ignored.
- `creatureRenderer.update.test.ts`: `update(state)` puts current and target on the state cell; `update(state, next)` puts current on the state cell and target on next's cell; a critter missing from `next` keeps its state cell as target; a new model starts on its state cell; a removed critter's model is gone; `interpolate(0)` and `interpolate(1)` place the group at current and target.
- `particles.test.ts`: burst colour equals `noteGlowColor(index, PARTICLE_TARGET)`; bad index spawns nothing.
- `lighting.test.ts`: hemisphere + directional added; ghost lit estimate white-ish; pumpkin hue 15–45°; both contrast ≥ 3:1 vs background; options validated; dispose cleans up.
- `models.test.ts`: existing footprint (≤ 0.85) and `y ≥ 0` and arity-2 `animate` guards kept green for the redesigned models; bat and spider rim emissive contrast ≥ 3:1.
- `boardDecor.test.ts` (PR 4): expected groups added; `layout` shows/hides by frustum; dispose frees.

**Browser checks** (one per PR checkpoint, not Vitest):
- PR 1: a note flashes its cell and pulses its critter in the cell colour and fades; an idle scene (all eight colours painted, one of each critter placed, paused) shows no bloom; pausing mid-flash still lets it fade; the Frame_Rate_Check (20 critters, 120 BPM, bloom on, 10 s) against main before the PR.
- PR 2: ghost reads white-ish, pumpkin orange, moonlit mood; no creature blooms while idle; Frame_Rate_Check.
- PR 3a / PR 3b: each creature is recognisable from the top-down camera, faces its heading, hops on the beat; bat and spider stand out from the background; footprint and no-sink still hold; Frame_Rate_Check.
- PR 4: the graveyard dressing reads well, nothing sits over the board, decoration refits on resize; Frame_Rate_Check.

**Gate for every task.** Each task leaves the type check (`tsc --noEmit` / `npm run build`), `npm run lint`, and `npm test` green. Because each PR only adds files or edits its own, reverting any one PR leaves the rest building and passing.

## Implementation Notes

- One palette mirror: `NOTE_PALETTE` in `noteGlow.ts` replaces `NOTE_COLORS` in `particles.ts`. If A later exports `COLOR_PALETTE`, both collapse to that import.
- No new dependencies: three 0.187, Vitest, and fast-check are already present.
- The flash quad and all decoration set `raycast = () => {}`; Canvas also only tests its own cell meshes, so both the layer and the decoration stay off every pointer path.
- Each PR is its own branch and pull request, in the order PR 1, PR 2, PR 3a, PR 3b, PR 4. The scope-guard hook and CODEOWNERS keep each PR inside B's paths.
