// lane 18: placing a block from its home layout and what is open now. expected places worked out by hand.
import type { Node } from '@xyflow/react';
import { describe, expect, it } from 'vitest';

import { columnsOf, steadyLayout, type HomePlace, type SteadyTuning } from '../src/graph/layout/steady.js';

const n = (id: string, parentId?: string): Node => ({ id, position: { x: 0, y: 0 }, data: {}, ...(parentId ? { parentId } : {}) });
// small numbers so the sums are easy to follow. two rows before a second column.
const t: SteadyTuning = { groupPad: 10, groupHeader: 50, bandGap: 40, edgePad: 30, gapPx: 64, columnRows: 2, columnGapPx: 20, rowGapPx: 10 };
// concepts are 120 by 60 on their own, everything else 100 by 40
const sizeOf = (m: Node): { width: number; height: number } => (m.id === 'c' || m.id === 'd' ? { width: 120, height: 60 } : { width: 100, height: 40 });
const place = (x: number, y: number, width: number, height: number): HomePlace => ({ position: { x, y }, size: { width, height } });

// home: c at 30,30 holds i1 and i2 one under the other, 40 = 30 + 10 in and 80 = 30 + 50 down, i2 at 80 + 40 + 64 = 184.
// c is 150 wide (i1's right 140 + 10) and 234 tall (i2's foot 224 + 10), d sits 64 below it at 30 + 234 + 64 = 328.
const home = new Map<string, HomePlace>([
  ['c', place(30, 30, 150, 234)],
  ['i1', place(40, 80, 100, 40)],
  ['i2', place(40, 184, 100, 40)],
  ['d', place(30, 328, 120, 60)],
]);
const declared = [n('c'), n('i1', 'c'), n('i2', 'c'), n('d')];
const show = (label: string, out: Map<string, { position: { x: number; y: number }; size?: { width: number; height: number } }>): void => {
  // warn is the print the lint allows
  console.warn(`${label}: ${[...out].map(([id, p]) => `${id} ${p.position.x},${p.position.y}${p.size ? ` ${p.size.width}x${p.size.height}` : ''}`).join(' | ')}`);
};

describe('columnsOf', () => {
  it('one column up to the limit, then two of even length', () => {
    const cols = (k: number, limit: number): number[] => [0, 1].map((c) => columnsOf(k, limit).filter((s) => s.col === c).length);
    expect(cols(8, 8)).toEqual([8, 0]);
    expect(cols(9, 8)).toEqual([5, 4]);
    expect(cols(16, 8)).toEqual([8, 8]);
    expect(columnsOf(3, 2)).toEqual([{ col: 0, row: 0 }, { col: 0, row: 1 }, { col: 1, row: 0 }]);
  });
});

describe('steadyLayout', () => {
  it('gives home back to the pixel when nothing is open', () => {
    const out = steadyLayout({ nodes: declared, home, sizeOf, footOf: () => 0 }, t);
    show('home', out);
    for (const [id, h] of home) expect(out.get(id)!.position).toEqual(h.position);
    expect(out.get('c')!.size).toEqual({ width: 150, height: 234 });
  });

  it('an open intent pushes its sibling and the concept below, nothing else is laid out', () => {
    // i1 opens by 30 to 70 tall: i2 goes to 80 + 70 + 64 = 214, its foot 254, so c is 254 + 10 = 264 tall.
    // d goes to 30 + 264 + 64 = 358. c and i1 stay.
    const out = steadyLayout({ nodes: declared, home, sizeOf, footOf: (m) => (m.id === 'i1' ? 30 : 0) }, t);
    show('i1 open', out);
    expect(out.get('i1')).toEqual({ position: { x: 40, y: 80 }, size: { width: 100, height: 70 } });
    expect(out.get('i2')!.position).toEqual({ x: 40, y: 214 });
    expect(out.get('c')).toEqual({ position: { x: 30, y: 30 }, size: { width: 150, height: 264 } });
    expect(out.get('d')!.position).toEqual({ x: 30, y: 358 });
  });

  it('unfolded proposals go below the declared ones, in two columns past the limit', () => {
    // c has a fold row of 36 at its foot, at home too: c is 224 + 10 + 36 = 270 tall and d at 30 + 270 + 64 = 364.
    const folded = new Map(home);
    folded.set('c', place(30, 30, 150, 270));
    folded.set('d', place(30, 364, 120, 60));
    const nodes = [...declared, n('p1', 'c'), n('p2', 'c'), n('p3', 'c')];
    const out = steadyLayout({ nodes, home: folded, sizeOf, footOf: (m) => (m.id === 'c' ? 36 : 0) }, t);
    show('c unfolded', out);
    // 3 proposals, limit 2: p1 and p2 in the first column, p3 in the second. top 224 + 40 = 264, left 30 + 10 = 40.
    expect(out.get('p1')!.position).toEqual({ x: 40, y: 264 });
    expect(out.get('p2')!.position).toEqual({ x: 40, y: 314 });
    expect(out.get('p3')!.position).toEqual({ x: 160, y: 264 });
    // declared children stay. c: right 260 + 10 = 270 wide, foot 354 + 10 + 36 = 400 tall
    expect(out.get('i1')!.position).toEqual({ x: 40, y: 80 });
    expect(out.get('i2')!.position).toEqual({ x: 40, y: 184 });
    expect(out.get('c')).toEqual({ position: { x: 30, y: 30 }, size: { width: 270, height: 400 } });
    // d: 30 + 400 + 64 = 494
    expect(out.get('d')!.position).toEqual({ x: 30, y: 494 });
  });

  it('a held fold row keeps its home place and the proposals stand below it', () => {
    // c has a fold row of 36 at its foot at home, as above: 270 tall, the row's top at 270 - 36 = 234.
    const folded = new Map(home);
    folded.set('c', place(30, 30, 150, 270));
    folded.set('d', place(30, 364, 120, 60));
    const rowOf = (m: Node): number => (m.id === 'c' ? 36 : 0);
    const footOf = rowOf;
    const shut = steadyLayout({ nodes: declared, home: folded, sizeOf, footOf, rowOf }, t);
    show('c folded, held row', shut);
    // folded: home to the pixel, and no held row
    expect(shut.get('c')).toEqual({ position: { x: 30, y: 30 }, size: { width: 150, height: 270 } });
    const nodes = [...declared, n('p1', 'c'), n('p2', 'c'), n('p3', 'c')];
    const out = steadyLayout({ nodes, home: folded, sizeOf, footOf, rowOf }, t);
    show('c unfolded, held row', out);
    // the row stays at 234 and 150 wide, c's width at home. proposals from 234 + 36 + 10 = 280: p1 280, p2 280 + 40 + 10 = 330, p3 in the second column at 160
    expect(out.get('p1')!.position).toEqual({ x: 40, y: 280 });
    expect(out.get('p2')!.position).toEqual({ x: 40, y: 330 });
    expect(out.get('p3')!.position).toEqual({ x: 160, y: 280 });
    // c: 270 wide as before, foot 370 + 10 = 380 tall with no row under it. d at 30 + 380 + 64 = 474
    expect(out.get('c')).toEqual({ position: { x: 30, y: 30 }, size: { width: 270, height: 380 }, heldRow: { top: 234, width: 150 } });
    expect(out.get('d')!.position).toEqual({ x: 30, y: 474 });
    // i1 opens by 30: i2 goes to 214, its foot 254, so the row goes just under it to 264 and the proposals to 264 + 46 = 310
    const both = steadyLayout({ nodes, home: folded, sizeOf, footOf: (m) => (m.id === 'i1' ? 30 : footOf(m)), rowOf }, t);
    show('c unfolded, i1 open, held row', both);
    expect(both.get('c')!.heldRow).toEqual({ top: 264, width: 150 });
    expect(both.get('p1')!.position).toEqual({ x: 40, y: 310 });
  });

  it('a held row in a concept with no declared child stays where it was', () => {
    // e alone at home is 120 by 60 + 36 = 96, its row at 96 - 36 = 60. its one proposal at 60 + 36 + 10 = 106, left 30 + 10 = 40
    const lone = new Map([['e', place(30, 30, 120, 96)]]);
    const out = steadyLayout({ nodes: [n('e'), n('p1', 'e')], home: lone, sizeOf, footOf: (m) => (m.id === 'e' ? 36 : 0), rowOf: (m) => (m.id === 'e' ? 36 : 0) }, t);
    show('e unfolded, held row', out);
    expect(out.get('p1')!.position).toEqual({ x: 40, y: 106 });
    // e: right 140 + 10 = 150 wide, foot 146 + 10 = 156 tall
    expect(out.get('e')).toEqual({ position: { x: 30, y: 30 }, size: { width: 150, height: 156 }, heldRow: { top: 60, width: 120 } });
  });

  it('the same open set gives the same places, whatever came first', () => {
    const foot = (m: Node): number => (m.id === 'i1' || m.id === 'i2' ? 30 : 0);
    const a = steadyLayout({ nodes: declared, home, sizeOf, footOf: foot }, t);
    const b = steadyLayout({ nodes: [...declared].reverse(), home, sizeOf, footOf: foot }, t);
    show('both open', a);
    // i2 to 214 as above, its foot 214 + 70 = 284, c 294 tall, d at 30 + 294 + 64 = 388
    expect(a.get('d')!.position).toEqual({ x: 30, y: 388 });
    expect(new Map([...b].sort())).toEqual(new Map([...a].sort()));
  });

  it('proposals with no concept stand beside their fold box, from its top down', () => {
    // the root box f sits at 30,428, 320 by 44. its proposals start at 30 + 320 + 20 = 370, from y 428.
    // limit 2: q1 at 428, q2 at 428 + 40 + 10 = 478, q3 in the second column at 370 + 100 + 20 = 490.
    const withBox = new Map(home);
    withBox.set('f', place(30, 428, 320, 44));
    const nodes = [...declared, n('f'), n('q1'), n('q2'), n('q3')];
    const out = steadyLayout({ nodes, home: withBox, sizeOf, footOf: () => 0, freshBeside: 'f' }, t);
    show('root unfolded', out);
    expect(out.get('f')!.position).toEqual({ x: 30, y: 428 });
    expect(out.get('q1')!.position).toEqual({ x: 370, y: 428 });
    expect(out.get('q2')!.position).toEqual({ x: 370, y: 478 });
    expect(out.get('q3')!.position).toEqual({ x: 490, y: 428 });
    // i1 opens by 30: d goes to 358 as above, its foot 418, and f keeps its home gap of 40 under d, so 458.
    // q1 lies beside f and nothing grew above it, so the proposals stay.
    const open = steadyLayout({ nodes, home: withBox, sizeOf, footOf: (m) => (m.id === 'i1' ? 30 : 0), freshBeside: 'f' }, t);
    show('root unfolded, i1 open', open);
    expect(open.get('d')!.position).toEqual({ x: 30, y: 358 });
    expect(open.get('f')!.position).toEqual({ x: 30, y: 458 });
    expect(open.get('q1')!.position).toEqual({ x: 370, y: 428 });
  });
});
