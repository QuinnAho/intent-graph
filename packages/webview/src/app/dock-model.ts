// lane 20: rules behind the details dock, kept out of the components so they can be tested.

import type { Node } from '@xyflow/react';

import { SPEC_KINDS } from '../transport/live-source.js';

/** where the details show: a dock beside the canvas, the floating panel over it (dock off), or the sheet at the foot */
export type PanelPlace = 'dock' | 'float' | 'sheet';

export interface DockRules {
  readonly on: boolean;
  readonly fromPx: number;
  readonly sheetBelowPx: number;
}

/** the place for this window width. with the dock off the old rule stands: the sheet under sheetBelowPx, else the float */
export function panelPlace(windowWidth: number, rules: DockRules): PanelPlace {
  if (!rules.on) return windowWidth < rules.sheetBelowPx ? 'sheet' : 'float';
  return windowWidth < rules.fromPx ? 'sheet' : 'dock';
}

/** the width the dock takes from the canvas, px. 0 where there is no dock */
export function dockWidth(place: PanelPlace, folded: boolean, tuning: { readonly width: number; readonly railPx: number }): number {
  if (place !== 'dock') return 0;
  return folded ? tuning.railPx : tuning.width;
}

/** the canvas changed size only because the dock folded or opened, so the view stays as it is */
export function dockOnlyChange(before: { place: PanelPlace; folded: boolean }, now: { place: PanelPlace; folded: boolean }): boolean {
  return before.place === 'dock' && now.place === 'dock' && before.folded !== now.folded;
}

/** the fold key: the tuned key alone, not while typing, not with a menu or a rename field open */
export function isDockKey(
  e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  s: { typing: boolean; menuOpen: boolean; renameOpen: boolean; place: PanelPlace },
  key: string,
): boolean {
  if (s.place !== 'dock' || s.typing || s.menuOpen || s.renameOpen) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.key.toLowerCase() === key.toLowerCase();
}

/** what the dock shows when no spec node or proposal is picked */
export type IdleView = { readonly kind: 'empty' } | { readonly kind: 'code'; readonly node: Node } | { readonly kind: 'many'; readonly count: number };

/** nothing selected, one code node, or how many are selected. a single spec node is the editor's, so it shows empty until the editor takes it */
export function idleView(count: number, only: Node | null): IdleView {
  if (count > 1) return { kind: 'many', count };
  if (!only || (only.type !== undefined && SPEC_KINDS.has(only.type))) return { kind: 'empty' };
  return { kind: 'code', node: only };
}

/** the one selected node of any kind, or null. a selector, so it hands back the store's own object */
export function onlySelected(nodes: ReadonlyArray<Node>): Node | null {
  let found: Node | null = null;
  for (const n of nodes) {
    if (n.selected !== true) continue;
    if (found) return null;
    found = n;
  }
  return found;
}

/** how many nodes are selected */
export function selectedCount(nodes: ReadonlyArray<Node>): number {
  let c = 0;
  for (const n of nodes) if (n.selected === true) c += 1;
  return c;
}

/** a code node's name, kind and path, read from its data as the loader put it */
export function codeFacts(node: Node): { name: string; kind: string; path: string | null } {
  const d = node.data as { label?: unknown; path?: unknown; qualifiedName?: unknown; symbolKind?: unknown; language?: unknown };
  const symbol = node.type === 'code_symbol';
  const sub = symbol ? d.symbolKind : d.language;
  const kind = `${symbol ? 'Code symbol' : 'Code file'}${typeof sub === 'string' && sub !== '' ? `, ${sub}` : ''}`;
  // a symbol carries no file path of its own, its qualified name says where it lives
  const path = typeof d.path === 'string' ? d.path : typeof d.qualifiedName === 'string' ? d.qualifiedName : null;
  return { name: String(d.label ?? node.id), kind, path };
}
