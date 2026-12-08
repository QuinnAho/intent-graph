// lane 22, part b: the page hands react flow the same object for every node and wire that did not change.
import { NodeChangeset, type Edge, type Node } from '@xyflow/react';
import { describe, expect, it } from 'vitest';

import { hoverHolder } from '../src/graph/edges/wire-context.js';
import { deepEqual, keepEqual, keepMoved, keepShallow, onlySelectionDiffers, shallowEqual } from '../src/graph/same-objects.js';
import { useGraphStore } from '../src/store/graph-slice.js';

const node = (id: string, label: string, x = 0, extra: Partial<Node> = {}): Node => ({
  id,
  type: 'intent',
  position: { x, y: 0 },
  data: { label, marks: ['drift'], status: { pending: 1 } },
  width: 100,
  height: 40,
  ...extra,
});

describe('shallowEqual and deepEqual', () => {
  it('shallow compares the fields by identity, deep compares them by value', () => {
    const data = { label: 'a' };
    expect(shallowEqual({ id: 'a', data }, { id: 'a', data })).toBe(true);
    expect(shallowEqual({ id: 'a', data }, { id: 'a', data: { label: 'a' } })).toBe(false);
    expect(shallowEqual({ id: 'a' }, { id: 'a', hidden: undefined })).toBe(false);
    expect(deepEqual({ id: 'a', data }, { id: 'a', data: { label: 'a' } })).toBe(true);
    expect(deepEqual(node('a', 'one'), node('a', 'one'))).toBe(true);
    expect(deepEqual(node('a', 'one'), node('a', 'two'))).toBe(false);
    expect(deepEqual(node('a', 'one'), node('a', 'one', 5))).toBe(false);
    expect(deepEqual({ k: [1, 2] }, { k: [1, 2, 3] })).toBe(false);
    expect(deepEqual({ k: [1, 2] }, { k: { 0: 1, 1: 2 } })).toBe(false);
    expect(deepEqual({ k: undefined }, {})).toBe(false);
    // a set or a map is only equal to itself, so a change inside one is never missed
    const s = new Set([1]);
    expect(deepEqual({ s }, { s })).toBe(true);
    expect(deepEqual({ s }, { s: new Set([1]) })).toBe(false);
  });
});

describe('keepEqual, for a graph handed to the store', () => {
  it('a one-label update gives one new object and keeps the rest', () => {
    const prev = [node('a', 'one'), node('b', 'two'), node('c', 'three')];
    const next = [node('a', 'one'), node('b', 'TWO'), node('c', 'three')];
    const out = keepEqual(prev, next);
    expect(out[0]).toBe(prev[0]);
    expect(out[1]).toBe(next[1]);
    expect(out[2]).toBe(prev[2]);
    expect(out).not.toBe(prev);
  });

  it('an update that changes nothing gives the old list itself', () => {
    const prev = [node('a', 'one'), node('b', 'two')];
    expect(keepEqual(prev, [node('a', 'one'), node('b', 'two')])).toBe(prev);
  });

  it('a moved, resized, refolded or reparented node is new, an added one is new, a removed one is gone', () => {
    const prev = [node('a', 'one'), node('b', 'two'), node('c', 'three'), node('d', 'four'), node('e', 'five')];
    const next = [
      node('a', 'one', 10),
      node('b', 'two', 0, { height: 60 }),
      node('c', 'three', 0, { hidden: true }),
      node('d', 'four', 0, { parentId: 'x' }),
      node('f', 'six'),
    ];
    const out = keepEqual(prev, next);
    for (let i = 0; i < next.length; i++) expect(out[i]).toBe(next[i]);
    expect(out.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd', 'f']);
  });

  it('keeps the order of the new list, and wires by value too', () => {
    const prev = [node('a', 'one'), node('b', 'two')];
    const out = keepEqual(prev, [node('b', 'two'), node('a', 'one')]);
    expect(out[0]).toBe(prev[1]);
    expect(out[1]).toBe(prev[0]);
    expect(out).not.toBe(prev);
    const wire = (id: string, target: string): Edge => ({ id, source: 's', target, data: { kind: 'realizes' } });
    const wires = [wire('w1', 't'), wire('w2', 't')];
    const nextWires = keepEqual(wires, [wire('w1', 't'), wire('w2', 'u')]);
    expect(nextWires[0]).toBe(wires[0]);
    expect(nextWires[1]).not.toBe(wires[1]);
    expect(nextWires[1]?.target).toBe('u');
  });

  it('a select of two nodes changes two objects, and the store keeps the rest', () => {
    const prev = [node('a', 'one', 0, { selected: true }), node('b', 'two'), node('c', 'three')];
    // react flow's own changeset (13 dropped applyNodeChanges), as App.tsx applies it on a click: a new object only for a node it changes
    const picked = new NodeChangeset<Node>([
      { id: 'a', type: 'select', selected: false },
      { id: 'b', type: 'select', selected: true },
    ]).applyTo([...prev]);
    expect(picked[0]).not.toBe(prev[0]);
    expect(picked[1]).not.toBe(prev[1]);
    expect(picked[2]).toBe(prev[2]);
    const out = keepEqual(prev, picked);
    expect(out[0]?.selected).toBe(false);
    expect(out[1]?.selected).toBe(true);
    expect(out[2]).toBe(prev[2]);
  });
});

describe('the store keeps equal objects on every setGraph', () => {
  it('a graph built again with one title changed gives one new node, the same wires and nothing else new', () => {
    const wire: Edge = { id: 'w', source: 'a', target: 'b', data: { kind: 'realizes' } };
    useGraphStore.getState().setGraph([node('a', 'one'), node('b', 'two')], [wire]);
    const first = useGraphStore.getState();
    useGraphStore.getState().setGraph([node('a', 'one'), node('b', 'TWO')], [{ ...wire, data: { kind: 'realizes' } }]);
    const second = useGraphStore.getState();
    expect(second.nodes[0]).toBe(first.nodes[0]);
    expect(second.nodes[1]).not.toBe(first.nodes[1]);
    expect((second.nodes[1]?.data as { label: string }).label).toBe('TWO');
    expect(second.edges).toBe(first.edges);
    expect(second.status).toBe('ready');
  });
});

describe('keepShallow, for what the canvas builds from the store', () => {
  it('keeps an object built again from the same parts, and the list when all are kept', () => {
    const src = [node('a', 'one'), node('b', 'two')];
    const build = (ns: ReadonlyArray<Node>): Node[] => ns.map((n) => ({ ...n, zIndex: 1 }));
    const first = build(src);
    expect(keepShallow(first, build(src))).toBe(first);
    const changed = [src[0]!, { ...src[1]!, selected: true }];
    const second = keepShallow(first, build(changed));
    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
    expect(second[1]?.selected).toBe(true);
  });
});

describe('keepMoved, round 2: a node that only moved carries the size react flow measured', () => {
  const sizes = new Map([['a', { width: 120, height: 44 }], ['b', { width: 90, height: 30 }]]);
  const measuredOf = (id: string): { width?: number; height?: number } | undefined => sizes.get(id);

  it('keeps what keepShallow keeps, and the list when all are kept', () => {
    const first = [node('a', 'one'), node('b', 'two')];
    expect(keepMoved(first, [...first], measuredOf)).toBe(first);
    const second = keepMoved(first, [first[0]!, { ...first[1]!, selected: true }], measuredOf);
    expect(second[0]).toBe(first[0]);
    expect(second[1]?.measured).toBeUndefined();
  });

  it('a node moved with the same data gives a new object with the measured size, its place the new one', () => {
    const first = [node('a', 'one', 0), node('b', 'two', 0)];
    // data rebuilt equal by value, only the place differs: the size cannot have changed
    const second = keepMoved(first, [node('a', 'one', 200), first[1]!], measuredOf);
    expect(second[0]).not.toBe(first[0]);
    expect(second[0]?.position).toEqual({ x: 200, y: 0 });
    expect(second[0]?.measured).toEqual({ width: 120, height: 44 });
    expect(second[1]).toBe(first[1]);
  });

  it('a node whose title, size, parent or look changed gets no size, so react flow measures it again', () => {
    const first = [node('a', 'one', 0)];
    expect(keepMoved(first, [node('a', 'two', 200)], measuredOf)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'two', 0)], measuredOf)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'one', 200, { width: 101 })], measuredOf)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'one', 200, { parentId: 'p' })], measuredOf)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'one', 200, { className: 'ig-drop-dim' })], measuredOf)[0]?.measured).toBeUndefined();
  });

  it('a new node, or one react flow has not measured, gets no size', () => {
    const first = [node('a', 'one', 0)];
    expect(keepMoved(first, [node('c', 'three', 0)], measuredOf)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'one', 200)], () => undefined)[0]?.measured).toBeUndefined();
    expect(keepMoved(first, [node('a', 'one', 200)], () => ({ width: 120 }))[0]?.measured).toBeUndefined();
  });

  it('a node that carries a size is kept as it is on the next build from the same parts, and moved again carries the size of now', () => {
    const first = [node('a', 'one', 0)];
    const moved = keepMoved(first, [node('a', 'one', 200)], measuredOf);
    const rebuilt = { ...moved[0]! };
    delete rebuilt.measured;
    const again = keepMoved(moved, [rebuilt], measuredOf);
    expect(again).toBe(moved);
    sizes.set('a', { width: 150, height: 44 });
    const third = keepMoved(moved, [node('a', 'one', 400)], measuredOf);
    expect(third[0]?.measured).toEqual({ width: 150, height: 44 });
    sizes.set('a', { width: 120, height: 44 });
  });
});

describe('hoverHolder', () => {
  it('tells its listeners when the hovered node changes, and only then', () => {
    const h = hoverHolder();
    let calls = 0;
    const stop = h.subscribe(() => (calls += 1));
    expect(h.get()).toBe(null);
    h.set('a');
    h.set('a');
    expect(h.get()).toBe('a');
    h.set(null);
    expect(calls).toBe(2);
    stop();
    h.set('b');
    expect(calls).toBe(2);
    expect(h.get()).toBe('b');
  });
});

describe('onlySelectionDiffers', () => {
  it('is true when only selected moved, false on any other change', () => {
    const prev = [node('a', 'one'), node('b', 'two')];
    expect(onlySelectionDiffers(prev, [{ ...prev[0]!, selected: true }, prev[1]!])).toBe(true);
    expect(onlySelectionDiffers(prev, [{ ...prev[0]!, selected: false }, prev[1]!])).toBe(true);
    expect(onlySelectionDiffers(prev, [{ ...prev[0]!, hidden: true }, prev[1]!])).toBe(false);
    // equal by value is not enough here: a rebuilt data object means the graph may have changed
    expect(onlySelectionDiffers(prev, [node('a', 'one'), prev[1]!])).toBe(false);
    expect(onlySelectionDiffers(prev, [prev[0]!])).toBe(false);
    expect(onlySelectionDiffers(prev, [prev[1]!, prev[0]!])).toBe(false);
  });
});
