// Tests for the L0 graph.json loader. Coverage:
//   - envelope schema mismatch (wrong _format / _version) → store goes to error.
//   - happy path: envelope payload converts to React Flow nodes/edges and
//     dispatches into the store.
//   - sub-flow parenting: when a node's parent_id refers to another node in
//     the same envelope, the React Flow node carries `parentId` AND
//     `extent: 'parent'` (p2-t09 contract).
//   - dangling parent_id (target node missing from envelope): no parentId set,
//     and the loader does not throw.
//   - duplicate edge ids in the envelope are de-duplicated.
//
// We bypass fetch via the loader's `payload` test seam; that keeps these
// tests pure and avoids jsdom fetch + Worker bootstrap noise. Layout is
// exercised by the loader implicitly — we accept whatever positions ELK
// emits since this test file is about transport, not layout.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useGraphStore } from '../src/store/graph-slice.js';
import { applyGraphUpdate, loadGraphFromJson } from '../src/transport/graph-json-loader.js';

// Mock the layout module so tests don't need to spin up a Worker.
vi.mock('../src/graph/layout/index.js', () => ({
  runLayout: vi.fn(async (nodes: Array<{ id: string }>) =>
    nodes.map((n, i) => ({ id: n.id, x: i * 100, y: 0 })),
  ),
}));

// Mock sizing so we don't need to import the chrome registry.
vi.mock('../src/graph/layout/sizing.js', () => ({
  getLayoutSize: () => ({ width: 200, height: 60 }),
}));

const validEnvelope = {
  _format: 'intentgraph-l0-export',
  _version: 1,
  nodes: [
    { id: 'intent-foo', kind: 'intent', title: 'Foo', body: {}, confidence: 'asserted', parent_id: null },
    { id: 'concept-bar', kind: 'concept', title: 'Bar', body: {}, confidence: 'asserted', parent_id: null },
    { id: 'intent-baz', kind: 'intent', title: 'Baz', body: {}, confidence: 'asserted', parent_id: 'concept-bar' },
  ],
  edges: [
    { id: 'e1', src: 'intent-baz', dst: 'concept-bar', kind: 'realizes', weight: 1 },
  ],
};

beforeEach(() => {
  // Reset store to initial state before each test.
  useGraphStore.setState({
    nodes: [],
    edges: [],
    status: 'idle',
    errorMessage: null,
    layoutReady: false,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('loadGraphFromJson — envelope validation', () => {
  it('rejects an envelope with the wrong _format', async () => {
    await loadGraphFromJson({
      payload: { ...validEnvelope, _format: 'something-else' } as never,
    });
    const state = useGraphStore.getState();
    expect(state.status).toBe('error');
    expect(state.errorMessage).toMatch(/_format mismatch/);
  });

  it('rejects an envelope with the wrong _version', async () => {
    await loadGraphFromJson({
      payload: { ...validEnvelope, _version: 999 } as never,
    });
    const state = useGraphStore.getState();
    expect(state.status).toBe('error');
    expect(state.errorMessage).toMatch(/_version mismatch/);
  });
});

describe('loadGraphFromJson — happy path', () => {
  it('converts the envelope into React Flow nodes and edges, ready in the store', async () => {
    await loadGraphFromJson({ payload: validEnvelope });
    const state = useGraphStore.getState();
    expect(state.status).toBe('ready');
    expect(state.layoutReady).toBe(true);
    expect(state.nodes.length).toBe(3);
    expect(state.edges.length).toBe(1);

    const intentFoo = state.nodes.find((n) => n.id === 'intent-foo');
    expect(intentFoo?.type).toBe('intent');
    expect(intentFoo?.data['label']).toBe('Foo');
  });

  it('preserves edge endpoints from src/dst → source/target', async () => {
    await loadGraphFromJson({ payload: validEnvelope });
    const edge = useGraphStore.getState().edges[0];
    expect(edge?.source).toBe('intent-baz');
    expect(edge?.target).toBe('concept-bar');
  });
});

describe('loadGraphFromJson — sub-flow parenting (p2-t09)', () => {
  it('sets parentId AND extent="parent" when the parent exists in the envelope', async () => {
    await loadGraphFromJson({ payload: validEnvelope });
    const child = useGraphStore.getState().nodes.find((n) => n.id === 'intent-baz');
    // React Flow types parentId/extent as optional top-level Node fields.
    expect((child as { parentId?: string }).parentId).toBe('concept-bar');
    expect((child as { extent?: string }).extent).toBe('parent');
  });

  it('does NOT set parentId when the referenced parent is missing from the envelope', async () => {
    const danglingEnvelope = {
      ...validEnvelope,
      nodes: [
        { id: 'orphan-1', kind: 'intent', title: 'Orphan', body: {}, confidence: 'inferred', parent_id: 'does-not-exist' },
      ],
      edges: [],
    };
    await loadGraphFromJson({ payload: danglingEnvelope });
    const state = useGraphStore.getState();
    expect(state.status).toBe('ready');
    const orphan = state.nodes.find((n) => n.id === 'orphan-1');
    expect((orphan as { parentId?: string }).parentId).toBeUndefined();
  });

  it('puts nodes of a parent loop at top level and still loads', async () => {
    const mk = (id: string, parent_id: string | null) => ({ id, kind: 'concept', title: id, body: {}, confidence: 'asserted', parent_id });
    const loopEnvelope = { ...validEnvelope, nodes: [mk('concept-p', 'concept-q'), mk('concept-q', 'concept-p'), mk('concept-r', 'concept-q')], edges: [] };
    await loadGraphFromJson({ payload: loopEnvelope });
    const state = useGraphStore.getState();
    expect(state.status).toBe('ready');
    const parentOf = (id: string) => (state.nodes.find((n) => n.id === id) as { parentId?: string } | undefined)?.parentId;
    expect(state.nodes).toHaveLength(3);
    expect(parentOf('concept-p')).toBeUndefined();
    expect(parentOf('concept-q')).toBeUndefined();
    expect(parentOf('concept-r')).toBe('concept-q');
  });

  it('does NOT set parentId when parent_id is null', async () => {
    await loadGraphFromJson({ payload: validEnvelope });
    const root = useGraphStore.getState().nodes.find((n) => n.id === 'intent-foo');
    expect((root as { parentId?: string }).parentId).toBeUndefined();
  });

  it('does NOT set parentId when the parent exists but is not a concept', async () => {
    // Per tech-spec §4.1 line 179, parent_id is concept-boundary-only.
    // A code_symbol pointing at a code_module (the legacy walker behavior
    // that produced overlapping cards in the L0 canvas) must not be turned
    // into a React Flow sub-flow child even if both nodes are in the
    // envelope. The renderer enforces the rule defensively against future
    // producers that re-overload parent_id.
    const moduleSymbolEnvelope = {
      ...validEnvelope,
      nodes: [
        { id: 'code_module:foo.ts', kind: 'code_module', title: 'foo.ts', body: {}, confidence: 'extracted', parent_id: null },
        { id: 'code_symbol:foo.ts#FOO', kind: 'code_symbol', title: 'FOO', body: {}, confidence: 'extracted', parent_id: 'code_module:foo.ts' },
      ],
      edges: [],
    };
    await loadGraphFromJson({ payload: moduleSymbolEnvelope });
    const symbol = useGraphStore.getState().nodes.find((n) => n.id === 'code_symbol:foo.ts#FOO');
    expect((symbol as { parentId?: string }).parentId).toBeUndefined();
    expect((symbol as { extent?: string }).extent).toBeUndefined();
  });
});

describe('loadGraphFromJson — edge deduplication', () => {
  it('de-duplicates edges with identical ids', async () => {
    const dupEnvelope = {
      ...validEnvelope,
      edges: [
        { id: 'e1', src: 'intent-baz', dst: 'concept-bar', kind: 'realizes', weight: 1 },
        { id: 'e1', src: 'intent-baz', dst: 'concept-bar', kind: 'realizes', weight: 1 },
        { id: 'e2', src: 'intent-foo', dst: 'concept-bar', kind: 'references', weight: 1 },
      ],
    };
    await loadGraphFromJson({ payload: dupEnvelope });
    const state = useGraphStore.getState();
    expect(state.edges.length).toBe(2);
    expect(new Set(state.edges.map((e) => e.id)).size).toBe(2);
  });
});

describe('applyGraphUpdate — a parent comes before its children', () => {
  // a live update that adds or removes nothing keeps every place and skips the layout. the server lists
  // a child before its concept, and react flow draws a child at the place it would have with no parent
  // for a frame when the array holds it first: the first open jump of e2e-nested (482 px, the concept's offset)
  it('hands the store the concept before the intents inside it, when the server listed them the other way', async () => {
    const childFirst = { ...validEnvelope, nodes: [validEnvelope.nodes[2]!, validEnvelope.nodes[0]!, validEnvelope.nodes[1]!] };
    await loadGraphFromJson({ payload: childFirst });
    const order = (): string[] => useGraphStore.getState().nodes.map((n) => n.id);
    expect(order().indexOf('concept-bar')).toBeLessThan(order().indexOf('intent-baz'));
    const placesBefore = useGraphStore.getState().nodes.map((n) => [n.id, n.position.x, n.position.y]).sort();

    expect(await applyGraphUpdate(childFirst)).toBe(true);
    expect(order().indexOf('concept-bar')).toBeLessThan(order().indexOf('intent-baz'));
    // nothing moved: the update only changed the order the store holds
    expect(useGraphStore.getState().nodes.map((n) => [n.id, n.position.x, n.position.y]).sort()).toEqual(placesBefore);
  });
});

describe('applyGraphUpdate — the top level stays through an accept (lane 23 round 2)', () => {
  // an engine that packs like elk's components: boxes of one height in a column, else in a row by height, smallest first.
  // so two concepts swap places when the shorter one grows past the other
  const packing = async (nodes: Array<{ id: string; height: number }>): Promise<Array<{ id: string; x: number; y: number }>> => {
    if (new Set(nodes.map((n) => n.height)).size <= 1) return nodes.map((n, i) => ({ id: n.id, x: 0, y: i * 100 }));
    const rank = [...nodes].sort((a, b) => a.height - b.height).map((n) => n.id);
    return nodes.map((n) => ({ id: n.id, x: rank.indexOf(n.id) * 1000, y: 0 }));
  };
  const concept = (id: string): Record<string, unknown> => ({ id, kind: 'concept', title: id, body: {}, confidence: 'asserted', parent_id: null });
  const intent = (id: string, parent: string): Record<string, unknown> => ({ id, kind: 'intent', title: id, body: {}, confidence: 'asserted', parent_id: parent });
  const envelope = (aKids: number): typeof validEnvelope => ({
    ...validEnvelope,
    nodes: [concept('concept-a'), concept('concept-b'), ...Array.from({ length: aKids }, (_, i) => intent(`intent-a${i}`, 'concept-a')), intent('intent-b0', 'concept-b'), intent('intent-b1', 'concept-b')] as typeof validEnvelope.nodes,
    edges: [],
  });
  const at = (id: string): { x: number; y: number } => ({ ...useGraphStore.getState().nodes.find((n) => n.id === id)!.position });

  it('a concept that grows keeps its place and so does its neighbour, an undo gives every place back, a load packs again', async () => {
    const { runLayout } = await import('../src/graph/layout/index.js');
    vi.mocked(runLayout).mockImplementation(packing);
    await loadGraphFromJson({ payload: envelope(1) });
    // a has 1 intent and is shorter than b with 2, so a stands first
    const a0 = at('concept-a');
    const b0 = at('concept-b');
    expect(a0.x).toBeLessThan(b0.x);

    // an accept: a gets two more intents and is now taller than b. the engine alone would swap them
    expect(await applyGraphUpdate(envelope(3))).toBe(true);
    expect(useGraphStore.getState().nodes.some((n) => n.id === 'intent-a2')).toBe(true);
    expect(at('concept-a')).toEqual(a0);
    expect(at('concept-b')).toEqual(b0);

    // the undo
    expect(await applyGraphUpdate(envelope(1))).toBe(true);
    expect(at('concept-a')).toEqual(a0);
    expect(at('concept-b')).toEqual(b0);

    // a fresh load of the grown graph is free to pack: b now stands first
    await loadGraphFromJson({ payload: envelope(3) });
    expect(at('concept-b').x).toBeLessThan(at('concept-a').x);
    vi.mocked(runLayout).mockImplementation(async (nodes) => nodes.map((n, i) => ({ id: n.id, x: i * 100, y: 0 })));
  });
});
