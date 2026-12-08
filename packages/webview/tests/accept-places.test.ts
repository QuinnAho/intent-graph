// lane 23: a declared box added to a concept, or taken away, moves only what stands under it.
// real elk, no mock: the fault was in elk's packing of unwired children (see the lane note's builder notes).
import type { Node } from '@xyflow/react';
import { describe, expect, it } from 'vitest';

import { inBoxOptions, type InBoxTuning } from '../src/graph/layout/in-box.js';
import { runLayout } from '../src/graph/layout/index.js';
import { layoutNested, type Placement, type RunLayout } from '../src/graph/layout/nested.js';
import { LAYOUT_TUNING, VIEW_TUNING } from '../src/graph/view-tuning.js';

// the example's declared children with the sheet's proposals accepted, heights as the probe measured them (420 wide)
const HEIGHTS = [94, 94, 94, 112, 94, 148, 112, 130, 94];
const WIDTH = 420;
const kid = (i: number): string => `intent-${i}`;

async function layout(kids: ReadonlyArray<number>, t: InBoxTuning): Promise<Map<string, Placement>> {
  const nodes: Node[] = [
    { id: 'concept', type: 'concept', position: { x: 0, y: 0 }, data: {} },
    ...kids.map((i): Node => ({ id: kid(i), type: 'intent', parentId: 'concept', position: { x: 0, y: 0 }, data: {} })),
  ];
  const size = (n: Node): { width: number; height: number } => (n.id === 'concept' ? { width: WIDTH, height: 72 } : { width: WIDTH, height: HEIGHTS[Number(n.id.slice(7))]! });
  const options = inBoxOptions(t);
  const run: RunLayout = (n, e, inBox) => runLayout(n, e, inBox === true ? { elkOptions: options } : undefined);
  return layoutNested(nodes, [], size, run, VIEW_TUNING);
}
const on: InBoxTuning = LAYOUT_TUNING;
const off: InBoxTuning = { ...LAYOUT_TUNING, boxOneColumn: false };
const columns = (p: Map<string, Placement>, kids: ReadonlyArray<number>): number[] => [...new Set(kids.map((i) => p.get(kid(i))!.position.x))];
const width = (p: Map<string, Placement>): number => p.get('concept')!.size!.width;

/** every old child either stays or moves straight down by the new box's height plus the gap under it */
function movedBy(before: Map<string, Placement>, after: Map<string, Placement>, kids: ReadonlyArray<number>): number[] {
  return kids.map((i) => {
    const a = before.get(kid(i))!.position;
    const b = after.get(kid(i))!.position;
    expect(b.x).toBe(a.x);
    return b.y - a.y;
  });
}

describe('places that stay put through an accept', () => {
  it('the second to the ninth child added one by one keep one column, only the boxes under the new one move down', async () => {
    let prev = await layout([0], on);
    const conceptWidth = width(prev);
    for (let k = 2; k <= HEIGHTS.length; k++) {
      const kids = [...Array(k).keys()];
      const next = await layout(kids, on);
      const old = kids.slice(0, -1);
      const shifts = movedBy(prev, next, old);
      const added = next.get(kid(k - 1))!.position.y;
      // the gap is the one standing between the new box and the box under it, when there is one
      const under = old.filter((i) => next.get(kid(i))!.position.y > added).map((i) => next.get(kid(i))!.position.y);
      const step = under.length > 0 ? Math.min(...under) - added : 0;
      console.warn(`child ${k} (h ${HEIGHTS[k - 1]}) at y ${added}, shifts ${shifts.join(' ')}, step ${step}, columns ${columns(next, kids).join('/')}, concept ${width(next)} by ${next.get('concept')!.size!.height}`);
      expect(columns(next, kids)).toHaveLength(1);
      expect(width(next)).toBe(conceptWidth);
      for (const [j, i] of old.entries()) {
        const wasBelow = prev.get(kid(i))!.position.y >= added;
        expect(shifts[j]).toBe(wasBelow ? step : 0);
      }
      if (under.length > 0) expect(step).toBeGreaterThan(HEIGHTS[k - 1]!);
      prev = next;
    }
  });

  it('one taken away moves only the boxes under it up, and putting it back (an undo) gives every place back to 0 px', async () => {
    const all = [...HEIGHTS.keys()];
    const full = await layout(all, on);
    const gone = 3;
    const rest = all.filter((i) => i !== gone);
    const less = await layout(rest, on);
    const at = full.get(kid(gone))!.position.y;
    const shifts = movedBy(full, less, rest);
    console.warn(`took intent-${gone} (h ${HEIGHTS[gone]}) away from y ${at}: shifts ${shifts.join(' ')}`);
    const up = shifts.filter((s) => s !== 0);
    expect(new Set(up).size).toBeLessThanOrEqual(1);
    for (const [j, i] of rest.entries()) expect(shifts[j]).toBe(full.get(kid(i))!.position.y > at ? up[0] : 0);
    expect(-(up[0] ?? 0)).toBeGreaterThan(HEIGHTS[gone]!);
    const back = await layout(all, on);
    for (const i of all) expect(back.get(kid(i))).toEqual(full.get(kid(i)));
    expect(back.get('concept')).toEqual(full.get('concept'));
  });

  it('the switch off gives back elk packing: two columns from the seventh child, as the probe measured', async () => {
    const six = await layout([...Array(6).keys()], off);
    const seven = await layout([...Array(7).keys()], off);
    console.warn(`switch off: six children ${columns(six, [...Array(6).keys()]).length} column(s) ${width(six)} wide, seven ${columns(seven, [...Array(7).keys()]).length} ${width(seven)} wide`);
    expect(columns(six, [...Array(6).keys()])).toHaveLength(1);
    expect(columns(seven, [...Array(7).keys()])).toHaveLength(2);
    expect(width(seven)).toBe(938);
  });

  it('the switch reads as options for the box level only', () => {
    expect(inBoxOptions(on)).toEqual({ 'elk.aspectRatio': String(LAYOUT_TUNING.boxAspectRatio) });
    expect(inBoxOptions(off)).toEqual({});
  });
});
