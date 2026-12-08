// lane 19: which proposal takes the selection after one is accepted or dismissed, the way a
// triage list works. pure, so each case can be tested. the glue is inferred-actions.ts.
// a later rule (on to the next concept, or by confidence) replaces nextInConcept only.

import type { Node } from '@xyflow/react';

import { foldKeyOf, withoutFoldBox } from '../graph/fold-model.js';

/** the proposals of one fold in drawn order, as firstShownProposal reads it: by x, then y */
export function conceptProposals(nodes: ReadonlyArray<Node>, key: string): Node[] {
  const ids = new Set(withoutFoldBox(nodes).map((n) => n.id));
  const mine = nodes.filter((n) => n.hidden !== true && foldKeyOf(n, ids) === key);
  return mine.sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
}

/** the fold a proposal belongs to, or null for any other node */
export function foldOfProposal(nodes: ReadonlyArray<Node>, id: string): string | null {
  const n = nodes.find((x) => x.id === id);
  return n ? foldKeyOf(n, new Set(withoutFoldBox(nodes).map((x) => x.id))) : null;
}

/**
 * the next proposal of the same concept: the one after the given one in drawn order, or the one
 * before when it was the last, or null. skip holds proposals already settled and still drawn
 * (a press before the update took them away), they are passed over.
 */
export function nextInConcept(nodes: ReadonlyArray<Node>, id: string, skip: ReadonlySet<string> = new Set()): string | null {
  const key = foldOfProposal(nodes, id);
  if (key === null) return null;
  const list = conceptProposals(nodes, key).filter((n) => n.id === id || !skip.has(n.id));
  const at = list.findIndex((n) => n.id === id);
  if (at < 0) return null;
  return list[at + 1]?.id ?? list[at - 1]?.id ?? null;
}

export interface SettleStep {
  /** the proposal to select, or null: nothing is selected and the panel closes */
  readonly select: string | null;
  /** where the keyboard focus goes: the next proposal, or the concept when none is left */
  readonly focus: string | null;
}

/** what a press of Accept or Dismiss does to the selection, before the server answers */
export function settleStep(nodes: ReadonlyArray<Node>, id: string, skip: ReadonlySet<string> = new Set()): SettleStep {
  const next = nextInConcept(nodes, id, skip);
  return next !== null ? { select: next, focus: next } : { select: null, focus: foldOfProposal(nodes, id) };
}

/** a click on the panel's buttons this soon after the last one is the second half of a double click */
export function pressTooSoon(lastAt: number | null, now: number, ms: number): boolean {
  return lastAt !== null && now - lastAt >= 0 && now - lastAt < ms;
}

/** the settling set without the ids the graph no longer has. the same set when nothing went */
export function pruneSettling(settling: ReadonlySet<string>, nodes: ReadonlyArray<Pick<Node, 'id'>>): ReadonlySet<string> {
  if (settling.size === 0) return settling;
  const have = new Set(nodes.map((n) => n.id));
  const kept = [...settling].filter((id) => have.has(id));
  return kept.length === settling.size ? settling : new Set(kept);
}

/** the toast when the server refused a press the page had already moved on from */
export function settleFailedNotice(action: 'accept' | 'dismiss', title: string, message: string): string {
  return `Could not ${action} "${title}", it is selected again. ${message}`;
}

/** where Tab goes from a proposal: a node, its fold's row, or null for the page's own next stop */
export type TabStop = { readonly kind: 'node'; readonly id: string } | { readonly kind: 'row'; readonly key: string } | null;

/**
 * Tab from a proposal goes on through its column in drawn order, drawn or not. Shift+Tab goes back, and from
 * the first one to its own fold row. Tab from the last one is left to the page (lane 18 polish, step 20)
 */
export function proposalTab(nodes: ReadonlyArray<Node>, id: string, back: boolean): TabStop {
  const key = foldOfProposal(nodes, id);
  if (key === null) return null;
  const list = conceptProposals(nodes, key);
  const at = list.findIndex((n) => n.id === id);
  if (at < 0) return null;
  if (back) return at === 0 ? { kind: 'row', key } : { kind: 'node', id: list[at - 1]!.id };
  const next = list[at + 1];
  return next ? { kind: 'node', id: next.id } : null;
}

/**
 * The top of the proposal sheet, px from the top of the canvas area. The notice strip sits under the
 * canvas and takes its height while it shows, so a sheet anchored at the foot moved by the strip's
 * height and by half of it again. The area and the strip together are the same with or without the
 * strip, so the top taken from them stays put and the sheet gives up its foot to the strip instead
 */
export function sheetTopPx(areaHeight: number, stripHeight: number, share: number): number {
  return Math.round((areaHeight + stripHeight) * (1 - share));
}
