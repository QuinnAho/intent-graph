// lane 23 round 2: a change inside a concept moves no box of the top level left or up. the top level keeps the places
// the engine gave it at the load, and a box that grew pushes what it now covers down or right (lane 18's rule).
// real elk on the top level of this repo's spec block, the probe's numbers (see the lane note's round 2 builder notes).
import { describe, expect, it } from 'vitest';

import { runLayout, type LayoutEdgeInput } from '../src/graph/layout/index.js';
import { keepTop, TopAnchors, type TopBox, type TopTuning } from '../src/graph/layout/keep-top.js';
import { FOLD_TUNING, LAYOUT_TUNING, STEADY_TUNING } from '../src/graph/view-tuning.js';

// the 10 boxes and 4 wires the engine was handed at the top level of this repo's copy before any accept
const HOME: ReadonlyArray<{ id: string; width: number; height: number }> = [
  { id: 'k-event-log', width: 420, height: 148 },
  { id: 'k-no-direct', width: 420, height: 184 },
  { id: 'k-occ', width: 420, height: 112 },
  { id: 'k-shadow', width: 420, height: 148 },
  { id: 'c-orchestration', width: 498, height: 452 },
  { id: 'c-example', width: 498, height: 380 },
  { id: 'c-faithfulness', width: 498, height: 434 },
  { id: 'c-plugin-first', width: 498, height: 416 },
  { id: 'c-store', width: 498, height: 434 },
  { id: 'c-loop', width: 498, height: 470 },
];
const WIRES: LayoutEdgeInput[] = [
  { id: 'w1', source: 'k-event-log', target: 'c-store' },
  { id: 'w2', source: 'k-no-direct', target: 'c-orchestration' },
  { id: 'w3', source: 'k-occ', target: 'c-orchestration' },
  { id: 'w4', source: 'k-shadow', target: 'c-loop' },
];
// the root fold box is a band of its own below the rest, where the probe found it
const ROOT: TopBox = { id: 'root-fold', position: { x: 30, y: 1496 }, size: { width: FOLD_TUNING.boxWidth, height: FOLD_TUNING.boxHeight } };
const ON: TopTuning = { topStays: true, gapPx: STEADY_TUNING.gapPx };
const OFF: TopTuning = { topStays: false, gapPx: STEADY_TUNING.gapPx };

/** the engine's top level for these heights, as the loader runs it */
async function engine(heights: Readonly<Record<string, number>> = {}): Promise<TopBox[]> {
  const nodes = HOME.map((b) => ({ id: b.id, width: b.width, height: heights[b.id] ?? b.height }));
  const placed = await runLayout(nodes, WIRES);
  return [...nodes.map((n) => ({ id: n.id, position: { x: placed.find((p) => p.id === n.id)!.x, y: placed.find((p) => p.id === n.id)!.y }, size: { width: n.width, height: n.height } })), ROOT];
}

/** how far each box moved from a to b, only the ones that moved */
function moves(a: ReadonlyMap<string, { x: number; y: number }>, b: ReadonlyMap<string, { x: number; y: number }>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [id, p] of a) {
    const q = b.get(id)!;
    if (q.x !== p.x || q.y !== p.y) out[id] = [Math.round(q.x - p.x), Math.round(q.y - p.y)];
  }
  return out;
}
const placesOf = (boxes: ReadonlyArray<TopBox>): Map<string, { x: number; y: number }> => new Map(boxes.map((b) => [b.id, { ...b.position }]));

describe('keepTop, the top level through an accept', () => {
  it('the engine alone packs again: one accept in orchestration moves it 1058 px left (the fault, switch off)', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), OFF);
    const after = anchors.place('0', await engine({ 'c-orchestration': 620 }), OFF);
    const m = moves(home, after);
    console.warn(`switch off, accept in orchestration: ${JSON.stringify(m)}`);
    expect(m['c-orchestration']).toEqual([-1058, 490]);
  });

  it('with the top kept: the accept in orchestration moves nothing, the concept keeps x, y and width', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), ON);
    const after = anchors.place('0', await engine({ 'c-orchestration': 620 }), ON);
    // by hand: orchestration stands at 1628, 484 and nothing stands under it, so it grows into air
    console.warn(`kept, accept in orchestration: ${JSON.stringify(moves(home, after))}`);
    expect(moves(home, after)).toEqual({});
    expect(after.get('c-orchestration')).toEqual(home.get('c-orchestration'));
  });

  it('then one in plugin-first: the two concepts under it move down 168, nothing moves left or up', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), ON);
    const after = anchors.place('0', await engine({ 'c-orchestration': 620, 'c-plugin-first': 584 }), ON);
    // by hand: plugin-first's foot goes 446 to 614. the store under it kept 38 px at home, so 614 + 38 = 652, down 168.
    // the loop under the store kept 38 too, 652 + 434 + 38 = 1124, down 168. faithfulness beside it already had 20 px
    const m = moves(home, after);
    console.warn(`kept, then plugin-first: ${JSON.stringify(m)}`);
    expect(m).toEqual({ 'c-store': [0, 168], 'c-loop': [0, 168] });
  });

  it('an undo puts every box back, 0 px', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), ON);
    anchors.place('0', await engine({ 'c-orchestration': 620, 'c-plugin-first': 584 }), ON);
    anchors.place('0', await engine({ 'c-orchestration': 620 }), ON);
    const back = anchors.place('0', await engine(), ON);
    expect(moves(home, back)).toEqual({});
  });

  it('a concept that shrinks moves nothing, the boxes under it stay where they stood', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), ON);
    const after = anchors.place('0', await engine({ 'c-plugin-first': 380 }), ON);
    expect(moves(home, after)).toEqual({});
  });

  it('five accepts, two concepts: never a move left or up, and every box that moved went one way', async () => {
    const anchors = new TopAnchors();
    const home = anchors.place('0', await engine(), ON);
    const steps: Array<Record<string, number>> = [
      { 'c-orchestration': 620 },
      { 'c-orchestration': 620, 'c-plugin-first': 584 },
      { 'c-orchestration': 770, 'c-plugin-first': 584 },
      { 'c-orchestration': 920, 'c-plugin-first': 584 },
      { 'c-orchestration': 920, 'c-plugin-first': 752 },
    ];
    for (const [i, h] of steps.entries()) {
      const after = anchors.place('0', await engine(h), ON);
      const m = moves(home, after);
      console.warn(`kept, accept ${i + 1}: ${JSON.stringify(m)}`);
      for (const [id, [dx, dy]] of Object.entries(m)) {
        expect(dx >= 0 && dy >= 0, `${id} moved ${dx}, ${dy}`).toBe(true);
        expect(dx === 0 || dy === 0, `${id} moved ${dx}, ${dy}`).toBe(true);
      }
      expect(after.get('c-orchestration')).toEqual(home.get('c-orchestration'));
      expect(after.get('c-plugin-first')).toEqual(home.get('c-plugin-first'));
    }
  });

  it('a box added to or taken from the top level lets the engine lay it out again, and that is the new anchor', async () => {
    const anchors = new TopAnchors();
    const home = await engine();
    anchors.place('0', home, ON);
    const fewer = home.filter((b) => b.id !== 'root-fold');
    const moved = fewer.map((b) => ({ ...b, position: { x: b.position.x + 7, y: b.position.y } }));
    expect(keepTop(home, moved, ON.gapPx)).toBeNull();
    const placed = anchors.place('0', moved, ON);
    expect(placed).toEqual(placesOf(moved));
    // the next change inside keeps the new anchor
    const grown = moved.map((b) => (b.id === 'c-orchestration' ? { ...b, size: { width: 498, height: 620 } } : b));
    expect(anchors.place('0', grown, ON).get('c-orchestration')).toEqual(placesOf(moved).get('c-orchestration'));
  });

  it('a load starts over: after clear the engine places are taken as they are', async () => {
    const anchors = new TopAnchors();
    anchors.place('0', await engine(), ON);
    anchors.clear();
    const fresh = await engine({ 'c-orchestration': 620 });
    expect(anchors.place('0', fresh, ON)).toEqual(placesOf(fresh));
  });

  it('blocks keep their own anchors', async () => {
    const anchors = new TopAnchors();
    const home = await engine();
    anchors.place('0', home, ON);
    const other: TopBox[] = [{ id: 'code-a', position: { x: 0, y: 0 }, size: { width: 100, height: 40 } }];
    expect(anchors.place('1', other, ON)).toEqual(placesOf(other));
    expect(anchors.place('0', await engine({ 'c-orchestration': 620 }), ON).get('c-orchestration')).toEqual(placesOf(home).get('c-orchestration'));
  });

  it('the switch is on in the tuning', () => {
    expect(LAYOUT_TUNING.topStays).toBe(true);
  });
});
