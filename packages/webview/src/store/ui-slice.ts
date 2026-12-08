// Zustand slice: UI-only state (open editors, panel visibility, dialogs).
// the edit config the live server gave the page, which concept's add form is open,
// a new node to select once it arrives, a counter of live updates, and direct editing:
// which node's title is a field, the right-click menu, and whether the panel holds unsaved text.

import { create } from 'zustand';

import { readEditConfig, type EditConfig } from '../transport/edit-api.js';
import { panelPlace, type PanelPlace } from '../app/dock-model.js';
import { DOCK_TUNING, PANEL_TUNING } from '../graph/view-tuning.js';

export const STORE_UI_SLICE_PLACEHOLDER = 'store-ui-slice';

/** an open right-click menu. nodeId and kind are null on the empty canvas. */
export interface MenuState {
  readonly x: number;
  readonly y: number;
  readonly nodeId: string | null;
  readonly kind: string | null;
  /** set when the menu is for a wire */
  readonly wireId?: string;
}

export interface NoticeState {
  readonly text: string;
  readonly tone: 'done' | 'refused';
  readonly undo: boolean;
  /** bumps on every notice, so the same text twice still restarts its timer */
  readonly seq: number;
}

interface UiState {
  readonly editConfig: EditConfig;
  /** concept whose add-intent form is open */
  readonly createParent: string | null;
  /** id of a node just created, selected as soon as a live update brings it */
  readonly pendingSelect: string | null;
  /** bumps on every applied live update, so an open panel can reload */
  readonly graphVersion: number;
  /** node whose title is a text field on the canvas */
  readonly renameId: string | null;
  /** titles just saved from the canvas, shown until the live update brings them */
  readonly pendingTitles: Readonly<Record<string, string>>;
  readonly menu: MenuState | null;
  /** the short line after a change or a refused drop. undo shows the Undo button. */
  readonly notice: NoticeState | null;
  /** the wire picked with a click, so Delete knows which one */
  readonly selectedWire: string | null;
  /** node whose panel holds unsaved text */
  readonly panelDirtyId: string | null;
  /** node whose panel should take focus in its title field, once it can */
  readonly panelFocusId: string | null;
  /** the changed draft of the open panel, kept here so it lives through the switch between the dock and the sheet (two mounts of one editor) */
  readonly panelDraft: { readonly id: string; readonly title: string; readonly body: string } | null;
  /** the legend beside the canvas, opened from the "?" at the end of the state bar */
  readonly legendOpen: boolean;
  /** lane 20: where the details show for the window's width now, and whether the dock is folded to its rail (remembered) */
  readonly panelPlace: PanelPlace;
  readonly dockFolded: boolean;
  setPanelPlace(place: PanelPlace): void;
  setDockFolded(folded: boolean): void;
  /** folds that are open (lane 12): concept ids, and the root box id. a reload starts with none. */
  readonly unfolded: ReadonlySet<string>;
  /** a move of the view the canvas makes once, so a concept stays put on screen when it folds. seq bumps each time. */
  readonly viewShift: { readonly dx: number; readonly dy: number; readonly seq: number } | null;
  /** intents opened in place to list their code (lane 13). survives live updates, a reload starts with none. */
  readonly nested: ReadonlySet<string>;
  /** a node the canvas brings into view once, seq bumps each time */
  readonly viewFocus: { readonly id: string; readonly seq: number } | null;
  /** lane 18: a node the page just picked (an accept), the canvas moves it clear of the panel at once if it must. seq bumps each time */
  readonly viewPick: { readonly id: string; readonly seq: number } | null;
  /** lane 19: proposals accepted or dismissed and still drawn, dimmed until the live update takes them away */
  readonly settling: ReadonlySet<string>;
  setSettling(settling: ReadonlySet<string>): void;
  /** lane 19: proposals settled by the page, newest last. an undo that brings one back selects it */
  readonly settledStack: ReadonlyArray<string>;
  /** lane 19: the proposal the page selected after a press. not a click on a node, so its panel opens without the double-click wait */
  readonly pagePick: string | null;
  setPagePick(id: string | null): void;
  pushSettled(id: string): void;
  popSettled(): string | null;
  /** lane 17: a fit by the page left part of the graph outside the view, the canvas says so until a move or F */
  readonly partialHint: boolean;
  /** the legend was opened once in this browser, so the "?" no longer needs its words */
  readonly legendOpenedOnce: boolean;
  setPartialHint(on: boolean): void;
  /** lane 17: the last segment of the folder the server reads, from graph.json, and whether the page follows it live */
  readonly folder: string | null;
  readonly live: boolean;
  setFolder(folder: string | null): void;
  setLive(live: boolean): void;
  setEditConfig(config: EditConfig): void;
  openCreate(parent: string): void;
  closeCreate(): void;
  setPendingSelect(id: string | null): void;
  bumpGraphVersion(): void;
  setRenameId(id: string | null): void;
  setPendingTitle(id: string, title: string | null): void;
  openMenu(menu: MenuState): void;
  closeMenu(): void;
  showNotice(text: string, tone: NoticeState['tone'], undo: boolean): void;
  clearNotice(): void;
  setSelectedWire(id: string | null): void;
  setPanelDirtyId(id: string | null): void;
  setPanelFocusId(id: string | null): void;
  setPanelDraft(draft: { readonly id: string; readonly title: string; readonly body: string } | null): void;
  setLegendOpen(open: boolean): void;
  openFold(key: string): void;
  closeFold(key: string): void;
  shiftView(dx: number, dy: number): void;
  openNest(id: string): void;
  closeNest(id: string): void;
  focusView(id: string): void;
  pickInView(id: string): void;
}

// storage can be missing or throw: then the "?" keeps its words, which is safe
const LEGEND_OPENED_KEY = 'intentgraph.legend.opened';
function legendOpenedBefore(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(LEGEND_OPENED_KEY) !== null;
  } catch {
    return false;
  }
}
function rememberLegendOpened(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(LEGEND_OPENED_KEY, '1');
  } catch {
    // nothing to remember into
  }
}

// lane 20: the dock's fold is remembered the way the legend's first open is
const DOCK_FOLDED_KEY = 'intentgraph.dock.folded';
function dockFoldedBefore(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(DOCK_FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}
function rememberDockFolded(folded: boolean): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(DOCK_FOLDED_KEY, folded ? '1' : '0');
  } catch {
    // nothing to remember into
  }
}
const DOCK_RULES = { on: DOCK_TUNING.on, fromPx: DOCK_TUNING.fromPx, sheetBelowPx: PANEL_TUNING.sheetBelowPx };
/** the place for a window this wide, by the tuned rules */
export const placeFor = (windowWidth: number): PanelPlace => panelPlace(windowWidth, DOCK_RULES);
// what needs the panel opens a folded dock: the add form, and the cursor sent to the title
const unfold = (s: { dockFolded: boolean }): { dockFolded?: boolean } => {
  if (!s.dockFolded) return {};
  rememberDockFolded(false);
  return { dockFolded: false };
};

export const useUiStore = create<UiState>((set, get) => ({
  editConfig: readEditConfig(undefined),
  createParent: null,
  pendingSelect: null,
  graphVersion: 0,
  renameId: null,
  pendingTitles: {},
  menu: null,
  panelDirtyId: null,
  panelFocusId: null,
  panelDraft: null,
  setEditConfig: (editConfig) => set({ editConfig }),
  openCreate: (parent) => set((s) => ({ createParent: parent, ...unfold(s) })),
  closeCreate: () => set({ createParent: null }),
  setPendingSelect: (pendingSelect) => set({ pendingSelect }),
  bumpGraphVersion: () => set((s) => ({ graphVersion: s.graphVersion + 1 })),
  setRenameId: (renameId) => set({ renameId }),
  setPendingTitle: (id, title) =>
    set((s) => {
      const next = { ...s.pendingTitles };
      if (title === null) delete next[id];
      else next[id] = title;
      return { pendingTitles: next };
    }),
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set((s) => (s.menu ? { menu: null } : s)),
  notice: null,
  selectedWire: null,
  showNotice: (text, tone, undo) => set((s) => ({ notice: { text, tone, undo, seq: (s.notice?.seq ?? 0) + 1 } })),
  clearNotice: () => set({ notice: null }),
  setSelectedWire: (selectedWire) => set((s) => (s.selectedWire === selectedWire ? s : { selectedWire })),
  setPanelDirtyId: (panelDirtyId) => set((s) => (s.panelDirtyId === panelDirtyId ? s : { panelDirtyId })),
  setPanelDraft: (panelDraft) => set((s) => (s.panelDraft === panelDraft ? s : { panelDraft })),
  setPanelFocusId: (panelFocusId) => set((s) => (panelFocusId === null ? { panelFocusId } : { panelFocusId, ...unfold(s) })),
  panelPlace: placeFor(typeof window !== 'undefined' ? window.innerWidth : 1280),
  dockFolded: dockFoldedBefore(),
  setPanelPlace: (place) => set((s) => (s.panelPlace === place ? s : { panelPlace: place })),
  setDockFolded: (folded) =>
    set((s) => {
      if (s.dockFolded === folded) return s;
      rememberDockFolded(folded);
      return { dockFolded: folded };
    }),
  legendOpen: false,
  setLegendOpen: (legendOpen) =>
    set((s) => {
      if (s.legendOpen === legendOpen) return s;
      if (legendOpen && !s.legendOpenedOnce) rememberLegendOpened();
      return { legendOpen, legendOpenedOnce: s.legendOpenedOnce || legendOpen };
    }),
  partialHint: false,
  folder: null,
  live: false,
  setFolder: (folder) => set((s) => (s.folder === folder ? s : { folder })),
  setLive: (live) => set((s) => (s.live === live ? s : { live })),
  setPartialHint: (partialHint) => set((s) => (s.partialHint === partialHint ? s : { partialHint })),
  legendOpenedOnce: legendOpenedBefore(),
  unfolded: new Set<string>(),
  openFold: (key) => set((s) => (s.unfolded.has(key) ? s : { unfolded: new Set([...s.unfolded, key]) })),
  closeFold: (key) => set((s) => (s.unfolded.has(key) ? { unfolded: new Set([...s.unfolded].filter((k) => k !== key)) } : s)),
  viewShift: null,
  shiftView: (dx, dy) => set((s) => ({ viewShift: { dx, dy, seq: (s.viewShift?.seq ?? 0) + 1 } })),
  nested: new Set<string>(),
  openNest: (id) => set((s) => (s.nested.has(id) ? s : { nested: new Set([...s.nested, id]) })),
  closeNest: (id) => set((s) => (s.nested.has(id) ? { nested: new Set([...s.nested].filter((k) => k !== id)) } : s)),
  viewFocus: null,
  focusView: (id) => set((s) => ({ viewFocus: { id, seq: (s.viewFocus?.seq ?? 0) + 1 } })),
  viewPick: null,
  pickInView: (id) => set((s) => ({ viewPick: { id, seq: (s.viewPick?.seq ?? 0) + 1 } })),
  settling: new Set<string>(),
  setSettling: (settling) => set((s) => (s.settling === settling ? s : { settling })),
  settledStack: [],
  pagePick: null,
  setPagePick: (pagePick) => set((s) => (s.pagePick === pagePick ? s : { pagePick })),
  pushSettled: (id) => set((s) => ({ settledStack: [...s.settledStack, id] })),
  popSettled: () => {
    const stack = get().settledStack;
    const top = stack[stack.length - 1] ?? null;
    if (top !== null) set({ settledStack: stack.slice(0, -1) });
    return top;
  },
}));
