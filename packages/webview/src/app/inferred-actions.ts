// glue for inferred proposals: read the stores, ask the rules in inferred-model.ts and
// next-proposal-model.ts, call the server, and show the notice with Undo. the page never draws
// the result itself, the live update after the write does.

import type { Node } from '@xyflow/react';

import { NEXT_TUNING } from '../graph/view-tuning.js';
import { useGraphStore } from '../store/graph-slice.js';
import { useUiStore } from '../store/ui-slice.js';
import { acceptInferred, dismissInferred, type ApiResult } from '../transport/edit-api.js';
import { focusNode } from './direct-edit-actions.js';
import { revealNode } from './fold-actions.js';
import { selectOnly } from './edit-model.js';
import { acceptedNotice, dismissedNotice, nextInferred } from './inferred-model.js';
import { pressTooSoon, settleFailedNotice, settleStep, type TabStop } from './next-proposal-model.js';
import { refuseEdit } from './wire-edit-actions.js';

const titleOf = (id: string): string => {
  const n = useGraphStore.getState().nodes.find((x) => x.id === id);
  return String((n?.data as { label?: unknown } | undefined)?.label ?? id);
};

function canWrite(): boolean {
  const ui = useUiStore.getState();
  if (ui.editConfig.write) return true;
  refuseEdit(ui.editConfig.readOnlyReason ?? 'Read only.');
  return false;
}

/** the keyboard focus on a node, once it is drawn. a node outside the window is not in the page yet, and one drawn again by an update is hidden for a moment */
// each wait for a focus has a number. a newer one ends the older, so a wait still running from an earlier
// Tab cannot take the focus back later (seen in e2e-fold: Space landed on a proposal instead of the row)
let focusSeq = 0;
// the focus moved by anything else (a click, the page's own Tab, a script) ends the wait too
if (typeof window !== 'undefined') {
  window.addEventListener('focusin', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t !== null && t !== document.body && !t.classList.contains('react-flow__node') && !t.hasAttribute('data-fold-row')) focusSeq++;
  });
}

export function focusWhenDrawn(id: string | null, frames: number = NEXT_TUNING.focusFrames): void {
  if (!id) return;
  const mine = ++focusSeq;
  const go = (left: number): void => {
    if (mine !== focusSeq) return;
    const el = Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node')).find((e) => e.getAttribute('data-id') === id);
    el?.focus({ preventScroll: true });
    if (el && document.activeElement === el) return;
    if (left > 0) window.requestAnimationFrame(() => go(left - 1));
  };
  go(frames);
}

/** the focus on a Tab stop. a node outside the window is brought into view first, it is not in the page until then */
export function focusStop(stop: Exclude<TabStop, null>): void {
  if (stop.kind === 'node') {
    const drawn = document.querySelector(`.react-flow__node[data-id="${CSS.escape(stop.id)}"]`) !== null;
    if (!drawn) useUiStore.getState().focusView(stop.id);
    focusWhenDrawn(stop.id);
    return;
  }
  const mine = ++focusSeq;
  const go = (frames: number): void => {
    if (mine !== focusSeq) return;
    const row = document.querySelector<HTMLElement>(`[data-fold-row="${CSS.escape(stop.key)}"]`);
    row?.focus({ preventScroll: true });
    if (row && document.activeElement === row) return;
    if (frames === NEXT_TUNING.focusFrames && !row) useUiStore.getState().focusView(stop.key);
    if (frames > 0) window.requestAnimationFrame(() => go(frames - 1));
  };
  go(NEXT_TUNING.focusFrames);
}

// where the page put the focus after the last press. the live update that takes the pressed node away draws
// the nodes again and the focus falls to the page body, so it goes back here
let keptFocus: { readonly id: string; readonly selected: string | null } | null = null;

/** after an update: the focus back on the next proposal (or the concept), while the selection is still the page's pick */
export function keepFocusThroughUpdate(): void {
  if (!keptFocus) return;
  const active = document.activeElement;
  if (active !== null && active !== document.body) return;
  const selected = useGraphStore.getState().nodes.filter((n) => n.selected === true).map((n) => n.id);
  const still = keptFocus.selected === null ? selected.length === 0 : selected.length === 1 && selected[0] === keptFocus.selected;
  if (!still) {
    keptFocus = null;
    return;
  }
  focusWhenDrawn(keptFocus.id);
}

function selectOnlyOrNone(id: string | null): void {
  const g = useGraphStore.getState();
  const next = id !== null ? selectOnly(g.nodes as Node[], id) : null;
  g.setGraph(next ?? g.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), g.edges);
}

// lane 19: at the press, before the server answers. the next proposal of the concept takes the
// selection and the focus, the pressed one dims. none left: nothing selected, the focus on the concept
function moveOn(id: string): void {
  const ui = useUiStore.getState();
  const step = settleStep(useGraphStore.getState().nodes, id, ui.settling);
  ui.setSettling(new Set([...ui.settling, id]));
  ui.setPagePick(step.select);
  selectOnlyOrNone(step.select);
  keptFocus = step.focus !== null ? { id: step.focus, selected: step.select } : null;
  window.setTimeout(() => focusWhenDrawn(step.focus), 0);
}

// the server refused: the pressed one is selected again, undimmed, and the toast says so
function goBack(id: string, text: string): void {
  const ui = useUiStore.getState();
  ui.setSettling(new Set([...ui.settling].filter((x) => x !== id)));
  ui.setPagePick(id);
  selectOnlyOrNone(id);
  keptFocus = { id, selected: id };
  window.setTimeout(() => focusWhenDrawn(id), 0);
  ui.showNotice(text, 'refused', false);
}

/** accept as a real intent file, under the typed title when there is one. resolves to the server's answer. */
export async function acceptProposal(id: string, title?: string): Promise<ApiResult<{ id: string; file: string; missing_anchors?: string[] }> | null> {
  if (!canWrite()) return null;
  const ui = useUiStore.getState();
  ui.closeMenu();
  const shown = title ?? titleOf(id);
  const stepOn = NEXT_TUNING.selectNext;
  // the write is queued first, so presses reach the server in the order made (pageWrites keeps it)
  const answer = acceptInferred(ui.editConfig, id, title);
  if (stepOn) moveOn(id);
  const r = await answer;
  if (!r.ok) {
    if (stepOn) goBack(id, settleFailedNotice('accept', shown, r.message));
    else ui.showNotice(r.message, 'refused', false);
  } else {
    // with the switch off the new intent is selected once the live update draws it, so Enter goes on from there
    if (stepOn) ui.pushSettled(id);
    else ui.setPendingSelect(r.value.id);
    ui.showNotice(acceptedNotice(shown, r.value.file, r.value.missing_anchors?.length ?? 0), 'done', true);
  }
  return r;
}

export async function dismissProposal(id: string): Promise<void> {
  if (!canWrite()) return;
  const ui = useUiStore.getState();
  ui.closeMenu();
  const title = titleOf(id);
  const stepOn = NEXT_TUNING.selectNext;
  const answer = dismissInferred(ui.editConfig, id);
  if (stepOn) moveOn(id);
  const r = await answer;
  if (!r.ok) {
    if (stepOn) goBack(id, settleFailedNotice('dismiss', title, r.message));
    else ui.showNotice(r.message, 'refused', false);
  } else {
    if (stepOn) ui.pushSettled(id);
    ui.showNotice(dismissedNotice(title), 'done', true);
  }
}

// the time of the last click on the panel's Accept or Dismiss. module wide: the panel of the next
// proposal is a new one, and the second click of a double click lands on it
let lastPanelPress: number | null = null;

/** a click on the panel's Accept or Dismiss. the second half of a double click does nothing */
export function panelPress(run: () => void): void {
  const now = performance.now();
  if (pressTooSoon(lastPanelPress, now, NEXT_TUNING.panelRepeatMs)) return;
  lastPanelPress = now;
  run();
}

/** the strip's count: select the next open proposal and bring it into view. a folded one unfolds first. */
export async function selectNextProposal(): Promise<void> {
  const selected = useGraphStore.getState().nodes.find((n) => n.selected === true)?.id ?? null;
  const id = nextInferred(useGraphStore.getState().nodes as Node[], selected);
  if (!id) return;
  await revealNode(id);
  const g = useGraphStore.getState();
  const next = selectOnly(g.nodes as Node[], id);
  if (next) g.setGraph(next, g.edges);
  useUiStore.getState().closeMenu();
  window.setTimeout(() => focusNode(id), 0);
}
