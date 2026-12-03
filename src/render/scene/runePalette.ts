/**
 * The eight graveyard symbols carved into the altar tiles and the rune keys, in colorIndex order
 * (0-7). The order, `name` and `color` stay fixed: the sequencer, the audio presets and Share
 * links address slots by index, and the glow and the swatches use the colour. `symbol` is the
 * shape's English label for tooltips.
 *
 * `path` is SVG path data in a 100 x 100 box, converted one call to one command from the approved
 * preview's carve() functions (moveTo M, lineTo L, quadraticCurveTo Q, bezierCurveTo C,
 * closePath Z; the key's arc() as four cubics). It is filled with the even-odd rule like the
 * preview, so the inner subpaths (candle drips, key bow hole, the eye's iris) stay uncut stone
 * and the pupil inside the iris is cut again. The separate parts (candle flame, claw strokes,
 * bell handle and clapper, bone halves) are their own subpaths.
 */
export const RUNES = [
  {
    name: 'orange',
    symbol: 'Melting candle',
    color: '#ff6b00',
    path:
      'M50 10 C45 20 40 24 42 31 C45 40 57 40 60 30 C62 24 53 18 50 10 Z ' +
      'M32 46 Q50 37 68 46 L68 77 L74 84 L26 84 L32 77 Z ' +
      'M40 50 L46 49 L46 63 Q42 67 40 63 Z ' +
      'M54 51 L59 51 L59 58 Q56 62 54 58 Z',
  },
  {
    name: 'purple',
    symbol: 'Crescent moon',
    color: '#8b00ff',
    path: 'M64 13 C37 10 17 29 18 53 C19 78 44 92 67 83 Q77 79 83 70 C60 76 43 64 39 47 C34 32 46 17 64 13 Z',
  },
  {
    name: 'green',
    symbol: 'Thorn branch',
    color: '#00ff41',
    path: 'M30 86 L44 58 L20 42 L16 25 L29 37 L49 46 L66 13 L70 27 L59 51 L76 45 L88 29 L85 51 L53 64 L41 89 Z',
  },
  {
    name: 'red',
    symbol: 'Claw marks',
    color: '#ff0040',
    path:
      'M16 81 Q22 54 43 19 Q47 14 51 19 L50 27 Q31 57 16 81 Z ' +
      'M33 85 Q39 58 60 23 Q64 18 68 23 L67 31 Q48 61 33 85 Z ' +
      'M50 89 Q56 62 77 27 Q81 22 85 27 L84 35 Q65 65 50 89 Z',
  },
  {
    name: 'yellow',
    symbol: 'Old key',
    color: '#ffff00',
    path:
      'M52 16 C71 14 83 27 80 43 Q76 61 56 60 L45 70 L51 77 L42 86 L35 79 L28 86 L20 78 L47 51 C35 40 39 25 52 16 Z ' +
      // The preview's arc(61, 37, 9) bow hole as four quarter-circle cubics (k = 0.5523 r).
      'M70 37 C70 41.97 65.97 46 61 46 C56.03 46 52 41.97 52 37 C52 32.03 56.03 28 61 28 C65.97 28 70 32.03 70 37 Z',
  },
  {
    name: 'cyan',
    symbol: 'Grave bell',
    color: '#00cfff',
    path:
      'M45 26 Q42 17 50 15 Q58 16 55 26 Z ' +
      'M21 71 L29 62 C36 55 29 29 50 28 C71 29 65 55 71 62 L79 71 L79 75 L21 75 Z ' +
      'M43 79 L57 79 Q56 88 50 88 Q44 88 43 79 Z',
  },
  {
    name: 'pink',
    symbol: 'Peeking eye',
    color: '#ff69b4',
    path:
      'M12 51 Q49 13 88 51 Q50 88 12 51 Z ' +
      'M27 51 Q50 29 73 51 Q50 73 27 51 Z ' +
      'M50 38 Q63 51 50 64 Q37 51 50 38 Z',
  },
  {
    name: 'white',
    symbol: 'Broken bone',
    color: '#ffffff',
    path:
      'M17 43 C8 36 19 27 24 36 Q32 25 37 35 Q39 40 33 45 L49 50 L44 57 L46 62 L30 57 C22 65 13 58 17 50 Q9 50 17 43 Z ' +
      'M54 51 L73 58 Q79 49 86 55 Q91 59 85 65 C97 73 85 84 77 76 Q70 85 64 77 Q61 71 67 69 L50 63 L53 58 Z',
  },
] as const;

/**
 * Side in pixels of the canvases drawRune and drawRuneMask return. 256 keeps the carving sharp
 * when a tile fills a large part of the screen (8x8 grid, Freecam close-ups); mipmaps cover the
 * small tiles of a 32x32 grid.
 */
export const RUNE_TEXTURE_SIZE = 256;

/** The symbols' coordinate box. */
const BOX = 100;

/** The preview fills the symbols with the even-odd rule. */
const FILL_RULE: CanvasFillRule = 'evenodd';

/** Pale stone of the lower lip. Canvas.ts tints it with the slot colour. */
const LIP = '#f1e3cfd9';
/** Dark edge around the cut. */
const RIM = '#2d2330';
/** Shadow band inside the cut, along its lower walls. */
const INNER_SHADOW = '#140f16a6';
/** Irregular dash pattern (box units) for the small chips along the rim. */
const CHIP_DASHES = [1.4, 8.6, 2.6, 12.1, 1, 6.3, 3.1, 9.8, 1.8, 14.4];
/** Grain specks scattered over the recess. */
const RECESS_SPECKS = 520;

/** A RUNE_TEXTURE_SIZE square canvas whose context draws in the 100 x 100 box. */
function boxCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = RUNE_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  ctx?.scale(RUNE_TEXTURE_SIZE / BOX, RUNE_TEXTURE_SIZE / BOX);
  return { canvas, ctx };
}

/** FNV-1a hash, so each symbol keeps the same grain and chips every time it is drawn. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** Seeded generator in [0, 1), the same LCG the preview and slateGrain use. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Draws the symbol `path` (100 x 100 SVG path data) as a carving on a transparent
 * RUNE_TEXTURE_SIZE square canvas, matching the approved preview: a dark recess with a shadow
 * band along its lower walls, a dark rim with small chips, faint grain in the cut, and a thin
 * pale highlight on the lower lip. The recess carries the shape, so it still reads when the
 * grain, chips and lip are too small to see.
 */
export function drawRune(path: string): HTMLCanvasElement {
  const { canvas, ctx } = boxCanvas();
  if (!ctx) return canvas;
  const glyph = new Path2D(path);
  const seed = hashOf(path);
  ctx.lineJoin = 'round';

  // Lower lip: the shape nudged down and right. Only the strip past the cut's lower and right
  // edges stays visible once the recess is filled on top.
  ctx.save();
  ctx.translate(0.65, 1.75);
  ctx.fillStyle = LIP;
  ctx.fill(glyph, FILL_RULE);
  ctx.restore();

  // Chips: a wider dashed rim stroke bites into the stone at irregular points.
  ctx.save();
  ctx.setLineDash(CHIP_DASHES);
  ctx.lineDashOffset = seed % 61;
  ctx.lineWidth = 3;
  ctx.strokeStyle = RIM;
  ctx.stroke(glyph);
  ctx.restore();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = RIM;
  ctx.stroke(glyph);

  // Recess, darkest under the top wall.
  const cut = ctx.createLinearGradient(35, 20, 58, 79);
  cut.addColorStop(0, '#19141b');
  cut.addColorStop(0.67, '#2a212a');
  cut.addColorStop(1, '#382d33');
  ctx.fillStyle = cut;
  ctx.fill(glyph, FILL_RULE);

  ctx.save();
  ctx.clip(glyph, FILL_RULE);
  const random = seededRandom(seed);
  for (let i = 0; i < RECESS_SPECKS; i += 1) {
    const x = random() * BOX;
    const y = random() * BOX;
    ctx.fillStyle = i % 3 ? '#d8c6ae1f' : '#0c090d59';
    ctx.fillRect(x, y, 0.3 + random() * 1.1, 0.25 + random() * 0.8);
  }
  ctx.translate(-1, -1.8);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = INNER_SHADOW;
  ctx.stroke(glyph);
  ctx.restore();
  return canvas;
}

/**
 * The symbol `path` as solid white on a transparent RUNE_TEXTURE_SIZE square canvas, in the same
 * box and fill rule as drawRune. Canvas.ts uses it to light the inside of a carving.
 */
export function drawRuneMask(path: string): HTMLCanvasElement {
  const { canvas, ctx } = boxCanvas();
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fill(new Path2D(path), FILL_RULE);
  }
  return canvas;
}
