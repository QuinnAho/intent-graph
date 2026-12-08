// the graph keeps the selected node clear of the edit panel.
import { describe, expect, it } from 'vitest';

import { freeArea, shareInside, viewToClearPanel, viewToShowPick, type Box } from '../src/graph/keep-in-view.js';
import { PANEL_TUNING } from '../src/graph/view-tuning.js';
import { useUiStore } from '../src/store/ui-slice.js';

const canvas = { width: 1280, height: 800 };
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const screen = (n: Box, v: { x: number; y: number; zoom: number }): Box => ({ x: n.x * v.zoom + v.x, y: n.y * v.zoom + v.y, width: n.width * v.zoom, height: n.height * v.zoom });
const panel: Box = { x: 1280 - 380 - 12, y: 12, width: 380, height: 776 };

describe('viewToClearPanel', () => {
  it('leaves the view alone when the node is already in the free area', () => {
    expect(viewToClearPanel({ x: 100, y: 100, width: 300, height: 60 }, { x: 0, y: 0, zoom: 1 }, canvas)).toBeNull();
  });

  it('moves a node that sits under the panel so the two do not overlap', () => {
    const node = { x: 900, y: 300, width: 300, height: 60 };
    const v = viewToClearPanel(node, { x: 0, y: 0, zoom: 1 }, canvas);
    expect(v).not.toBeNull();
    expect(overlaps(screen(node, v!), panel)).toBe(false);
  });

  it('zooms out for a node wider than the free area, and never zooms in', () => {
    const node = { x: 0, y: 0, width: 1400, height: 600 };
    const v = viewToClearPanel(node, { x: 0, y: 0, zoom: 1 }, canvas)!;
    expect(v.zoom).toBeLessThan(1);
    const s = screen(node, v);
    expect(overlaps(s, panel)).toBe(false);
    expect(s.x).toBeGreaterThanOrEqual(freeArea(canvas, true).x - 0.001);
    expect(viewToClearPanel({ x: 1800, y: 300, width: 100, height: 40 }, { x: 0, y: 0, zoom: 0.5 }, canvas)!.zoom).toBe(0.5);
  });
});

// lane 18, measured in e2e-readable at 1440 by 900 on the fourth accept: the canvas is 801 high, the click on the
// fourth proposal panned the view to y -650.25, then the accept laid the concept (at 30,30) out in two columns with
// the new intent at 54,436 in it. so the intent stood at y 466 - 650.25 = -184.25 on the canvas, undrawn.
// worked by hand: free area x 24 w 1004, y 24 h 753, the pan centres it at y 24 + 376.5 - (466 + 36.5) = -102.
describe('the page brings a node it just picked into view', () => {
  it('asks the canvas once per pick, and the panel rule moves the fourth accepted intent back in', () => {
    const ui = useUiStore.getState();
    ui.pickInView('intent-readable-proposal-4-for-the-calculator');
    const first = useUiStore.getState().viewPick;
    ui.pickInView('intent-readable-proposal-4-for-the-calculator');
    const second = useUiStore.getState().viewPick;
    const canvas1440 = { width: 1440, height: 801 };
    const accepted: Box = { x: 84, y: 466, width: 420, height: 73 };
    const late = { x: 232, y: -650.25, zoom: 1 };
    const next = viewToClearPanel(accepted, late, canvas1440);
    const s = screen(accepted, next!);
    console.warn(`pick ${JSON.stringify(first)} then seq ${second?.seq}; intent at y ${accepted.y + late.y} before, pan ${JSON.stringify(next)}, then at y ${s.y} to ${s.y + s.height}`);
    expect(first).toEqual({ id: 'intent-readable-proposal-4-for-the-calculator', seq: (second?.seq ?? 0) - 1 });
    expect(next).toEqual({ zoom: 1, x: 232, y: -102 });
    const free = freeArea(canvas1440, true);
    expect(s.y).toBeGreaterThanOrEqual(free.y);
    expect(s.y + s.height).toBeLessThanOrEqual(free.y + free.height);
  });
});

// lane 23: a page pick pans only when less than half of the box shows. at 1280 by 800 with the panel open the free
// area is x 24 to 868 (1280 - 380 - 12 - 20), y 24 to 776. a 400 by 100 box at zoom 1:
// at x 668 it shows 200 of 400 across, half, so no pan. at x 669 it shows 199, under half, so the panel rule pans.
describe('the page pick pans only when less than half shows', () => {
  it('keeps the view at half or more, pans under half, and a click still asks for the whole box', () => {
    const free = freeArea(canvas, true);
    const view = { x: 0, y: 0, zoom: 1 };
    const right = free.x + free.width;
    const half: Box = { x: right - 200, y: 300, width: 400, height: 100 };
    const less: Box = { ...half, x: right - 199 };
    console.warn(`free area x ${free.x} to ${right}, share at x ${half.x} ${shareInside(half, view, free)}, at x ${less.x} ${shareInside(less, view, free)}, rule ${PANEL_TUNING.pickShowShare}`);
    expect(PANEL_TUNING.pickShowShare).toBe(0.5);
    expect(shareInside(half, view, free)).toBe(0.5);
    expect(viewToShowPick(half, view, canvas)).toBeNull();
    expect(viewToClearPanel(half, view, canvas)).not.toBeNull();
    expect(shareInside(less, view, free)).toBeCloseTo(199 / 400, 6);
    expect(viewToShowPick(less, view, canvas)).toEqual(viewToClearPanel(less, view, canvas));
    expect(viewToShowPick({ x: 100, y: -1000, width: 400, height: 100 }, view, canvas)).not.toBeNull();
  });
});
