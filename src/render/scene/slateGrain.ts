export const SLATE_GRAIN_SIZE = 64;

/** The same matte stone grain for the altar and the instrument housing. */
export function createSlateGrain(): Uint8Array<ArrayBuffer> {
  const size = SLATE_GRAIN_SIZE;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 1827;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 24) / 255;
      const strata = Math.sin((y + 3 * Math.sin(x * 0.16)) * 0.43);
      const shade = Math.round(222 + 27 * grain + 6 * strata);
      pixels.set([shade, shade, shade, 255], (y * size + x) * 4);
    }
  }
  return pixels;
}
