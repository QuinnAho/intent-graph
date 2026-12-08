// the list of lanes under the bar (lane 14), in the room the problems list uses. one row per lane that is
// active or holds changes: what it does, its branch, role and model, how long since its newest change,
// its files and how much of the graph it touches. lanes with nothing fold into one last line.
// a click or Enter on a row picks the lane: its nodes lit, the rest dimmed, the view fitted to them.
// arrows and Tab move through the rows, Esc clears a pick and then closes, the focus goes back to the group.

import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { AtWorkGlyph } from '../graph/nodes/shared/AtWorkMark.js';
import { useAgentsStore } from '../store/agents.js';
import { useGraphNodesBesidesSelection } from '../store/selectors.js';
import { useUiStore } from '../store/ui-slice.js';
import { agentRows, emptyWords, type AgentRow } from './agents-model.js';
import { clearPick, closeAgents, pickLane } from './agents-actions.js';
import { AGENTS_TUNING } from './agents-tuning.js';

const MUTED = 'var(--ig-text-muted, #8b949e)';
const ROOM: CSSProperties = { flex: '0 0 auto', padding: '4px 8px', borderBottom: '1px solid var(--ig-edge)', background: 'var(--ig-canvas)', minWidth: 0 };
const LIST: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  maxHeight: `${AGENTS_TUNING.listMaxVh}vh`,
  overflowY: 'auto',
  margin: 0,
  padding: '4px 6px',
  listStyle: 'none',
  borderRadius: '8px',
  border: '1px solid var(--ig-edge)',
  background: 'var(--ig-node)',
  color: 'var(--ig-text)',
  fontSize: '12px',
};
const ROW: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  padding: '5px 8px',
  border: 'none',
  borderLeft: '3px solid transparent',
  borderRadius: '6px',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
};
const LINE: CSSProperties = { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, width: '100%' };
const CUT: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 };

function Row(props: { row: AgentRow; picked: boolean }): JSX.Element {
  const { row, picked } = props;
  const none = row.touched === 0;
  return (
    <li data-agent-lane={row.lane} style={{ minWidth: 0 }}>
      <button
        type="button"
        className="ig-agent-row"
        data-agent-row={row.lane}
        data-agent-state={row.state}
        data-agent-touched={row.touched}
        aria-pressed={picked}
        aria-disabled={none}
        title={row.title}
        style={{ ...ROW, ...(picked ? { background: 'rgba(57, 197, 207, 0.12)', borderLeftColor: AGENTS_TUNING.idleLine } : {}), ...(none ? { cursor: 'default' } : {}) }}
        onClick={none ? undefined : () => pickLane(row.lane)}
      >
        <span style={LINE}>
          <AtWorkGlyph active={row.state === 'active'} />
          <span data-agent-head="" style={{ ...CUT, flex: '0 1 auto', fontWeight: 600 }}>{row.head}</span>
          {row.meta.length > 0 ? (
            <span data-agent-meta="" style={{ ...CUT, flex: '0 4 auto', fontSize: '11px', color: MUTED }}>{row.meta.join(' · ')}</span>
          ) : null}
          <span data-agent-ago="" style={{ marginLeft: 'auto', flexShrink: 0, paddingLeft: '8px', fontSize: '11px', color: MUTED, whiteSpace: 'nowrap' }}>
            {row.state === 'active' ? 'at work' : 'idle'}, {row.ago}
          </span>
        </span>
        <span style={{ ...LINE, paddingLeft: '22px', fontSize: '11px', color: MUTED }}>
          <span data-agent-files="" style={CUT}>{row.files}</span>
          <span aria-hidden>·</span>
          <span data-agent-touches="" style={{ ...CUT, ...(none ? { fontStyle: 'italic' } : {}) }}>{row.touches}</span>
        </span>
      </button>
    </li>
  );
}

function EmptyLine(props: { names: ReadonlyArray<string>; open: boolean }): JSX.Element {
  const { names, open } = props;
  return (
    <li style={{ minWidth: 0, borderTop: '1px solid var(--ig-edge)', marginTop: '2px', paddingTop: '2px' }}>
      <button
        type="button"
        className="ig-agent-row"
        data-agents-empty={names.length}
        aria-expanded={open}
        title={open ? 'Hide their branch names' : 'Show their branch names. These worktrees have no changed file and no recent change.'}
        style={{ ...ROW, color: MUTED }}
        onClick={() => useAgentsStore.getState().setEmptyOpen(!open)}
      >
        <span style={LINE}>
          <AtWorkGlyph active={false} />
          <span style={CUT}>{emptyWords(names.length)}</span>
          <span aria-hidden style={{ marginLeft: 'auto', flexShrink: 0, fontSize: '11px' }}>{open ? 'hide' : 'show'}</span>
        </span>
      </button>
      {open ? (
        <div data-agents-empty-names="" style={{ padding: '2px 8px 6px 30px', fontSize: '11px', color: MUTED, overflowWrap: 'anywhere' }}>
          {names.join(', ')}
        </div>
      ) : null}
    </li>
  );
}

// arrows move through the buttons of the list, the ends stay put
function onListKey(e: ReactKeyboardEvent<HTMLUListElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button'));
  const at = buttons.findIndex((b) => b === document.activeElement);
  const next = buttons[Math.min(buttons.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

export function AgentsPanel(): JSX.Element | null {
  const agents = useAgentsStore((s) => s.agents);
  const open = useAgentsStore((s) => s.open);
  const pick = useAgentsStore((s) => s.pick);
  const emptyOpen = useAgentsStore((s) => s.emptyOpen);
  const now = useAgentsStore((s) => s.now);
  const nodes = useGraphNodesBesidesSelection();
  const { rows, empty } = useMemo(() => agentRows(agents, nodes, now, AGENTS_TUNING.taskCutChars), [agents, nodes, now]);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = open && agents.length > 0;
  const picked = pick?.lane ?? null;

  // Esc clears a pick first, then closes the list. a field, a menu or an open legend keeps its own Esc.
  useEffect(() => {
    if (!shown && picked === null) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [data-legend]') || useUiStore.getState().menu !== null) return;
      e.preventDefault();
      if (useAgentsStore.getState().pick !== null) clearPick();
      else closeAgents();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, picked]);

  // opened from the group: the focus moves to the first row, so arrows and Enter work at once
  useEffect(() => {
    if (!shown) return;
    if (document.activeElement?.closest('[data-bar-count="agents"]')) listRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [shown]);

  if (!shown) return null;
  return (
    <div style={ROOM} data-agents-room="">
      <ul ref={listRef} id="ig-agents-list" style={LIST} aria-label="Agents: who is working on what" data-agents-list="" onKeyDown={onListKey}>
        {rows.map((r) => (
          <Row key={r.lane} row={r} picked={r.lane === picked} />
        ))}
        {rows.length === 0 ? <li data-agents-none="" style={{ padding: '5px 8px', color: MUTED }}>Nobody is at work and no worktree holds a change.</li> : null}
        {empty.length > 0 ? <EmptyLine names={empty} open={emptyOpen} /> : null}
      </ul>
    </div>
  );
}
