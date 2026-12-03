/** Each palette slot uses a distinct cut on both the altar and the rune keys. */
export const RUNES = [
  { name: 'orange', color: '#ff6b00', path: 'M32 8 49 36 32 55 15 36Z M24 35h16' },
  { name: 'purple', color: '#8b00ff', path: 'M17 13 47 51 M47 13 17 51 M32 10v44' },
  { name: 'green', color: '#00ff41', path: 'M32 55V12 M15 21l17 16 17-16 M17 36l15 11 15-11' },
  { name: 'red', color: '#ff0040', path: 'M32 9v46 M17 16l27 12-27 12 27 12' },
  { name: 'yellow', color: '#ffff00', path: 'M13 39 32 12 51 39 M18 39h28 M24 50h16' },
  { name: 'cyan', color: '#00cfff', path: 'M17 21 32 12 47 21 47 43 32 52 17 43Z M18 32h28' },
  { name: 'pink', color: '#ff69b4', path: 'M17 49V17l15 14 15-14v32 M32 30v23' },
  { name: 'white', color: '#ffffff', path: 'M32 9 50 32 32 55 14 32Z M32 23v18 M24 32h16' },
] as const;

export function drawRune(path: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const glyph = new Path2D(path);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#30251f';
    ctx.stroke(glyph);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke(glyph);
  }
  return canvas;
}
