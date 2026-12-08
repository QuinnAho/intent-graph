// Narrow selectors over the Zustand graph store. Consumers (GraphCanvas,
// app shell) MUST import from here rather than reading store state directly
// — keeps the re-render scope tight per the Zustand-narrow-selectors pattern
// (tech-spec §3.5 line 141 "narrow Zustand selectors").

import { useGraphStore, type GraphLoadStatus } from './graph-slice.js';
import type { Edge, Node } from '@xyflow/react';
import { useRef } from 'react';

import { onlySelectionDiffers } from '../graph/same-objects.js';

export function useGraphNodes(): ReadonlyArray<Node> {
  return useGraphStore((s) => s.nodes);
}

/**
 * lane 22: the nodes for a reader that never looks at the selection (the bar, the legend, the panels).
 * a click gives back the list it had, so such a reader does not draw again on a click.
 */
export function useGraphNodesBesidesSelection(): ReadonlyArray<Node> {
  const kept = useRef<ReadonlyArray<Node> | null>(null);
  return useGraphStore((s) => {
    const prev = kept.current;
    const out = prev !== null && onlySelectionDiffers(prev, s.nodes) ? prev : s.nodes;
    kept.current = out;
    return out;
  });
}

export function useGraphEdges(): ReadonlyArray<Edge> {
  return useGraphStore((s) => s.edges);
}

export function useGraphStatus(): GraphLoadStatus {
  return useGraphStore((s) => s.status);
}

export function useGraphLoaded(): boolean {
  return useGraphStore((s) => s.status === 'ready');
}

export function useLayoutReady(): boolean {
  return useGraphStore((s) => s.layoutReady);
}

export function useGraphError(): string | null {
  return useGraphStore((s) => s.errorMessage);
}
