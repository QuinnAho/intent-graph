// side panel for the selected spec node: title and body editable, check status,
// anchors and warnings read only. Ctrl+S saves, Esc cancels. a save carries the hash
// the panel loaded, so an edit made on disk meanwhile comes back as a conflict.
// also holds the short form a concept's add button opens.

import type { Node } from '@xyflow/react';
import { Equal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from 'react';

import { getNodeIcon, type NodeKind } from '../graph/nodes/nodeIcons.js';
import { DriftMark, RobotIcon, StatusMark, type CheckStatus, type DriftInfo } from '../graph/nodes/shared/nodeChrome.js';
import { useGraphStore } from '../store/graph-slice.js';
import { useUiStore } from '../store/ui-slice.js';
import { createIntent, fetchEditableNode, saveNode, type EditableNode } from '../transport/edit-api.js';
import { escapeLayer } from './direct-edit-model.js';
import { focusNode, renameNode } from './direct-edit-actions.js';
import { acceptProposal, dismissProposal, panelPress } from './inferred-actions.js';
import { inferredOf, inferredWords, sameAsLabel, type InferredInfo } from './inferred-model.js';
import { useSettledId } from './use-settled-id.js';
import { isDirty, isSaveKey, kindsProblem, pickEditNode, titleProblem, toggleKind, type Draft } from './edit-model.js';
import { CREATE_TUNING } from './edit-tuning.js';
import { MARK_TUNING, PANEL_TUNING } from '../graph/view-tuning.js';
import { NO_CHECK_HOW, NO_CHECK_WORDS, nodeMark, pendingTitle } from './glance-model.js';
import { sheetTopPx } from './next-proposal-model.js';
import { FoldButton, useDocked } from './DockParts.js';

const PANEL: CSSProperties = {
  position: 'absolute',
  top: `${PANEL_TUNING.margin}px`,
  right: `${PANEL_TUNING.margin}px`,
  bottom: `${PANEL_TUNING.margin}px`,
  width: `min(${PANEL_TUNING.width}px, calc(100vw - ${2 * PANEL_TUNING.margin}px))`,
  zIndex: 20,
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  padding: '14px',
  overflowY: 'auto',
  boxSizing: 'border-box',
  background: 'var(--ig-node)',
  border: '1px solid var(--ig-edge)',
  borderRadius: '12px',
  boxShadow: '0 10px 24px rgba(0, 0, 0, 0.35)',
  color: 'var(--ig-text)',
  fontSize: '13px',
};

// lane 17: under 600 px the panel is a sheet at the foot, half the canvas at most, the graph stays visible above
const SHEET: CSSProperties = {
  ...PANEL,
  top: 'auto',
  left: `${PANEL_TUNING.margin}px`,
  width: 'auto',
  maxHeight: `calc(${PANEL_TUNING.sheetShare * 100}% - ${PANEL_TUNING.margin}px)`,
};
// lane 20: in the dock the panel is the dock's content. no layer, no shadow, it fills the column and scrolls inside it
const DOCKED: CSSProperties = {
  ...PANEL,
  position: 'relative',
  top: 'auto',
  right: 'auto',
  bottom: 'auto',
  width: 'auto',
  flex: '1 1 auto',
  minHeight: 0,
  zIndex: 'auto',
  background: 'transparent',
  border: 'none',
  borderRadius: 0,
  boxShadow: 'none',
};
// the place is worked out once for the page from the window's width (Dock.tsx), with the dock off it is the sheet or the float as before
function usePanelStyle(): CSSProperties {
  const place = useUiStore((s) => s.panelPlace);
  return place === 'dock' ? DOCKED : place === 'sheet' ? SHEET : PANEL;
}

/** the X, or in the dock the fold button in its place */
function CloseOrFold(props: { onClose: () => void }): JSX.Element {
  const docked = useDocked();
  if (docked) return <FoldButton />;
  return (
    <button type="button" style={ICON_BUTTON} aria-label="Close panel" onClick={props.onClose}>
      <X size={16} />
    </button>
  );
}

const HEADER: CSSProperties = { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '24px' };
const LABEL: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', opacity: 0.75 };
const FIELD: CSSProperties = {
  font: 'inherit',
  fontSize: '13px',
  fontWeight: 400,
  letterSpacing: 'normal',
  textTransform: 'none',
  color: 'var(--ig-text)',
  background: 'var(--ig-canvas)',
  border: '1px solid var(--ig-edge)',
  borderRadius: '6px',
  padding: '7px 9px',
  boxSizing: 'border-box',
  width: '100%',
};
const BODY_FIELD: CSSProperties = { ...FIELD, minHeight: `${PANEL_TUNING.bodyMinPx}px`, resize: 'vertical', fontFamily: 'var(--ig-font-mono, monospace)', fontSize: '12px', lineHeight: 1.45 };
// lane 20: in the dock the fields drop their own box, the quiet class draws it on hover and focus
const bare = (style: CSSProperties): CSSProperties => Object.fromEntries(Object.entries(style).filter(([k]) => k !== 'background' && k !== 'border')) as CSSProperties;
const QUIET_TITLE: CSSProperties = { ...bare(FIELD), fontSize: '15px', fontWeight: 600 };
const QUIET_BODY: CSSProperties = bare(BODY_FIELD);
// in the sheet the body starts shorter, so title, body and the Save row fit in half the canvas
const SHEET_BODY_FIELD: CSSProperties = { ...BODY_FIELD, minHeight: `${PANEL_TUNING.sheetBodyMinPx}px` };
const READ_TEXT: CSSProperties = { fontWeight: 400, letterSpacing: 'normal', textTransform: 'none', color: 'var(--ig-text)', lineHeight: 1.45, overflowWrap: 'anywhere', userSelect: 'text' };
const ROW: CSSProperties = { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' };
const BUTTON: CSSProperties = {
  font: 'inherit',
  fontWeight: 600,
  padding: '6px 14px',
  borderRadius: '6px',
  border: '1px solid var(--ig-edge)',
  background: 'transparent',
  color: 'var(--ig-text)',
  cursor: 'pointer',
};
const PRIMARY: CSSProperties = { ...BUTTON, background: 'rgba(120, 169, 255, 0.18)', borderColor: 'rgba(120, 169, 255, 0.7)' };
const ICON_BUTTON: CSSProperties = { ...BUTTON, padding: '2px 4px', marginLeft: 'auto', border: 'none', display: 'inline-flex' };
const SECTION_TITLE: CSSProperties = { fontSize: '11px', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', opacity: 0.75, margin: '0 0 4px' };
const LIST: CSSProperties = { margin: 0, paddingLeft: '18px', fontSize: '12px', lineHeight: 1.5, wordBreak: 'break-word' };
const MUTED: CSSProperties = { fontSize: '12px', opacity: 0.7 };
const UNSAVED: CSSProperties = { color: '#d29922', fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap' };
const NOTE_BASE: CSSProperties = { padding: '8px 10px', borderRadius: '8px', fontSize: '12px', lineHeight: 1.45, border: '1px solid' };
const NOTE_STYLE: Record<'error' | 'ok' | 'info', CSSProperties> = {
  error: { ...NOTE_BASE, borderColor: 'rgba(248, 81, 73, 0.65)', background: 'rgba(248, 81, 73, 0.10)' },
  ok: { ...NOTE_BASE, borderColor: 'rgba(63, 185, 80, 0.55)', background: 'rgba(63, 185, 80, 0.08)' },
  info: { ...NOTE_BASE, borderColor: 'var(--ig-edge)', background: 'transparent' },
};

type Note = { readonly kind: 'error' | 'ok'; readonly text: string } | null;

function NoteBox(props: { note: Note }): JSX.Element | null {
  if (!props.note) return null;
  const { kind, text } = props.note;
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={NOTE_STYLE[kind]} {...(kind === 'error' ? { 'data-edit-error': '' } : { 'data-edit-saved': '' })}>
      {text}
    </div>
  );
}

// whether a menu or a rename field is open right now
function openLayers(): { menuOpen: boolean; renameOpen: boolean } {
  const ui = useUiStore.getState();
  return { menuOpen: ui.menu !== null, renameOpen: ui.renameId !== null };
}

function clearSelection(): void {
  const s = useGraphStore.getState();
  // focus inside the panel would fall to the page body when the panel goes, so it goes back to the node
  const back = document.activeElement?.closest('[data-edit-panel]') ? pickEditNode(s.nodes)?.id ?? null : null;
  s.setGraph(s.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), s.edges);
  focusNode(back);
}

// ctrl+s and esc while the panel is open, wherever the focus is
function useEditKeys(onSave: () => void, onCancel: () => void): void {
  const keys = useRef({ onSave, onCancel });
  keys.current = { onSave, onCancel };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isSaveKey(e)) {
        e.preventDefault();
        keys.current.onSave();
      } else if (e.key === 'Escape') {
        keys.current.onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function KindHeader(props: { kind: string; file?: string; unsaved?: boolean; onClose: () => void }): JSX.Element {
  const Icon = getNodeIcon(props.kind as NodeKind);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
    <div style={HEADER}>
      <Icon size={18} />
      <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{props.kind}</span>
      {props.unsaved ? (
        <span style={UNSAVED} data-unsaved="true" aria-label="unsaved changes">
          ● Unsaved
        </span>
      ) : null}
      <CloseOrFold onClose={props.onClose} />
    </div>
    {props.file ? (
      // the whole path, wrapped at slashes, never cut
      <div style={{ ...MUTED, fontFamily: 'var(--ig-font-mono, monospace)', overflowWrap: 'anywhere' }} data-edit-file="">
        {props.file}
      </div>
    ) : null}
    </div>
  );
}

function NodeEditor(props: { node: Node }): JSX.Element {
  const panelStyle = usePanelStyle();
  // lane 20: in the dock the node reads as details, the fields look like text until touched
  const quiet = useDocked();
  const { node } = props;
  const data = node.data as { kind?: string; checkStatus?: CheckStatus; statusReasons?: ReadonlyArray<string>; drift?: DriftInfo; warnings?: ReadonlyArray<string> };
  const panelMark = nodeMark(data.checkStatus, data.statusReasons, MARK_TUNING.quietPending);
  const config = useUiStore((s) => s.editConfig);
  const graphVersion = useUiStore((s) => s.graphVersion);
  const [loaded, setLoaded] = useState<EditableNode | null>(null);
  // a draft left by the other mount of this editor (dock to sheet and back) is taken up, then kept in the store while it differs
  const [draft, setDraftState] = useState<Draft>(() => {
    const kept = useUiStore.getState().panelDraft;
    return kept && kept.id === props.node.id ? { title: kept.title, body: kept.body } : { title: '', body: '' };
  });
  const keptAtMount = useRef(useUiStore.getState().panelDraft?.id === props.node.id);
  const setDraft = (next: Draft): void => {
    keptAtMount.current = false;
    setDraftState(next);
  };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const dirty = isDirty(loaded, draft);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const request = useRef(0);
  const canEdit = config.write && loaded?.writable === true;

  const load = useCallback(
    async (keepNote: boolean): Promise<void> => {
      const mine = ++request.current;
      const r = await fetchEditableNode(config, node.id);
      // a later load won, or the person started typing while this one was out
      if (mine !== request.current || dirtyRef.current) return;
      if (!r.ok) {
        setNote({ kind: 'error', text: r.message });
        return;
      }
      setLoaded(r.value);
      // the draft this mount took up from the other one stays, whatever is on disk now
      if (keptAtMount.current) {
        keptAtMount.current = false;
        return;
      }
      setDraftState({ title: r.value.title, body: r.value.body });
      if (!keepNote) setNote(null);
    },
    [config, node.id],
  );

  useEffect(() => {
    dirtyRef.current = false;
    setLoaded(null);
    setNote(null);
    void load(false);
  }, [load]);

  // the draft goes to the store while it differs from what is saved, and out of it when it does not
  useEffect(() => {
    if (!loaded) return;
    const ui = useUiStore.getState();
    if (dirty) ui.setPanelDraft({ id: node.id, title: draft.title, body: draft.body });
    else if (ui.panelDraft?.id === node.id) ui.setPanelDraft(null);
  }, [loaded, dirty, draft, node.id]);

  // a live update (this save, or an edit on disk) reloads the panel unless it holds unsaved text
  useEffect(() => {
    if (graphVersion > 0 && !dirtyRef.current) void load(true);
  }, [graphVersion, load]);

  const save = async (): Promise<void> => {
    if (!loaded || !canEdit || busy || !dirty) return;
    const problem = titleProblem(draft.title);
    if (problem) {
      setNote({ kind: 'error', text: problem });
      return;
    }
    setBusy(true);
    const title = draft.title.trim();
    const r = await saveNode(config, node.id, { title, body: draft.body, hash: loaded.hash });
    setBusy(false);
    if (!r.ok) {
      setNote({ kind: 'error', text: r.message });
      return;
    }
    dirtyRef.current = false;
    setLoaded({ ...loaded, title, body: draft.body, hash: r.value.hash });
    setDraft({ title, body: draft.body });
    setNote({ kind: 'ok', text: 'Saved to the spec file.' });
  };

  const cancel = (): void => {
    if (!loaded) return;
    dirtyRef.current = false;
    setDraft({ title: loaded.title, body: loaded.body });
    setNote(null);
    // lane 20: in the dock Cancel goes away with the change, so the focus goes to the title, not the page body
    if (quiet && document.activeElement?.hasAttribute('data-edit-cancel')) titleField.current?.focus();
    // read the file again, so a conflict clears with what is on disk now
    void load(false);
  };

  // Esc undoes unsaved text first, then closes the panel. a menu or a rename field on top takes it first.
  const escape = (): void => {
    const layer = escapeLayer({ ...openLayers(), createOpen: false, panelOpen: true, panelDirty: dirtyRef.current });
    if (layer === 'panel-revert') cancel();
    else if (layer === 'panel-close') clearSelection();
  };
  useEditKeys(() => void save(), escape);

  // the canvas knows whether this panel holds unsaved text, so a rename keeps it
  useEffect(() => {
    useUiStore.getState().setPanelDirtyId(dirty ? node.id : null);
    return () => useUiStore.getState().setPanelDirtyId(null);
  }, [dirty, node.id]);

  // F2 with unsaved text, Enter and "Edit details" put the cursor in the title
  const titleField = useRef<HTMLInputElement>(null);
  const focusId = useUiStore((s) => s.panelFocusId);
  useEffect(() => {
    if (focusId !== node.id || !canEdit || !titleField.current) return;
    titleField.current.focus();
    titleField.current.select();
    useUiStore.getState().setPanelFocusId(null);
  }, [focusId, canEdit, node.id]);
  useEffect(() => () => useUiStore.getState().setPanelFocusId(null), [node.id]);

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    void save();
  };

  return (
    <aside style={panelStyle} data-sheet={panelStyle === SHEET ? 'true' : 'false'} data-edit-panel={node.id} aria-label={`edit ${node.id}`} className="nowheel">
      <KindHeader kind={data.kind ?? node.type ?? 'node'} {...(loaded ? { file: loaded.file } : {})} unsaved={dirty} onClose={clearSelection} />
      {config.readOnlyReason ? (
        <div style={NOTE_STYLE.info} data-read-only="">
          {config.readOnlyReason}
        </div>
      ) : null}
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {canEdit ? (
          <>
            <label style={LABEL}>
              Title
              <input ref={titleField} data-edit-title="" style={quiet ? QUIET_TITLE : FIELD} {...(quiet ? { className: 'ig-quiet-field' } : {})} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label style={LABEL}>
              Body
              <textarea data-edit-body="" style={quiet ? QUIET_BODY : panelStyle === SHEET ? SHEET_BODY_FIELD : BODY_FIELD} {...(quiet ? { className: 'ig-quiet-field' } : {})} value={draft.body} spellCheck onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
            </label>
            {/* lane 20: in the dock Save and Cancel show only while the draft differs from what is saved */}
            {quiet && !dirty && !busy ? null : (
            <div style={ROW}>
              <button type="submit" style={{ ...PRIMARY, opacity: dirty && !busy ? 1 : 0.5 }} aria-disabled={!dirty || busy} data-edit-save="">
                {busy ? 'Saving…' : 'Save'}
              </button>
              <button type="button" style={{ ...BUTTON, opacity: dirty ? 1 : 0.5 }} aria-disabled={!dirty} onClick={dirty ? cancel : undefined} data-edit-cancel="">
                Cancel
              </button>
              <span style={MUTED}>Ctrl+S or Cmd+S saves, Esc cancels</span>
            </div>
            )}
          </>
        ) : (
          // read only: plain text, no field that looks like it takes input
          <>
            <div style={LABEL}>
              Title
              <div style={READ_TEXT} data-read-title="">
                {draft.title}
              </div>
            </div>
            <div style={LABEL}>
              Body
              <div style={{ ...READ_TEXT, fontFamily: 'var(--ig-font-mono, monospace)', fontSize: '12px', whiteSpace: 'pre-wrap' }} data-read-body="">
                {draft.body}
              </div>
            </div>
          </>
        )}
      </form>
      <NoteBox note={note} />
      <section>
        <h3 style={SECTION_TITLE}>Checks</h3>
        <div style={ROW}>
          {panelMark ? (
            <StatusMark status={panelMark} />
          ) : data.checkStatus ? (
            // lane 21: no mark on the node, so the panel says it in words
            <span data-no-check="" title={pendingTitle(data.statusReasons)}>
              <strong style={{ fontWeight: 600 }}>{NO_CHECK_WORDS}.</strong> <span style={MUTED}>{NO_CHECK_HOW}</span>
            </span>
          ) : (
            <span style={MUTED}>no check status</span>
          )}
        </div>
        {data.statusReasons && data.statusReasons.length > 0 ? (
          <ul style={{ ...LIST, marginTop: '6px' }} data-status-reasons="">
            {data.statusReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </section>
      {data.drift ? (
        <section data-drift-panel={data.drift.verdict}>
          <h3 style={SECTION_TITLE}>Drift</h3>
          <div style={ROW}>
            <DriftMark drift={data.drift} />
            <span style={MUTED}>
              {data.drift.entries} {data.drift.entries === 1 ? 'entry' : 'entries'}, decided by {data.drift.decided_by}
            </span>
          </div>
          {data.drift.stale ? (
            <p style={{ ...MUTED, margin: '6px 0 0' }} data-drift-stale-note="">
              Stale: a file this node is bound to changed after the report was written. Run the drift check again.
            </p>
          ) : null}
          <dl style={{ margin: '6px 0 0', fontSize: '12px', lineHeight: 1.5, wordBreak: 'break-word' }}>
            <dt style={MUTED}>Commit</dt>
            <dd style={{ margin: 0, fontFamily: 'var(--ig-font-mono, monospace)' }} data-drift-commit="">{data.drift.commit}</dd>
            <dt style={{ ...MUTED, marginTop: '4px' }}>Evidence</dt>
            <dd style={{ margin: 0 }} data-drift-evidence="">{data.drift.evidence}</dd>
            <dt style={{ ...MUTED, marginTop: '4px' }}>Suggested action</dt>
            <dd style={{ margin: 0 }} data-drift-action="">{data.drift.suggested_action}</dd>
            <dt style={{ ...MUTED, marginTop: '4px' }}>Report written</dt>
            <dd style={{ margin: 0 }}>{data.drift.reported_at}</dd>
          </dl>
        </section>
      ) : null}
      <section data-anchors="">
        <h3 style={SECTION_TITLE}>Anchors (read only)</h3>
        <AnchorList name="realized_by" items={loaded?.realized_by ?? []} />
        <AnchorList name="verified_by" items={loaded?.verified_by ?? []} />
      </section>
      {data.warnings && data.warnings.length > 0 ? (
        <section data-edit-warnings="">
          <h3 style={{ ...SECTION_TITLE, color: '#d29922' }}>Warnings</h3>
          <ul style={LIST}>
            {data.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </aside>
  );
}

function AnchorList(props: { name: string; items: ReadonlyArray<string> }): JSX.Element {
  return (
    <div style={{ marginBottom: '6px' }}>
      <div style={{ ...MUTED, fontFamily: 'var(--ig-font-mono, monospace)' }}>{props.name}</div>
      {props.items.length === 0 ? (
        <div style={{ ...MUTED, paddingLeft: '18px' }}>none</div>
      ) : (
        <ul style={{ ...LIST, fontFamily: 'var(--ig-font-mono, monospace)' }}>
          {props.items.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateForm(props: { parent: string }): JSX.Element {
  const panelStyle = usePanelStyle();
  const config = useUiStore((s) => s.editConfig);
  const close = useUiStore((s) => s.closeCreate);
  const setPendingSelect = useUiStore((s) => s.setPendingSelect);
  const parentTitle = useGraphStore((s) => (s.nodes.find((n) => n.id === props.parent)?.data as { label?: string } | undefined)?.label ?? props.parent);
  const [title, setTitle] = useState('');
  const [kinds, setKinds] = useState<string[]>([...CREATE_TUNING.defaultTargetKinds]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);

  const create = async (): Promise<void> => {
    if (busy || !config.write) return;
    const problem = titleProblem(title);
    if (problem) {
      setNote({ kind: 'error', text: problem });
      return;
    }
    const kindProblem = kindsProblem(kinds);
    if (kindProblem) {
      setNote({ kind: 'error', text: kindProblem });
      return;
    }
    setBusy(true);
    const r = await createIntent(config, props.parent, title.trim(), kinds);
    setBusy(false);
    if (!r.ok) {
      setNote({ kind: 'error', text: r.message });
      return;
    }
    setPendingSelect(r.value.id);
    close();
  };

  useEditKeys(
    () => void create(),
    () => {
      if (escapeLayer({ ...openLayers(), createOpen: true, panelOpen: false, panelDirty: false }) === 'create') close();
    },
  );

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    void create();
  };

  return (
    <aside style={panelStyle} data-sheet={panelStyle === SHEET ? 'true' : 'false'} data-create-form={props.parent} aria-label="new intent" className="nowheel">
      <KindHeader kind="intent" onClose={close} />
      <div style={MUTED}>
        New intent inside <strong>{parentTitle}</strong>. It is saved as a draft under spec/intents/.
      </div>
      {config.readOnlyReason ? (
        <div style={NOTE_STYLE.info} data-read-only="">
          {config.readOnlyReason}
        </div>
      ) : null}
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <label style={LABEL}>
          Title
          <input ref={field} data-create-title="" style={FIELD} value={title} disabled={!config.write || busy} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }} data-create-kinds="">
          <legend style={{ ...LABEL, padding: 0, marginBottom: '4px' }}>Target kinds</legend>
          <div style={MUTED}>What this intent shapes. Pick at least one.</div>
          {CREATE_TUNING.targetKinds.map((k) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
              <input type="checkbox" data-create-kind={k} checked={kinds.includes(k)} disabled={!config.write || busy} onChange={() => setKinds(toggleKind(kinds, k))} />
              {k}
            </label>
          ))}
        </fieldset>
        <div style={ROW}>
          <button type="submit" style={{ ...PRIMARY, opacity: config.write && !busy ? 1 : 0.5 }} disabled={!config.write || busy} data-create-save="">
            {busy ? 'Creating…' : 'Create'}
          </button>
          <button type="button" style={BUTTON} onClick={close} data-create-cancel="">
            Cancel
          </button>
          <span style={MUTED}>Enter creates, Esc cancels</span>
        </div>
      </form>
      <NoteBox note={note} />
    </aside>
  );
}

const WORD: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '1px 8px', borderRadius: '999px', border: '1px dashed var(--ig-edge)', fontSize: '11px', fontWeight: 600 };
const MONO_LIST: CSSProperties = { ...LIST, fontFamily: 'var(--ig-font-mono, monospace)', overflowWrap: 'anywhere' };
// a disabled button must not look like one that works
const OFF: CSSProperties = { opacity: 0.45, cursor: 'not-allowed' };

// lane 19: the three ways to settle a proposal, one component at the top of the panel, under the header.
// it stands at the same place whatever the title and the body, so a queue is settled by clicks at one spot.
// the docked panel of lane 20 takes it as it is
export function InferredActions(props: { id: string }): JSX.Element {
  const config = useUiStore((s) => s.editConfig);
  const { id } = props;
  const off = !config.write;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }} data-inferred-actions="">
      <div style={ROW}>
        <button type="button" style={off ? { ...PRIMARY, ...OFF } : PRIMARY} disabled={off} data-inferred-accept="" title={off ? config.readOnlyReason ?? 'Read only' : 'Accept as a declared intent (Enter)'} onClick={() => panelPress(() => void acceptProposal(id))}>
          Accept
        </button>
        <button type="button" style={off ? { ...BUTTON, ...OFF } : BUTTON} disabled={off} data-inferred-edit="" title={off ? config.readOnlyReason ?? 'Read only' : 'Edit the title, then Enter accepts (F2)'} onClick={() => renameNode(id)}>
          Edit title
        </button>
        <button type="button" style={off ? { ...BUTTON, ...OFF } : BUTTON} disabled={off} data-inferred-dismiss="" title={off ? config.readOnlyReason ?? 'Read only' : 'Dismiss (Delete)'} onClick={() => panelPress(() => void dismissProposal(id))}>
          Dismiss
        </button>
      </div>
      {off ? (
        <div style={MUTED} data-inferred-readonly="">
          {config.readOnlyReason}
        </div>
      ) : (
        <div style={MUTED}>Enter accepts, F2 edits the title first, Delete dismisses. Ctrl+Z undoes.</div>
      )}
    </div>
  );
}

// lane 19: in the sheet the proposal panel keeps its top, so the buttons under it stay put. the top is taken from the canvas
// area with the notice strip counted in (sheetTopPx), the foot gives way to the strip, and the text under the buttons scrolls
const FIXED_SHEET: CSSProperties = { ...SHEET, maxHeight: 'none', overflowY: 'hidden' };
const SHEET_SCROLL: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '12px', flex: '1 1 auto', minHeight: 0, overflowY: 'auto' };
const WIDE_SCROLL: CSSProperties = { display: 'contents' };

// the sheet's top in px, kept up to date as the window or the strip changes
function useSheetTop(on: boolean): [RefObject<HTMLElement>, number | null] {
  const ref = useRef<HTMLElement>(null);
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const area = ref.current?.parentElement;
    if (!on || !area) return undefined;
    const measure = (): void => setTop(sheetTopPx(area.clientHeight, document.querySelector('[data-notice-strip]')?.getBoundingClientRect().height ?? 0, PANEL_TUNING.sheetShare));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(area);
    return () => watch.disconnect();
  }, [on]);
  return [ref, top];
}

// the panel of a proposal: what the model read, from where, and the three ways to settle it
function InferredPanel(props: { node: Node; info: InferredInfo }): JSX.Element {
  const panelStyle = usePanelStyle();
  const sheet = panelStyle === SHEET;
  const [panelRef, sheetTop] = useSheetTop(sheet);
  const { node, info } = props;
  const data = node.data as { label?: unknown; body?: unknown };
  const title = String(data.label ?? node.id);
  const body = typeof data.body === 'string' ? data.body : '';
  const same = sameAsLabel(info);
  useEditKeys(() => {}, () => {
    const { menuOpen, renameOpen } = openLayers();
    if (escapeLayer({ menuOpen, renameOpen, createOpen: false, panelOpen: true, panelDirty: false }) === 'panel-close') clearSelection();
  });
  return (
    <aside ref={panelRef} style={sheet ? { ...FIXED_SHEET, ...(sheetTop === null ? {} : { top: `${sheetTop}px` }) } : panelStyle} data-sheet={sheet ? 'true' : 'false'} data-edit-panel={node.id} data-inferred-panel={info.proposal_id} aria-label="Inferred intent">
      <div style={HEADER}>
        <RobotIcon size={18} />
        <span style={{ fontWeight: 600 }}>Inferred intent</span>
        <CloseOrFold onClose={clearSelection} />
      </div>
      <InferredActions id={node.id} />
      <div style={sheet ? SHEET_SCROLL : WIDE_SCROLL} data-inferred-scroll="">
      <div style={ROW}>
        {inferredWords(info).map((w) => (
          <span key={w} style={WORD} data-panel-word={w}>
            {w}
          </span>
        ))}
      </div>
      <div style={LABEL}>
        Title
        <div style={{ ...READ_TEXT, fontSize: '14px', fontWeight: 600 }} data-inferred-title="">
          {title}
        </div>
      </div>
      <div style={LABEL}>
        What the code is for
        <div style={{ ...READ_TEXT, whiteSpace: 'pre-wrap' }} data-inferred-body="">
          {body}
        </div>
      </div>
      {same ? (
        <div style={NOTE_STYLE.info} data-inferred-same="">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
            <Equal size={14} aria-hidden /> {same.charAt(0).toUpperCase() + same.slice(1)}
          </span>
          <div style={{ marginTop: '4px', opacity: 0.85 }}>The model says this restates a declared intent. Dismiss it as a duplicate, or accept it as its own intent.</div>
        </div>
      ) : null}
      {info.planned ? (
        <div style={NOTE_STYLE.info} data-inferred-planned="">
          Planned. Every file it cites is a placeholder, so this code does not work yet.
        </div>
      ) : null}
      <div>
        <p style={SECTION_TITLE}>Read from</p>
        <div style={{ ...MUTED, fontFamily: 'var(--ig-font-mono, monospace)', overflowWrap: 'anywhere' }} data-inferred-folder="">
          {info.folder}
        </div>
      </div>
      <div>
        <p style={SECTION_TITLE}>Evidence</p>
        <ul style={MONO_LIST} data-inferred-evidence="">
          {info.anchors.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      </div>
    </aside>
  );
}

/** the panel's content. host says where it is mounted: over the canvas (float and sheet) or in the dock (lane 20), and only the one that fits the place draws */
export function EditPanel(props: { host: 'canvas' | 'dock'; idle?: ReactNode }): JSX.Element | null {
  const place = useUiStore((s) => s.panelPlace);
  const createParent = useUiStore((s) => s.createParent);
  const picked = useGraphStore((s) => pickEditNode(s.nodes));
  const settled = useSettledId(picked?.id ?? null);
  // a draft belongs to the node it was typed for: another selection or none drops it
  const pickedId = picked?.id ?? null;
  useEffect(() => {
    const ui = useUiStore.getState();
    if (ui.panelDraft && ui.panelDraft.id !== pickedId) ui.setPanelDraft(null);
  }, [pickedId]);
  const docked = place === 'dock';
  if (docked !== (props.host === 'dock')) return null;
  // in the dock nothing moves under the pointer, so the details show at once, without the double-click wait
  const node = picked && (docked || picked.id === settled) ? picked : null;
  if (createParent) return <CreateForm key={createParent} parent={createParent} />;
  if (!node) return docked ? <>{props.idle ?? null}</> : null;
  const info = inferredOf(node);
  if (info) return <InferredPanel key={node.id} node={node} info={info} />;
  return <NodeEditor key={node.id} node={node} />;
}
