// Inline-SVG icon set for the HUD (ui-polish Icon_Set, Requirements 1.1 and 9.1).
//
// Every icon is drawn on a 24-unit grid inside a 2-unit safe margin. Outlines are stroked in
// currentColor with one stroke width and round caps and joins, so an icon takes the colour of the
// control it sits in (a Note_Color or the stone text colour). A few small details (eye dots, toe
// beans, the pumpkin's carved face) are solid fills because they read better than outlines at
// 16-20 px. The play tip, the pause bars, the share tray and the settings and mixer knobs have
// flat-cut corners to match the chiselled stone HUD.
//
// The path data is original: it was drawn by hand for TombsPad and is not copied or traced from
// any icon library (Lucide, Heroicons, Material, Feather or similar), so it carries no
// third-party licence.
//
// Icons are decorative. The <svg> is aria-hidden and not focusable; the native button, input or
// select that holds it carries the accessible label.

export type IconName =
  | 'play'
  | 'pause'
  | 'share'
  | 'undo'
  | 'brush'
  | 'eraser'
  | 'paw'
  | 'settings'
  | 'mixer'
  | 'close'
  | 'chevron'
  | 'ghost'
  | 'pumpkin'
  | 'bat'
  | 'spider';

export interface IconOptions {
  /** Rendered width and height in CSS pixels. Default 24. */
  readonly size?: number;
  /** Value for the <svg> class attribute, e.g. to rotate the chevron from CSS. */
  readonly className?: string;
}

/** One <path> of an icon: SVG path data, either stroked (the default look) or a solid fill. */
export interface IconPart {
  readonly d: string;
  readonly solid: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const GRID = 24;
const STROKE_WIDTH = 1.75;

/** A stroked outline. */
function line(d: string): IconPart {
  return Object.freeze({ d, solid: false });
}

/** A small solid detail, filled with currentColor and not stroked. */
function solid(d: string): IconPart {
  return Object.freeze({ d, solid: true });
}

function parts(...list: IconPart[]): ReadonlyArray<IconPart> {
  return Object.freeze(list);
}

/**
 * Path data for every icon, in 24-unit grid coordinates (absolute commands only).
 * Exported so Node tests can check the table without a DOM.
 */
export const ICON_PATHS: Readonly<Record<IconName, ReadonlyArray<IconPart>>> = Object.freeze({
  // Right-pointing triangle with its tip cut flat.
  play: parts(line('M8 4.5 L18.5 11 V13 L8 19.5 Z')),

  // Two bars with chamfered corners.
  pause: parts(
    line('M7 5 H9 L10 6 V18 L9 19 H7 L6 18 V6 Z'),
    line('M15 5 H17 L18 6 V18 L17 19 H15 L14 18 V6 Z'),
  ),

  // An arrow curving up and out of an open tray.
  share: parts(
    line('M5 12 V18 L6 19 H18 L19 18 V12'),
    line('M8.5 15.5 C8.5 10.5 11.5 7.5 17 7.5'),
    line('M14 4.5 L17 7.5 L14 10.5'),
  ),

  // An arc swinging over the top from right to left, arrowhead pointing down on the left.
  undo: parts(line('M19.1 16.2 A6.5 6.5 0 1 0 6.5 14'), line('M3.5 11 L6.5 14 L9.5 11')),

  // Diagonal brush: handle, ferrule, and a swept bristle tip at the lower left.
  brush: parts(
    line('M14.5 9.5 L20 4'),
    line('M13 8 L16 11 L13.5 13.5 L10.5 10.5 Z'),
    line('M10.5 10.5 C7.5 11.5 5 14.5 4 20 C9.5 19 12.5 16.5 13.5 13.5'),
  ),

  // A tilted block with a band across its rubbing end, resting on a line.
  eraser: parts(line('M4 14 L13 5 L18 10 L9 19 Z'), line('M8.5 9.5 L13.5 14.5'), line('M9 19 H20')),

  // Four solid toe beans fanned over an outlined pad.
  paw: parts(
    solid('M3.95 9.08 A2.1 1.6 60 1 1 6.05 12.72 A2.1 1.6 60 1 1 3.95 9.08 Z'),
    solid('M9 4.63 A2.3 1.75 80 1 1 9.8 9.17 A2.3 1.75 80 1 1 9 4.63 Z'),
    solid('M15 4.63 A2.3 1.75 100 1 1 14.2 9.17 A2.3 1.75 100 1 1 15 4.63 Z'),
    solid('M20.05 9.08 A2.1 1.6 120 1 1 17.95 12.72 A2.1 1.6 120 1 1 20.05 9.08 Z'),
    line(
      'M12 12 C14.6 12 17.6 14.8 17.6 17.4 C17.6 19.4 15.8 20.2 14.1 19.7 ' +
        'C12.7 19.3 11.3 19.3 9.9 19.7 C8.2 20.2 6.4 19.4 6.4 17.4 C6.4 14.8 9.4 12 12 12 Z',
    ),
  ),

  // Three horizontal sliders with chamfered knobs at different positions.
  settings: parts(
    line('M4 6 H13 M17 6 H20 M14 4 H16 L17 5 V7 L16 8 H14 L13 7 V5 Z'),
    line('M4 12 H6 M10 12 H20 M7 10 H9 L10 11 V13 L9 14 H7 L6 13 V11 Z'),
    line('M4 18 H11 M15 18 H20 M12 16 H14 L15 17 V19 L14 20 H12 L11 19 V17 Z'),
  ),

  // Three vertical faders with flat, chamfered caps at different heights.
  mixer: parts(
    line('M6 4 V12.5 M6 15.5 V20 M4.5 12.5 H7.5 L8.5 13.5 V14.5 L7.5 15.5 H4.5 L3.5 14.5 V13.5 Z'),
    line('M12 4 V6.5 M12 9.5 V20 M10.5 6.5 H13.5 L14.5 7.5 V8.5 L13.5 9.5 H10.5 L9.5 8.5 V7.5 Z'),
    line(
      'M18 4 V14.5 M18 17.5 V20 M16.5 14.5 H19.5 L20.5 15.5 V16.5 L19.5 17.5 H16.5 L15.5 16.5 V15.5 Z',
    ),
  ),

  close: parts(line('M6.5 6.5 L17.5 17.5 M17.5 6.5 L6.5 17.5')),

  // Points down; rotate it with CSS (via className) for other directions.
  chevron: parts(line('M6 9 L12 15 L18 9')),

  // Domed head, straight sides, a hem of three hanging lobes, two solid eyes.
  ghost: parts(
    line('M5 19 V11 A7 7 0 0 1 19 11 V19 Q17.6 21.5 16.2 19 T13.4 19 T10.6 19 T7.8 19 T5 19 Z'),
    solid('M9.5 9.8 A1.25 1.7 0 1 1 9.5 13.2 A1.25 1.7 0 1 1 9.5 9.8 Z'),
    solid('M14.5 9.8 A1.25 1.7 0 1 1 14.5 13.2 A1.25 1.7 0 1 1 14.5 9.8 Z'),
  ),

  // Three-lobed round with rib creases under the stem, triangle eyes and a crescent grin.
  pumpkin: parts(
    line(
      'M12 7 C14 7 14.8 7.8 15.5 8.5 C19 6.5 21.1 10 21.1 14 C21.1 18 19 20.8 15.3 19.5 ' +
        'C14.4 20.6 13.3 21 12 21 C10.7 21 9.6 20.6 8.7 19.5 C5 20.8 2.9 18 2.9 14 ' +
        'C2.9 10 5 6.5 8.5 8.5 C9.2 7.8 10 7 12 7 Z',
    ),
    line('M11.5 7 C11.5 5.5 12 4.2 13.8 3.4'),
    line('M8.5 8.5 C7.6 9.6 7.2 10.6 7.1 11.6 M15.5 8.5 C16.4 9.6 16.8 10.6 16.9 11.6'),
    solid('M8.3 13.6 L9.6 10.9 L10.9 13.6 Z'),
    solid('M13.1 13.6 L14.4 10.9 L15.7 13.6 Z'),
    solid('M8.6 15.6 Q12 20.2 15.4 15.6 Q12 16.6 8.6 15.6 Z'),
  ),

  // Ears, a narrow body, and spread wings whose lower edge is three scallops per side.
  bat: parts(
    line(
      'M12 9 L13.7 6.8 L14.4 9.6 C16.8 8.2 19.5 7.6 21.1 9 Q18.2 10.1 19.2 13.4 ' +
        'Q17.6 11 16 13.2 Q13.6 12.5 13.6 15 Q13.3 17 12 17.5 Q10.7 17 10.4 15 ' +
        'Q10.4 12.5 8 13.2 Q6.4 11 4.8 13.4 Q5.8 10.1 2.9 9 C4.5 7.6 7.2 8.2 9.6 9.6 L10.3 6.8 Z',
    ),
  ),

  // Round body with four legs a side, each bent once at the knee.
  spider: parts(
    line('M8.5 12.5 A3.5 3.5 0 1 1 15.5 12.5 A3.5 3.5 0 1 1 8.5 12.5 Z'),
    line(
      'M14.3 9.9 L17.5 7.5 L18.5 4 M15.4 11.6 L19.5 10 L20.9 6.5 ' +
        'M15.4 13.4 L19.5 15 L20.9 18.5 M14.3 15.1 L17.5 17.5 L18.5 21',
    ),
    line(
      'M9.7 9.9 L6.5 7.5 L5.5 4 M8.6 11.6 L4.5 10 L3.1 6.5 ' +
        'M8.6 13.4 L4.5 15 L3.1 18.5 M9.7 15.1 L6.5 17.5 L5.5 21',
    ),
  ),
});

/**
 * Build a fresh decorative <svg> for `name`: a 0 0 24 24 viewBox, `size` x `size` pixels
 * (default 24), stroked and filled with currentColor, aria-hidden and not focusable.
 * Every call returns a new element, so the same icon can be mounted in several places.
 */
export function icon(name: IconName, options: IconOptions = {}): SVGSVGElement {
  if (!Object.hasOwn(ICON_PATHS, name)) {
    throw new RangeError(`Unknown icon: ${String(name)}`);
  }
  const size = options.size ?? GRID;
  if (!Number.isFinite(size) || size <= 0) {
    throw new RangeError(`Invalid icon size: ${String(size)} (expected a positive number)`);
  }

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${GRID} ${GRID}`);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(STROKE_WIDTH));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (options.className) {
    svg.setAttribute('class', options.className);
  }

  for (const part of ICON_PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', part.d);
    if (part.solid) {
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('stroke', 'none');
    }
    svg.append(path);
  }
  return svg;
}
