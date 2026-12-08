// lane 20: the details dock. a column at the right of the canvas from DOCK_TUNING.fromPx of window width up,
// always there, folded to a rail by its button or the fold key. the canvas ends where it begins, so a click
// selects and shows its details here and the graph never moves. under that width the panel is the sheet.
// the dock is a frame: what it shows is the edit panel's content, and its own small views when nothing is picked.

import type { Node } from '@xyflow/react';
import { ChevronsLeft } from 'lucide-react';
import { useEffect, type CSSProperties } from 'react';

import { getNodeIcon, type NodeKind } from '../graph/nodes/nodeIcons.js';
import { DOCK_TUNING } from '../graph/view-tuning.js';
import { useGraphStore } from '../store/graph-slice.js';
import { placeFor, useUiStore } from '../store/ui-slice.js';
import { codeFacts, dockWidth, idleView, isDockKey, onlySelected, selectedCount } from './dock-model.js';
import { EditPanel } from './EditPanel.js';
import { DockedContext, FOLD_KEY_LABEL, FoldButton, RAIL_BUTTON } from './DockParts.js';

const FRAME: CSSProperties = {
  position: 'relative',
  flex: '0 0 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  borderLeft: '1px solid var(--ig-edge)',
  background: 'var(--ig-node)',
  color: 'var(--ig-text)',
  fontSize: '13px',
};
const IDLE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '12px', padding: '14px', overflowY: 'auto', minHeight: 0 };
const HEADER: CSSProperties = { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '24px' };
const MUTED: CSSProperties = { fontSize: '12px', opacity: 0.75, lineHeight: 1.45 };
const KBD: CSSProperties = { fontFamily: 'var(--ig-font-mono, monospace)', fontSize: '11px', padding: '1px 5px', border: '1px solid var(--ig-edge)', borderRadius: '4px', whiteSpace: 'nowrap' };
// the window's width decides the place. one listener for the page, in the frame that is always mounted
function usePlaceFromWindow(): void {
  useEffect(() => {
    const on = (): void => useUiStore.getState().setPanelPlace(placeFor(window.innerWidth));
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
}

// the fold key, wherever the focus is but in a text field, a menu or a rename field
function useFoldKey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]') != null;
      const ui = useUiStore.getState();
      // folded, no panel is mounted to take Esc, so the dock clears the selection itself
      if (e.key === 'Escape' && ui.panelPlace === 'dock' && ui.dockFolded && ui.menu === null && ui.renameId === null && !typing) {
        const g = useGraphStore.getState();
        if (g.nodes.some((n) => n.selected === true)) g.setGraph(g.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), g.edges);
        return;
      }
      if (!isDockKey(e, { typing, menuOpen: ui.menu !== null, renameOpen: ui.renameId !== null, place: ui.panelPlace }, DOCK_TUNING.foldKey)) return;
      e.preventDefault();
      ui.setDockFolded(!ui.dockFolded);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const KEYS: ReadonlyArray<{ keys: string; what: string }> = [
  { keys: 'Click', what: 'select a node, its details show here' },
  { keys: 'F', what: 'fit the graph to the window' },
  { keys: 'Esc', what: 'clear the selection' },
];

/** nothing selected: one line and the three keys a new person needs */
function EmptyDetails(): JSX.Element {
  return (
    <div style={IDLE} data-dock-empty="">
      <div style={HEADER}>
        <span style={{ fontWeight: 600 }}>Details</span>
        <FoldButton />
      </div>
      <div style={MUTED}>Click a node to see its details here.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px', alignItems: 'center', fontSize: '12px' }}>
        {KEYS.map((k) => (
          <div key={k.keys} style={{ display: 'contents' }}>
            <kbd style={KBD}>{k.keys}</kbd>
            <span style={{ opacity: 0.8 }}>{k.what}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** a code node: its name, kind and path, read only */
function CodeDetails(props: { node: Node }): JSX.Element {
  const facts = codeFacts(props.node);
  const Icon = getNodeIcon((props.node.type ?? 'code_module') as NodeKind);
  return (
    <div style={IDLE} data-dock-code={props.node.id}>
      <div style={HEADER}>
        <Icon size={18} />
        <span style={{ fontWeight: 600 }} data-dock-code-kind="">{facts.kind}</span>
        <FoldButton />
      </div>
      <div style={{ fontSize: '14px', fontWeight: 600, overflowWrap: 'anywhere' }} data-dock-code-name="">
        {facts.name}
      </div>
      {facts.path ? (
        <div style={{ ...MUTED, fontFamily: 'var(--ig-font-mono, monospace)', overflowWrap: 'anywhere' }} data-dock-code-path="">
          {facts.path}
        </div>
      ) : null}
      <div style={MUTED}>Read only. Code is shown as it is, its spec lives in the intents bound to it.</div>
    </div>
  );
}

function ManyDetails(props: { count: number }): JSX.Element {
  return (
    <div style={IDLE} data-dock-many={props.count}>
      <div style={HEADER}>
        <span style={{ fontWeight: 600 }}>{props.count} nodes selected</span>
        <FoldButton />
      </div>
      <div style={MUTED}>Click one node to see its details.</div>
    </div>
  );
}

/** what the dock shows when the edit panel has nothing: empty, a code node, or a count. reads the one selected node, not the list */
export function DockIdle(): JSX.Element {
  const count = useGraphStore((s) => selectedCount(s.nodes));
  const only = useGraphStore((s) => onlySelected(s.nodes));
  const view = idleView(count, only);
  if (view.kind === 'code') return <CodeDetails node={view.node} />;
  if (view.kind === 'many') return <ManyDetails count={view.count} />;
  return <EmptyDetails />;
}

export function Dock(): JSX.Element | null {
  usePlaceFromWindow();
  useFoldKey();
  const place = useUiStore((s) => s.panelPlace);
  const folded = useUiStore((s) => s.dockFolded);
  if (place !== 'dock') return null;
  const width = dockWidth(place, folded, DOCK_TUNING);
  if (folded) {
    return (
      <aside style={{ ...FRAME, width }} data-dock="folded" aria-label="Details, folded">
        <button type="button" style={RAIL_BUTTON} data-dock-open="" aria-label={`Open the details (${FOLD_KEY_LABEL})`} title={`Open the details (${FOLD_KEY_LABEL})`} onClick={() => useUiStore.getState().setDockFolded(false)}>
          <ChevronsLeft size={16} />
        </button>
      </aside>
    );
  }
  return (
    <aside style={{ ...FRAME, width }} data-dock="open" aria-label="Details" className="nowheel">
      <DockedContext.Provider value={true}>
        <EditPanel host="dock" idle={<DockIdle />} />
      </DockedContext.Provider>
    </aside>
  );
}
