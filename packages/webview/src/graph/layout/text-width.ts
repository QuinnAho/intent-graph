// how wide a piece of text draws, read from a canvas before anything is painted, so a proposal's title wraps in the
// layout as it does on screen (lane 18 polish). null where there is no canvas, as in the unit tests: the caller estimates.

let ctx: OffscreenCanvasRenderingContext2D | null | undefined;
let family = '';
const widths = new Map<string, number>();

export function canvasTextWidth(font: string): ((s: string) => number) | null {
  if (ctx === undefined) ctx = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  if (!ctx || typeof document === 'undefined') return null;
  // the page's own family, read once it is there
  if (family === '') family = getComputedStyle(document.body).fontFamily;
  if (family === '') return null;
  const c = ctx;
  const full = `${font} ${family}`;
  return (s) => {
    const key = `${full}|${s}`;
    let w = widths.get(key);
    if (w === undefined) {
      c.font = full;
      w = c.measureText(s).width;
      widths.set(key, w);
    }
    return w;
  };
}
