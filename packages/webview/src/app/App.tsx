// Webview app shell. At L0 this loads graph.json from the static asset path
// (the seed-dev-db output) and renders the React Flow canvas. The store
// + selectors keep re-renders narrow so the canvas only updates when the
// node/edge set actually changes.
//
// Phase 3 (tech-spec §6 phase 3 line 451) replaces the file fetch with
// vscode-messenger streaming via ../transport/messenger-client.ts. The
// store shape is unchanged; only the producer differs.

import { applyNodeChanges, type Node, type NodeChange, type NodeSelectionChange } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { GraphCanvas } from '../graph/GraphCanvas.js';
import { openDetails, openNodeMenu, openPaneMenu, renameNode } from './direct-edit-actions.js';
import { directKey } from './direct-edit-model.js';
import { acceptProposal, dismissProposal, focusStop, focusWhenDrawn, keepFocusThroughUpdate } from './inferred-actions.js';
import { INFERRED_MENU_KIND, inferredKey, inferredOf, isInferredId } from './inferred-model.js';
import { proposalTab, pruneSettling } from './next-proposal-model.js';
import { NEXT_TUNING } from '../graph/view-tuning.js';
import { MENU_TUNING } from './direct-edit-tuning.js';
import { EditPanel } from './EditPanel.js';
import { Dock } from './Dock.js';
import { Legend } from './Legend.js';
import { StateBar } from './StateBar.js';
import { Notice } from './Notice.js';
import { deleteWire, undoLast } from './wire-edit-actions.js';
import { isUndoKey } from '../graph/wire-edit-model.js';
import { useSettledId } from './use-settled-id.js';
import { pickEditNode, selectOnly } from './edit-model.js';
import { ProblemsPanel } from './ProblemsPanel.js';
import { AgentsPanel } from './AgentsPanel.js';
import { isFoldBox } from '../graph/fold-model.js';
import { nestKey, nestOf } from '../graph/nest-model.js';
import { openCodeNode, toggleNest } from './nest-actions.js';
import {
  useGraphEdges,
  useGraphError,
  useGraphLoaded,
  useGraphNodes,
  useGraphStatus,
  useLayoutReady,
} from '../store/selectors.js';
import { useGraphStore } from '../store/graph-slice.js';
import { useUiStore } from '../store/ui-slice.js';
import { readEditConfig } from '../transport/edit-api.js';
import { dragHold } from '../graph/drag-hold.js';
import { applyGraphUpdate, fetchGraphJson, loadGraphFromJson } from '../transport/graph-json-loader.js';
import { pickInitialFit, readFocus, readLiveSource, type LiveSource } from '../transport/live-source.js';
import { liveMark } from '../transport/live-timing.js';
import { applyGraphEvents, heldFrom, isRepeatEvent, readGraphEvent, type GraphEvent, type HeldGraph } from '../transport/graph-patch.js';

declare global {
  interface Window {
    __INTENTGRAPH_LIVE__?: unknown;
  }
}

function waitForLayout(): Promise<void> {
  return new Promise((done) => {
    if (useGraphStore.getState().layoutReady) {
      done();
      return;
    }
    const stop = useGraphStore.subscribe((s) => {
      if (s.layoutReady) {
        stop();
        done();
      }
    });
  });
}

// follow a live server: every graph event merges in place, so
// the page never reloads and the viewport stays where the user left it.
// lane 22 part d: an event that carries what changed is applied by id onto the graph the page applied last.
// the first load, a missed version or an event with no patch fetch the whole graph.json as before.
// the page's html element carries data-graph-version for scripts that watch it.
function useLiveUpdates(live: LiveSource | null): void {
  useEffect(() => {
    if (!live) return undefined;
    let busy = false;
    let seen: { boot?: string; version: number } | null = null;
    let stopped = false;
    let held: HeldGraph | null = null;
    let waiting: GraphEvent[] = [];
    const pull = async (): Promise<void> => {
      // the loop below takes what comes in while it runs
      if (busy) return;
      busy = true;
      while (waiting.length > 0 && !stopped) {
        try {
          await waitForLayout();
          await dragHold.whenFree();
          const events = waiting;
          waiting = [];
          liveMark('pull');
          const patched = applyGraphEvents(held, events);
          // every event was one the page has already
          if (patched !== null && patched === held) continue;
          if (patched) liveMark('patched');
          const envelope = patched ? patched.envelope : await fetchGraphJson(live.graphUrl);
          if (!stopped && (await applyGraphUpdate(envelope))) {
            const v = (envelope as unknown as { _live_version?: number })._live_version;
            held = heldFrom(envelope);
            document.documentElement.dataset['graphVersion'] = String(v ?? '');
            useUiStore.getState().bumpGraphVersion();
          }
        } catch (err) {
          console.warn('live update failed', err);
          // the next event fetches the whole graph
          held = null;
        }
      }
      busy = false;
    };
    const events = new EventSource(live.eventsUrl);
    events.addEventListener('graph', (ev) => {
      const read = readGraphEvent((ev as MessageEvent<string>).data);
      if (!read) return;
      liveMark(`event v${read.version}`);
      // a new server start counts its versions from 1 again, so the start id is part of "seen"
      if (isRepeatEvent(seen, read)) return;
      seen = read.boot === undefined ? { version: read.version } : { boot: read.boot, version: read.version };
      waiting.push(read);
      void pull();
    });
    return () => {
      stopped = true;
      events.close();
    };
  }, [live]);
}

// the first view fits what is drawn: folded proposals are left out, the root fold box is kept
function firstFit(nodes: ReadonlyArray<Node>, focus: string | null): string[] | null {
  const shown = nodes.filter((n) => n.hidden !== true);
  const ids = pickInitialFit(shown, focus);
  const box = shown.find(isFoldBox);
  if (!ids || !box || (focus !== null && shown.some((n) => n.id === focus))) return ids;
  return [...ids, box.id];
}

// keep selection in the store so a live update does not clear it
function onSelectionChange(changes: NodeChange[]): void {
  const select = changes.filter((c): c is NodeSelectionChange => c.type === 'select');
  if (select.length === 0) return;
  const s = useGraphStore.getState();
  s.setGraph(applyNodeChanges(select, [...s.nodes] as Node[]), s.edges);
}

// F2 renames, Enter opens details, the menu key opens the menu. read in the capture phase,
// so a node that the same Enter is about to select is not yet selected when this looks.
function useDirectEditKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      const typing = target?.closest('input, textarea, select, button, a, [contenteditable="true"], [role="menu"]') != null;
      const ui = useUiStore.getState();
      const nodes = useGraphStore.getState().nodes;
      const picked = pickEditNode(nodes);
      // lane 13: O opens or closes the intent that has the focus, else the selected one
      const focusedId = target?.closest('.react-flow__node')?.getAttribute('data-id') ?? null;
      const focused = focusedId !== null ? nodes.find((n) => n.id === focusedId) : undefined;
      const nestTarget = focused?.type === 'intent' ? focused : picked?.type === 'intent' ? picked : null;
      if (nestKey({ typing, menuOpen: ui.menu !== null, renameOpen: ui.renameId !== null, count: nestTarget ? nestOf(nestTarget)?.count ?? 0 : null }, e) === 'toggle' && nestTarget) {
        e.preventDefault();
        e.stopPropagation();
        void toggleNest(nestTarget.id);
        return;
      }
      // Enter on a selected code node opens it in the editor, in a browser tab nothing changes
      if (!typing && ui.menu === null && e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        const chosen = nodes.filter((n) => n.selected === true);
        const only = chosen.length === 1 ? chosen[0]! : null;
        if (only && (only.type === 'code_module' || only.type === 'code_symbol')) {
          e.preventDefault();
          openCodeNode(only.id);
          return;
        }
      }
      // an inferred node: Enter accepts, Delete dismisses, F2 opens the title first
      const inferred = inferredKey({ typing, menuOpen: ui.menu !== null, renameOpen: ui.renameId !== null, inferredSelected: inferredOf(picked) !== null }, e);
      if (inferred && picked) {
        e.preventDefault();
        e.stopPropagation();
        if (inferred === 'ignore') return;
        if (inferred === 'accept') void acceptProposal(picked.id);
        else if (inferred === 'dismiss') void dismissProposal(picked.id);
        else if (ui.editConfig.write) renameNode(picked.id);
        else void acceptProposal(picked.id);
        return;
      }
      const action = directKey({ typing, menuOpen: ui.menu !== null, renameOpen: ui.renameId !== null, selectedKind: picked?.type ?? null, write: ui.editConfig.write }, e);
      if (!action) return;
      e.preventDefault();
      if (action === 'rename' && picked) renameNode(picked.id);
      else if (action === 'details' && picked) openDetails(picked.id);
      else if (action === 'menu') {
        if (picked && picked.type) {
          const el = Array.from(document.querySelectorAll('.react-flow__node')).find((n) => n.getAttribute('data-id') === picked.id);
          const r = el?.getBoundingClientRect();
          openNodeMenu(picked.id, inferredOf(picked) ? INFERRED_MENU_KIND : picked.type, { x: (r?.left ?? 0) + MENU_TUNING.nodeInset, y: (r?.top ?? 0) + MENU_TUNING.nodeInset });
        } else openPaneMenu({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

// lane 19, step 20: Tab from a proposal goes on through its column, drawn or not, Shift+Tab from the first one back to its row
function useProposalTab(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!target?.classList.contains('react-flow__node')) return;
      const id = target.getAttribute('data-id');
      if (id === null || !isInferredId(id)) return;
      const stop = proposalTab(useGraphStore.getState().nodes, id, e.shiftKey);
      if (!stop) return;
      e.preventDefault();
      e.stopPropagation();
      focusStop(stop);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

// ctrl+z or cmd+z undoes the newest write when no text field has the focus. inside one it stays the
// browser's own text undo. delete or backspace removes the wire picked with a click.
function useWireEditKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]') != null;
      if (isUndoKey(e, typing)) {
        e.preventDefault();
        void undoLast();
        return;
      }
      const wire = useUiStore.getState().selectedWire;
      if (!typing && wire && (e.key === 'Delete' || e.key === 'Backspace') && !target?.closest('[role="menu"]')) {
        e.preventDefault();
        deleteWire(wire);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

// the canvas and the edit panel fill what is left under the bar and the problems list, so nothing sits on a node
const SHELL_STYLE: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100vw',
  height: '100vh',
  display: 'flex',
  flexDirection: 'column',
};

// the state bar sits above this row. the canvas area and, from DOCK_TUNING.fromPx up, the details dock share it side by side (lane 20).
// the legend lies over the right side of the canvas area, so opening it never changes the canvas's size
const MIDDLE_STYLE: CSSProperties = { position: 'relative', overflow: 'hidden', display: 'flex', flex: '1 1 auto', minHeight: 0 };
const CANVAS_AREA_STYLE: CSSProperties = { position: 'relative', flex: '1 1 auto', minHeight: 0, minWidth: 0 };

const ERROR_STYLE: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--ig-text)',
  fontFamily: 'var(--ig-font-mono, monospace)',
  fontSize: '13px',
  padding: '24px',
  textAlign: 'center',
  whiteSpace: 'pre-wrap',
};

export function App(): JSX.Element {
  const nodes = useGraphNodes();
  const edges = useGraphEdges();
  const status = useGraphStatus();
  const graphLoaded = useGraphLoaded();
  const layoutReady = useLayoutReady();
  const errorMessage = useGraphError();
  const live = useMemo(() => readLiveSource(window.location.search, window.__INTENTGRAPH_LIVE__), []);
  const focus = useMemo(() => readFocus(window.location.search), []);
  const pendingSelect = useUiStore((s) => s.pendingSelect);
  const editNodeId = useSettledId(useGraphStore((s) => pickEditNode(s.nodes)?.id ?? null));
  // picked once, when the first laid-out graph arrives. later updates never refit.
  const [fitNodeIds, setFitNodeIds] = useState<string[] | null | undefined>(undefined);
  const focusSelected = useRef(false);

  useEffect(() => {
    if (status === 'idle') {
      void loadGraphFromJson(live ? { url: live.graphUrl, reveal: focus } : { reveal: focus });
    }
  }, [status, live, focus]);

  useEffect(() => {
    if (layoutReady && fitNodeIds === undefined) {
      setFitNodeIds(firstFit(nodes, focus));
      // ?focus= also selects the node, so "reveal in graph" shows it picked
      // once only: a store update can render again before the state above lands
      const picked = focus !== null && !focusSelected.current ? selectOnly(nodes as Node[], focus) : null;
      focusSelected.current = true;
      if (picked) useGraphStore.getState().setGraph(picked, useGraphStore.getState().edges);
    }
  }, [layoutReady, fitNodeIds, nodes, focus]);

  useEffect(() => {
    useUiStore.getState().setEditConfig(readEditConfig(window.__INTENTGRAPH_LIVE__));
    useUiStore.getState().setLive(live !== null);
  }, [live]);

  // a node the page just created is selected once a live update brings it, so its panel opens
  useEffect(() => {
    if (!pendingSelect) return;
    const next = selectOnly(nodes, pendingSelect);
    if (!next) return;
    useGraphStore.getState().setGraph(next, useGraphStore.getState().edges);
    useUiStore.getState().setPendingSelect(null);
    // the layout that brought it may have put it out of view, the panel's own pan waits out a double-click (lane 18)
    useUiStore.getState().pickInView(pendingSelect);
    // lane 19: a proposal back from an undo takes the keyboard focus, so Enter or Delete go on from it
    if (isInferredId(pendingSelect)) window.setTimeout(() => focusWhenDrawn(pendingSelect), 0);
  }, [nodes, pendingSelect]);

  // lane 19: the wait has a limit, so a later update cannot select something by surprise
  useEffect(() => {
    if (!pendingSelect) return undefined;
    const t = window.setTimeout(() => {
      if (useUiStore.getState().pendingSelect === pendingSelect) useUiStore.getState().setPendingSelect(null);
    }, NEXT_TUNING.pendingWaitMs);
    return () => window.clearTimeout(t);
  }, [pendingSelect]);

  // lane 19: a settled proposal stays dim until the update takes it away. the html element carries the
  // selected ids of the store for scripts, a node outside the window is selected but not in the page
  useEffect(() => {
    const ui = useUiStore.getState();
    ui.setSettling(pruneSettling(ui.settling, nodes));
    document.documentElement.dataset['selected'] = nodes.filter((n) => n.selected === true).map((n) => n.id).join(' ');
    // the update after a press draws the nodes again, the focus stays on the next proposal
    window.requestAnimationFrame(keepFocusThroughUpdate);
  }, [nodes]);

  useLiveUpdates(live);
  useDirectEditKeys();
  useWireEditKeys();
  useProposalTab();
  const handleNodesChange = useCallback(onSelectionChange, []);

  if (status === 'error' && errorMessage) {
    return (
      <div style={SHELL_STYLE}>
        <div style={ERROR_STYLE}>
          {`Failed to load graph.json:\n\n${errorMessage}\n\nRun \`pnpm tsx scripts/seed-dev-db.ts\` to regenerate.`}
        </div>
      </div>
    );
  }

  return (
    <div style={SHELL_STYLE}>
      <StateBar />
      <ProblemsPanel />
      <AgentsPanel />
      <div style={MIDDLE_STYLE}>
      <div style={CANVAS_AREA_STYLE}>
      <GraphCanvas
        nodes={nodes as Parameters<typeof GraphCanvas>[0]['nodes']}
        edges={edges as Parameters<typeof GraphCanvas>[0]['edges']}
        graphLoaded={graphLoaded}
        layoutReady={layoutReady && fitNodeIds !== undefined}
        fitNodeIds={fitNodeIds ?? null}
        onNodesChange={handleNodesChange}
        clearPanelFor={editNodeId}
      />
      <EditPanel host="canvas" />
      <Legend />
      </div>
      <Dock />
      </div>
      <Notice />
    </div>
  );
}
