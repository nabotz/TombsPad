// Design tokens for the TombsPad HUD (ui-polish Requirements 1 and 2): one material language of
// dark worn stone and candlelight, with the eight note colours as the only accents.
// Pure: no DOM, no side effects. Every token is frozen. cssVariables() renders the tokens as CSS
// custom properties for the HUD stylesheet to inject (task 5.1).
//
// The stone ramp is cool and desaturated (hue ~245-250°) so it sits next to the owner's stage
// background #13131a and the altar slates (#3b3944, #57535e) without drifting brown or cream.

import type { ColorIndex } from '../core/model/index.js';

/** Freezes a token literal and everything nested in it, keeping its literal type. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/** The eight rune/note colours, in palette order (mirrors COLOR_PALETTE in Canvas.ts, Part A). */
export const NOTE_COLORS = deepFreeze([
  '#ff6b00', // 0 orange
  '#8b00ff', // 1 purple
  '#00ff41', // 2 green
  '#ff0040', // 3 red
  '#ffff00', // 4 yellow
  '#00cfff', // 5 cyan
  '#ff69b4', // 6 pink
  '#ffffff', // 7 white
] as const);

export type NoteColor = (typeof NOTE_COLORS)[number];

/**
 * Stone neutrals. Six surface steps from deepest to lightest, then three text tones.
 * Every text tone clears 4.5:1 on bg, face, and faceRaise (see TEXT_ON_STONE).
 */
export const STONE = deepFreeze({
  // Surface ramp
  ink: '#0c0c11', // never a surface: dark text on bright note fills, and the drop-shadow tint
  bg: '#1a1922', // panel base: dock bed, corner clusters, start card (one step above the stage)
  face: '#23222c', // resting control face
  faceRaise: '#2e2d39', // raised face: popover, expanded mixer, hovered or pressed control
  edge: '#3d3c48', // hairline chisel edge (borders, dividers)
  highlight: '#53515f', // 1px top inner highlight, the lit lip of a carved face
  // Text tones
  text: '#ecebf2', // primary text: values, control labels, toast
  textMuted: '#b3b1c0', // secondary text: hints, inactive options
  textLabel: '#9c9aab', // micro-labels: small uppercase tracked captions
} as const);

/**
 * Candle accent: the orange note #ff6b00 mixed 45% toward white, so it keeps the orange hue
 * (~25°) and reads as lantern light. Used for focus outlines, the beat, and the BPM value.
 */
export const CANDLE = '#ffae73';

/** Spacing scale in px, on a 4px grid. SPACE[1] is 4px, SPACE[4] is 16px. */
export const SPACE = deepFreeze([0, 4, 8, 12, 16, 24, 32] as const);

/** Corner radii in px. Small on purpose: stone is chiselled, not pill-shaped. */
export const RADIUS = deepFreeze({
  sm: 2, // rune swatches, toggles inside a row
  md: 3, // standard controls
  lg: 4, // panels and the popover
} as const);

const FONT_DISPLAY = "'Cinzel', 'Trajan Pro', Georgia, 'Times New Roman', serif";
const FONT_UI =
  "'Source Sans 3', 'Source Sans Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SIZE = { xs: 11, sm: 13, md: 15, lg: 18, xl: 24 } as const;
const WEIGHT = { regular: 400, semibold: 600 } as const;
const LEADING = { tight: 1, snug: 1.15, body: 1.35 } as const;
const TRACKING = { none: '0', brand: '0.04em', title: '0.08em', label: '0.12em' } as const;

/**
 * Type scale. Cinzel (`display`, only weight 600 is loaded) is for the brand and section titles
 * only; Source Sans 3 (`ui`, variable 200-900) is for everything else (Requirement 8).
 * Sizes are px. `role` gives the resolved style for each kind of HUD text.
 */
export const TYPE = deepFreeze({
  display: FONT_DISPLAY,
  ui: FONT_UI,
  size: SIZE,
  weight: WEIGHT,
  lineHeight: LEADING,
  tracking: TRACKING,
  role: {
    /** The TombsPad mark in the top-left cluster. Cinzel renders lowercase as small caps. */
    brand: {
      fontFamily: FONT_DISPLAY,
      fontSize: SIZE.xl,
      fontWeight: WEIGHT.semibold,
      lineHeight: LEADING.tight,
      letterSpacing: TRACKING.brand,
      textTransform: 'none',
      fontVariantNumeric: 'normal',
    },
    /** Section titles: the Settings popover and Mixer panel headings. */
    title: {
      fontFamily: FONT_DISPLAY,
      fontSize: SIZE.lg,
      fontWeight: WEIGHT.semibold,
      lineHeight: LEADING.tight,
      letterSpacing: TRACKING.title,
      textTransform: 'uppercase',
      fontVariantNumeric: 'normal',
    },
    /** Dense uppercase captions above or beside a control (TEMPO, SCALE, LEVEL). */
    label: {
      fontFamily: FONT_UI,
      fontSize: SIZE.xs,
      fontWeight: WEIGHT.semibold,
      lineHeight: LEADING.snug,
      letterSpacing: TRACKING.label,
      textTransform: 'uppercase',
      fontVariantNumeric: 'normal',
    },
    /** Text on buttons and selects. */
    control: {
      fontFamily: FONT_UI,
      fontSize: SIZE.sm,
      fontWeight: WEIGHT.semibold,
      lineHeight: LEADING.snug,
      letterSpacing: TRACKING.none,
      textTransform: 'none',
      fontVariantNumeric: 'normal',
    },
    /** Running text: the toast, the start card, hints. */
    body: {
      fontFamily: FONT_UI,
      fontSize: SIZE.sm,
      fontWeight: WEIGHT.regular,
      lineHeight: LEADING.body,
      letterSpacing: TRACKING.none,
      textTransform: 'none',
      fontVariantNumeric: 'normal',
    },
    /** Numeric readouts such as the BPM value. Tabular figures so digits do not shift. */
    value: {
      fontFamily: FONT_UI,
      fontSize: SIZE.md,
      fontWeight: WEIGHT.semibold,
      lineHeight: LEADING.tight,
      letterSpacing: TRACKING.none,
      textTransform: 'none',
      fontVariantNumeric: 'tabular-nums',
    },
  },
} as const);

/**
 * The only two elevation levels (Requirement 1.2), as CSS box-shadow values. Each is a 1px inner
 * highlight plus one soft drop shadow tinted with stone ink. Never animate these (Requirement 10.1).
 */
export const ELEVATION = deepFreeze({
  /** Docked chrome: corner clusters, the dock, resting controls. */
  resting: `inset 0 1px 0 ${STONE.highlight}, 0 2px 4px ${STONE.ink}99`,
  /** Floating chrome: the settings popover, the expanded mixer, the toast. */
  raised: `inset 0 1px 0 ${STONE.highlight}, 0 8px 24px ${STONE.ink}b3`,
} as const);

/**
 * Motion durations in ms and the one easing curve. Animate only opacity and transform
 * (Requirement 10.2). When `reducedMotionQuery` matches, drop transitions (duration 0) and skip
 * transform movement; state changes still happen, just without motion.
 */
export const MOTION = deepFreeze({
  fast: 120, // press, hover, swatch light-up
  base: 180, // popover and mixer open/close
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const);

/**
 * Text colour for each note-coloured fill (active tool, pressed swatch, primary button), by
 * palette index. Ink unless ink falls below 4.5:1; only purple needs light text.
 */
export const ON_NOTE_COLORS = deepFreeze([
  STONE.ink, // orange
  STONE.text, // purple: ink would be 3.3:1
  STONE.ink, // green
  STONE.ink, // red: the tightest pair; light text would be 3.3:1
  STONE.ink, // yellow
  STONE.ink, // cyan
  STONE.ink, // pink
  STONE.ink, // white
] as const);

/** The text colour to use on a fill of NOTE_COLORS[index]. */
export function onNoteColor(index: ColorIndex): string {
  if (!Number.isInteger(index) || index < 0 || index >= NOTE_COLORS.length) {
    throw new RangeError(`Expected a note colour index 0-${NOTE_COLORS.length - 1}, got ${index}`);
  }
  return ON_NOTE_COLORS[index];
}

/** A text colour and the background it is rendered on. `role` names the pairing. */
export interface TextPair {
  readonly role: string;
  readonly fg: string;
  readonly bg: string;
}

const TEXT_TONES = [
  ['primary text', STONE.text],
  ['secondary text', STONE.textMuted],
  ['micro-label', STONE.textLabel],
  ['candle text', CANDLE],
] as const;

const TEXT_SURFACES = [
  ['bg', STONE.bg],
  ['face', STONE.face],
  ['faceRaise', STONE.faceRaise],
] as const;

/**
 * Every text/background pair the HUD may render, for the contrast property (Requirement 1.4):
 * each text tone on each stone surface, plus the active-state text on each note-coloured fill.
 */
export const TEXT_ON_STONE: ReadonlyArray<TextPair> = deepFreeze([
  ...TEXT_TONES.flatMap(([tone, fg]) =>
    TEXT_SURFACES.map(([surface, bg]) => ({ role: `${tone} on ${surface}`, fg, bg })),
  ),
  ...NOTE_COLORS.map((bg, index) => ({
    role: `active text on note ${index}`,
    fg: ON_NOTE_COLORS[index],
    bg,
  })),
]);

/** Accent colours the HUD may use: the note colours and the candle accent (Requirement 2.2). */
export const ACCENTS: ReadonlyArray<string> = deepFreeze([...NOTE_COLORS, CANDLE]);

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Parses `#rgb` or `#rrggbb` into 0-255 channels. Throws RangeError on anything else. */
function parseHex(hex: string): readonly [number, number, number] {
  if (!HEX_COLOR.test(hex)) {
    throw new RangeError(
      `Expected an sRGB hex colour (#rgb or #rrggbb), got ${JSON.stringify(hex)}`,
    );
  }
  const digits =
    hex.length === 4
      ? hex
          .slice(1)
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex.slice(1);
  const value = Number.parseInt(digits, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** sRGB channel (0-255) to linear light. The 0.04045 knee matches WCAG's 0.03928 for 8-bit input. */
function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance of an sRGB hex colour, in [0, 1]. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** Pure WCAG 2.x contrast ratio between two sRGB hex colours, in [1, 21]. Order does not matter. */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const a = relativeLuminance(fgHex);
  const b = relativeLuminance(bgHex);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** camelCase token key to kebab-case CSS name: `faceRaise` -> `face-raise`. */
function kebab(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * The tokens as CSS custom-property declarations, one per line (`--tp-stone-face: #23222c;`),
 * with no selector, so the stylesheet can wrap them in its own rule. Pure and deterministic.
 */
export function cssVariables(): string {
  const lines: string[] = [];
  const add = (name: string, value: string | number): void => {
    lines.push(`--tp-${name}: ${value};`);
  };
  for (const [key, value] of Object.entries(STONE)) add(`stone-${kebab(key)}`, value);
  add('candle', CANDLE);
  NOTE_COLORS.forEach((value, index) => add(`note-${index}`, value));
  ON_NOTE_COLORS.forEach((value, index) => add(`on-note-${index}`, value));
  SPACE.forEach((value, index) => add(`space-${index}`, `${value}px`));
  for (const [key, value] of Object.entries(RADIUS)) add(`radius-${key}`, `${value}px`);
  add('font-display', TYPE.display);
  add('font-ui', TYPE.ui);
  for (const [key, value] of Object.entries(TYPE.size)) add(`size-${key}`, `${value}px`);
  for (const [key, value] of Object.entries(TYPE.weight)) add(`weight-${key}`, value);
  for (const [key, value] of Object.entries(TYPE.lineHeight)) add(`leading-${key}`, value);
  for (const [key, value] of Object.entries(TYPE.tracking)) add(`tracking-${key}`, value);
  for (const [key, value] of Object.entries(ELEVATION)) add(`elevation-${key}`, value);
  add('motion-fast', `${MOTION.fast}ms`);
  add('motion-base', `${MOTION.base}ms`);
  add('ease', MOTION.easing);
  return lines.join('\n');
}
