// what the canvas tells nodes and wires: the pin table from planWires, and the node
// the pointer is over, so its wires can stand out.
import { createContext } from 'react';

import type { PinInfo } from './wire-plan.js';

export const PinContext = createContext<ReadonlyMap<string, PinInfo>>(new Map());

/** the node the pointer is over. a wire subscribes to it and draws again only when one of its own ends comes or goes */
export interface HoverNode {
  get(): string | null;
  subscribe(listener: () => void): () => void;
}

export interface HoverHolder extends HoverNode {
  set(id: string | null): void;
}

// lane 22: a holder, not a context value, so a hover does not draw every wire again
export function hoverHolder(): HoverHolder {
  let id: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => id,
    set: (next) => {
      if (next === id) return;
      id = next;
      for (const l of [...listeners]) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const HoverNodeContext = createContext<HoverNode>(hoverHolder());
