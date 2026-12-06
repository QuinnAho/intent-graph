// who is working on what (lane 14): the lanes from /graph.json, whether their list is open under the bar,
// and which lane is picked. the page keeps nothing else about a lane. the loader fills it on every load
// and live update. `now` is the one clock every "3 minutes ago" reads, so they all move together.

import type { Node } from '@xyflow/react';
import { create } from 'zustand';

import { keepPick, type AgentLane, type PickView } from '../app/agents-model.js';

interface AgentsState {
  readonly agents: ReadonlyArray<AgentLane>;
  /** the list under the bar. only it or the problems list is open at a time. */
  readonly open: boolean;
  /** the lane picked from the list: its nodes lit, the rest dimmed */
  readonly pick: PickView | null;
  /** the folded line of worktrees with no changes shows their names */
  readonly emptyOpen: boolean;
  readonly now: number;
  /** the view fits these nodes once, seq bumps each time */
  readonly fitAsk: { readonly ids: ReadonlyArray<string>; readonly seq: number } | null;
  setAgents(agents: ReadonlyArray<AgentLane>, nodes: ReadonlyArray<Node>): void;
  setOpen(open: boolean): void;
  setPick(pick: PickView | null): void;
  setEmptyOpen(open: boolean): void;
  tick(now: number): void;
  askFit(ids: ReadonlyArray<string>): void;
}

const sameLanes = (a: ReadonlyArray<AgentLane>, b: ReadonlyArray<AgentLane>): boolean => JSON.stringify(a) === JSON.stringify(b);

export const useAgentsStore = create<AgentsState>((set) => ({
  agents: [],
  open: false,
  pick: null,
  emptyOpen: false,
  now: Date.now(),
  setAgents: (agents, nodes) =>
    set((s) => {
      // a live update keeps the pick while the lane is there, with the nodes it touches now
      const pick = keepPick(s.pick?.lane ?? null, agents, nodes);
      const samePick = JSON.stringify(pick && [pick.lane, [...pick.touched], [...pick.holders], pick.fit]) === JSON.stringify(s.pick && [s.pick.lane, [...s.pick.touched], [...s.pick.holders], s.pick.fit]);
      return { agents: sameLanes(agents, s.agents) ? s.agents : agents, pick: samePick ? s.pick : pick, now: Date.now() };
    }),
  setOpen: (open) => set((s) => (s.open === open ? s : { open, now: Date.now() })),
  setPick: (pick) => set({ pick }),
  setEmptyOpen: (emptyOpen) => set((s) => (s.emptyOpen === emptyOpen ? s : { emptyOpen })),
  tick: (now) => set({ now }),
  fitAsk: null,
  askFit: (ids) => set((s) => ({ fitAsk: { ids, seq: (s.fitAsk?.seq ?? 0) + 1 } })),
}));
