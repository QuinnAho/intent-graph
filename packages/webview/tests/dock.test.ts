// lane 20: the rules behind the details dock. expected values worked by hand from the tuning.
import type { Node } from '@xyflow/react';
import { describe, expect, it } from 'vitest';

import { codeFacts, dockOnlyChange, dockWidth, idleView, isDockKey, onlySelected, panelPlace, selectedCount } from '../src/app/dock-model.js';
import { freeArea, shareInside, viewInDock } from '../src/graph/keep-in-view.js';
import { DOCK_TUNING, PANEL_TUNING } from '../src/graph/view-tuning.js';

const rules = { on: true, fromPx: 900, sheetBelowPx: 600 };
const node = (id: string, type: string, selected = false, data: Record<string, unknown> = {}): Node => ({ id, type, selected, position: { x: 0, y: 0 }, data });
const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });
const calm = { typing: false, menuOpen: false, renameOpen: false, place: 'dock' as const };

describe('panelPlace', () => {
  it('docks from fromPx up and is the sheet under it, so 600 to 900 moves from the side panel to the sheet', () => {
    expect(panelPlace(1440, rules)).toBe('dock');
    expect(panelPlace(900, rules)).toBe('dock');
    expect(panelPlace(899, rules)).toBe('sheet');
    expect(panelPlace(700, rules)).toBe('sheet');
    expect(panelPlace(480, rules)).toBe('sheet');
  });

  it('with the dock off gives the rule before lane 20: the float from 600 up, the sheet under it', () => {
    const off = { ...rules, on: false };
    expect(panelPlace(1440, off)).toBe('float');
    expect(panelPlace(700, off)).toBe('float');
    expect(panelPlace(600, off)).toBe('float');
    expect(panelPlace(599, off)).toBe('sheet');
  });

  it('the tuning starts with the dock on, 380 wide from 900 px, a 28 px rail', () => {
    expect(DOCK_TUNING.on).toBe(true);
    expect(DOCK_TUNING.fromPx).toBe(900);
    expect(DOCK_TUNING.width).toBe(PANEL_TUNING.width);
    expect(DOCK_TUNING.railPx).toBe(28);
  });
});

describe('dockWidth', () => {
  it('is the width open, the rail folded, and nothing where there is no dock', () => {
    const t = { width: 380, railPx: 28 };
    expect(dockWidth('dock', false, t)).toBe(380);
    expect(dockWidth('dock', true, t)).toBe(28);
    expect(dockWidth('sheet', false, t)).toBe(0);
    expect(dockWidth('float', true, t)).toBe(0);
  });
});

describe('dockOnlyChange', () => {
  it('is true only for a fold or an open of the dock while it stays the dock', () => {
    expect(dockOnlyChange({ place: 'dock', folded: false }, { place: 'dock', folded: true })).toBe(true);
    expect(dockOnlyChange({ place: 'dock', folded: true }, { place: 'dock', folded: false })).toBe(true);
    // the same fold state: a resize of the window, which may fit again as before
    expect(dockOnlyChange({ place: 'dock', folded: false }, { place: 'dock', folded: false })).toBe(false);
    // crossing fromPx is a resize of the window too
    expect(dockOnlyChange({ place: 'sheet', folded: false }, { place: 'dock', folded: true })).toBe(false);
    expect(dockOnlyChange({ place: 'dock', folded: true }, { place: 'sheet', folded: false })).toBe(false);
  });
});

describe('isDockKey', () => {
  it('takes the tuned key in either case, alone, in the dock', () => {
    expect(isDockKey(key('d'), calm, 'd')).toBe(true);
    expect(isDockKey(key('D'), calm, 'd')).toBe(true);
    expect(isDockKey(key('f'), calm, 'd')).toBe(false);
  });

  it('leaves it to the field, the menu, the rename, a modifier, and to places with no dock', () => {
    expect(isDockKey(key('d'), { ...calm, typing: true }, 'd')).toBe(false);
    expect(isDockKey(key('d'), { ...calm, menuOpen: true }, 'd')).toBe(false);
    expect(isDockKey(key('d'), { ...calm, renameOpen: true }, 'd')).toBe(false);
    expect(isDockKey(key('d', { ctrlKey: true }), calm, 'd')).toBe(false);
    expect(isDockKey(key('d', { metaKey: true }), calm, 'd')).toBe(false);
    expect(isDockKey(key('d', { altKey: true }), calm, 'd')).toBe(false);
    expect(isDockKey(key('d'), { ...calm, place: 'sheet' }, 'd')).toBe(false);
    expect(isDockKey(key('d'), { ...calm, place: 'float' }, 'd')).toBe(false);
  });
});

describe('what the dock shows when the editor has nothing', () => {
  const a = node('a', 'intent', true);
  const c = node('c', 'code_module', true, { label: 'math.ts', path: 'src/math.ts', language: 'ts' });
  const b = node('b', 'intent');

  it('reads the one selected node and the count, the same object as the store holds', () => {
    expect(onlySelected([a, b])).toBe(a);
    expect(onlySelected([b])).toBeNull();
    expect(onlySelected([a, c])).toBeNull();
    expect(selectedCount([a, b, c])).toBe(2);
    expect(selectedCount([b])).toBe(0);
  });

  it('is empty with nothing, a code view for one code node, a count for several', () => {
    expect(idleView(0, null)).toEqual({ kind: 'empty' });
    expect(idleView(1, c)).toEqual({ kind: 'code', node: c });
    expect(idleView(3, null)).toEqual({ kind: 'many', count: 3 });
    // one spec node is the editor's, the idle view is only seen in the moment before it takes it
    expect(idleView(1, a)).toEqual({ kind: 'empty' });
  });

  it('names a code file by its label, kind with language, and path', () => {
    expect(codeFacts(c)).toEqual({ name: 'math.ts', kind: 'Code file, ts', path: 'src/math.ts' });
    const s = node('s', 'code_symbol', true, { label: 'add', qualifiedName: 'src/math.ts#add', symbolKind: 'function' });
    expect(codeFacts(s)).toEqual({ name: 'add', kind: 'Code symbol, function', path: 'src/math.ts#add' });
    expect(codeFacts(node('bare', 'code_module'))).toEqual({ name: 'bare', kind: 'Code file', path: null });
  });
});

describe('viewInDock', () => {
  const canvas = { width: 1060, height: 800 };
  const view = { x: 0, y: 0, zoom: 1 };

  it('never moves the view for a person\'s click, wherever the node is', () => {
    expect(viewInDock({ x: 100, y: 100, width: 300, height: 80 }, view, canvas, false)).toBeNull();
    expect(viewInDock({ x: 5000, y: 5000, width: 300, height: 80 }, view, canvas, false)).toBeNull();
  });

  it('leaves a page pick alone while half of it shows in the canvas, no room kept for a panel', () => {
    // the box runs 860 to 1160, the free area to 1060 - 24 = 1036: 176 of 300 shows, 0.587, over half
    const half = { x: 860, y: 100, width: 300, height: 80 };
    expect(shareInside(half, view, freeArea(canvas, false))).toBeCloseTo(176 / 300, 3);
    expect(viewInDock(half, view, canvas, true)).toBeNull();
  });

  it('brings a far page pick to the middle of the canvas at the same zoom', () => {
    const far = { x: 3000, y: 2000, width: 300, height: 80 };
    const v = viewInDock(far, view, canvas, true)!;
    // the free area is 24 to 1036 across and 24 to 776 down, its middle 530, 400
    expect(v.zoom).toBe(1);
    expect(v.x).toBeCloseTo(530 - 3150, 6);
    expect(v.y).toBeCloseTo(400 - 2040, 6);
  });
});
