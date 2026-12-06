// glue for who is working on what (lane 14): open and close the list under the bar, pick a lane.
// the rules are in agents-model.ts. only one list sits under the bar at a time, so opening this one
// closes the problems list, and the problems count closes this one.

import { useAgentsStore } from '../store/agents.js';
import { useGraphStore } from '../store/graph-slice.js';
import { useProblemsStore } from '../store/problems.js';
import { pickView } from './agents-model.js';

const groupButton = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-bar-count="agents"]');

/** a click or Enter on the bar's group */
export function toggleAgents(): void {
  const s = useAgentsStore.getState();
  if (s.agents.length === 0) return;
  if (!s.open) useProblemsStore.getState().setOpen(false);
  s.setOpen(!s.open);
}

/** Esc or a second click: close, and the focus goes back to the group */
export function closeAgents(): void {
  // the group is always there, so the focus moves before the row that held it goes away
  groupButton()?.focus();
  useAgentsStore.getState().setOpen(false);
}

/** a row: light up what the lane touches and fit the view to it. the same row again clears it. */
export function pickLane(lane: string): void {
  const s = useAgentsStore.getState();
  if (s.pick?.lane === lane) {
    s.setPick(null);
    return;
  }
  const view = pickView(useGraphStore.getState().nodes, lane);
  // a lane that touches no node: the row says so, and a click does nothing
  if (view === null) return;
  s.setPick(view);
  if (view.fit.length > 0) s.askFit(view.fit);
}

export function clearPick(): void {
  useAgentsStore.getState().setPick(null);
}
