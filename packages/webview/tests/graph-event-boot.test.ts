// the graph event carries the id of the server start. a restarted server counts versions from 1 again,
// so a patch must never land on a graph of another start, and an event of a new start is never skipped.
import { describe, expect, it } from 'vitest';

import type { GraphJsonEnvelope } from '../src/transport/graph-json-loader.js';
import { applyGraphEvents, heldFrom, isRepeatEvent, readGraphEvent, type GraphEvent, type GraphPatch, type HeldGraph } from '../src/transport/graph-patch.js';

const patch = (base: number): GraphPatch => ({ base, nodes: { put: [{ item: { id: 'a', title: 'new' } }], drop: [] }, edges: { put: [], drop: [] }, set: {}, unset: [] });
const held = (boot: string | undefined, version: number): HeldGraph => {
  const envelope = { nodes: [{ id: 'a', title: 'old' }], edges: [] } as unknown as GraphJsonEnvelope;
  return boot === undefined ? { version, envelope } : { boot, version, envelope };
};

describe('start id on graph events', () => {
  it('applyGraphEvents gives null when the start id differs, base and version lining up', () => {
    const ev: GraphEvent = { boot: 'bbbb', version: 3, patch: patch(2) };
    expect(applyGraphEvents(held('aaaa', 2), [ev])).toBeNull();
  });

  it('applies the same patch when the start id is the same, and keeps the id', () => {
    const ev: GraphEvent = { boot: 'aaaa', version: 3, patch: patch(2) };
    const out = applyGraphEvents(held('aaaa', 2), [ev]);
    expect(out?.version).toBe(3);
    expect(out?.boot).toBe('aaaa');
    expect(out?.envelope.nodes).toEqual([{ id: 'a', title: 'new' }]);
  });

  it('gives null when the page holds a graph with no start id and the event has one', () => {
    expect(applyGraphEvents(held(undefined, 2), [{ boot: 'bbbb', version: 3, patch: patch(2) }])).toBeNull();
  });

  it('an event with no start id behaves as before', () => {
    expect(applyGraphEvents(held('aaaa', 2), [{ version: 3, patch: patch(2) }])?.version).toBe(3);
    expect(applyGraphEvents(held(undefined, 2), [{ version: 3, patch: patch(2) }])?.version).toBe(3);
  });

  it('a new start in the middle of a run of events gives null', () => {
    const evs: GraphEvent[] = [{ boot: 'aaaa', version: 3, patch: patch(2) }, { boot: 'bbbb', version: 4, patch: patch(3) }];
    expect(applyGraphEvents(held('aaaa', 2), evs)).toBeNull();
  });

  it('readGraphEvent reads the start id and tolerates none', () => {
    expect(readGraphEvent('{"boot":"abc","version":2}')).toEqual({ boot: 'abc', version: 2, patch: null });
    expect(readGraphEvent('{"version":2}')).toEqual({ version: 2, patch: null });
    expect(readGraphEvent('{"boot":7,"version":2}')).toEqual({ version: 2, patch: null });
  });

  it('heldFrom reads the version and the start id of a whole graph', () => {
    const env = { _live_version: 2, _live_boot: 'abc', nodes: [], edges: [] } as unknown as GraphJsonEnvelope;
    expect(heldFrom(env)).toEqual({ boot: 'abc', version: 2, envelope: env });
    const old = { _live_version: 2, nodes: [], edges: [] } as unknown as GraphJsonEnvelope;
    expect(heldFrom(old)).toEqual({ version: 2, envelope: old });
    expect(heldFrom({ nodes: [], edges: [] } as unknown as GraphJsonEnvelope)).toBeNull();
  });

  it('an event is a repeat only when start id and version both match', () => {
    expect(isRepeatEvent(null, { boot: 'a', version: 2, patch: null })).toBe(false);
    expect(isRepeatEvent({ boot: 'a', version: 2 }, { boot: 'a', version: 2, patch: null })).toBe(true);
    expect(isRepeatEvent({ boot: 'a', version: 2 }, { boot: 'b', version: 2, patch: null })).toBe(false);
    expect(isRepeatEvent({ boot: 'a', version: 2 }, { boot: 'a', version: 3, patch: null })).toBe(false);
    expect(isRepeatEvent({ version: 2 }, { version: 2, patch: null })).toBe(true);
  });
});
