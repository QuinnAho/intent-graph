// the project state bar (lane 11): one row at the top, always there, never over a node or the panel.
// what the spec declares, check status, drift, open proposals and problems, each a mark and a word.
// every count is a button that selects the next node in that state. a zero is dim, never hidden,
// so the bar does not jump. it reads the live graph from the store, so it follows every update.

import type { Node } from '@xyflow/react';
import { CircleHelp, Clock, Folder, Lock, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Children, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

import { getNodeIcon } from '../graph/nodes/nodeIcons.js';
import { CHECK_MARK, DRIFT_MARK } from '../graph/nodes/shared/nodeChrome.js';
import { useGraphNodesBesidesSelection } from '../store/selectors.js';
import { problemsLabel, useProblemsStore } from '../store/problems.js';
import { useUiStore } from '../store/ui-slice.js';
import { BAR, COUNT_BUTTON, GROUP, GROUP_HEAD, GROUP_LABEL } from './bar-styles.js';
import { selectNextIn } from './glance-actions.js';
import { CHECK_STATES, DRIFT_STATES, GROUP_TITLES, NO_CHECKS_SHORT, NO_CHECKS_WORDS, SPEC_STATES, countLabel, countTitle, glanceCounts, legendWords, shownStates, type GlanceState } from './glance-model.js';
import { GLANCE_TUNING } from './glance-tuning.js';
import { InferredCount } from './InferredCount.js';
import { AgentsGroup } from './AgentsGroup.js';
import { useAgentsStore } from '../store/agents.js';

const MUTED = 'var(--ig-text-muted, #8b949e)';

function markOf(state: GlanceState): { Icon: LucideIcon; color: string } {
  if (state === 'verified' || state === 'failed' || state === 'pending') return CHECK_MARK[state];
  if (state === 'drift' || state === 'unclear' || state === 'aligned') {
    // the bar sits on the panel colour, so the loud drift mark keeps its red as the icon colour
    const m = DRIFT_MARK[state];
    return { Icon: m.Icon, color: state === 'drift' ? m.border : m.color };
  }
  if (state === 'stale') return { Icon: Clock, color: MUTED };
  return { Icon: getNodeIcon(state === 'inferred' ? 'intent' : state), color: 'currentColor' };
}

function useNarrowWindow(px: number = GLANCE_TUNING.narrowPx): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth < px);
  useEffect(() => {
    const on = (): void => setNarrow(window.innerWidth < px);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [px]);
  return narrow;
}

const zeroStyle =(n: number): CSSProperties => (n === 0 ? { opacity: GLANCE_TUNING.zeroOpacity, cursor: 'default' } : {});

function Count(props: { state: GlanceState; n: number }): JSX.Element {
  const { state, n } = props;
  const { Icon, color } = markOf(state);
  return (
    <button
      type="button"
      className="ig-bar-count"
      data-bar-count={state}
      data-count={n}
      aria-disabled={n === 0}
      title={countTitle(state, n)}
      style={{ ...COUNT_BUTTON, ...zeroStyle(n) }}
      onClick={n === 0 ? undefined : () => selectNextIn(state)}
    >
      <Icon size={14} color={color} aria-hidden />
      {countLabel(state, n)}
    </button>
  );
}

function Group(props: { label: string; title: string; name: string; compact?: boolean; children: ReactNode }): JSX.Element | null {
  const items = Children.toArray(props.children);
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label={props.title} title={props.title} data-bar-group={props.name} style={GROUP}>
      <span style={GROUP_HEAD}>
        {props.compact ? null : <span className="ig-group-label" style={GROUP_LABEL}>{props.label}</span>}
        {items[0]}
      </span>
      {items.slice(1)}
    </div>
  );
}

function ProblemsCount(props: { compact: boolean }): JSX.Element | null {
  const problems = useProblemsStore((s) => s.problems);
  const open = useProblemsStore((s) => s.open);
  const n = problems.length;
  if (props.compact && n === 0) return null;
  return (
    <button
      type="button"
      className="ig-bar-count"
      data-bar-count="problems"
      data-count={n}
      aria-disabled={n === 0}
      aria-expanded={n > 0 && open}
      title={n === 0 ? 'No spec file problems.' : `${problemsLabel(problems)} in spec files. Click to ${open ? 'close' : 'open'} the list.`}
      style={{ ...COUNT_BUTTON, ...zeroStyle(n) }}
      onClick={
        n === 0
          ? undefined
          : () => {
              // lane 14: one list under the bar at a time
              if (!open) useAgentsStore.getState().setOpen(false);
              useProblemsStore.getState().setOpen(!open);
            }
      }
    >
      <TriangleAlert size={14} color="#d29922" aria-hidden />
      {n === 0 ? '0 problems' : problemsLabel(problems)}
    </button>
  );
}

function ReadOnly(props: { compact: boolean }): JSX.Element | null {
  const reason = useUiStore((s) => s.editConfig.readOnlyReason);
  if (!reason) return null;
  if (props.compact) {
    return (
      <span data-bar-read-only="" title={reason} role="img" aria-label={reason} style={{ display: 'inline-flex', alignItems: 'center', color: MUTED, margin: '0 4px' }}>
        <Lock size={13} aria-hidden />
      </span>
    );
  }
  return (
    <span data-bar-read-only="" title={reason} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: '88px', flex: '1 1 0', overflow: 'hidden', color: MUTED, marginLeft: '6px' }}>
      <Lock size={13} aria-hidden style={{ flexShrink: 0 }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{reason}</span>
    </span>
  );
}

// lane 17: the folder the page shows, its last segment only, and a dot while the page is live
function Place(props: { compact: boolean }): JSX.Element | null {
  const folder = useUiStore((s) => s.folder);
  const live = useUiStore((s) => s.live);
  if (!folder && !live) return null;
  return (
    <span data-bar-place="" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flex: '1 1 0', minWidth: '48px', maxWidth: props.compact ? `${GLANCE_TUNING.compactFolderPx}px` : '220px', marginRight: '4px', fontWeight: 600 }}>
      {folder ? (
        <span data-bar-folder={folder} title={`The folder this graph is read from: ${folder}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', minWidth: 0 }}>
          <Folder size={14} aria-hidden style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder}</span>
        </span>
      ) : null}
      {live ? <span data-bar-live="" role="img" aria-label="live" title={GROUP_TITLES.live} style={LIVE_DOT} /> : null}
    </span>
  );
}

const LIVE_DOT: CSSProperties = { width: '8px', height: '8px', borderRadius: '50%', background: '#3fb950', boxShadow: '0 0 0 3px rgba(63, 185, 80, 0.2)', flexShrink: 0 };

export function LegendButton(): JSX.Element {
  const open = useUiStore((s) => s.legendOpen);
  const openedOnce = useUiStore((s) => s.legendOpenedOnce);
  const compact = useNarrowWindow(GLANCE_TUNING.compactBarPx);
  // lane 17: the legend never opens by itself, so the "?" says what it is until it was opened once
  const words = legendWords(openedOnce, compact);
  return (
    <button
      type="button"
      data-legend-button=""
      aria-expanded={open}
      aria-controls="ig-legend"
      aria-label="Legend: what the marks and keys mean"
      title="Legend: what the marks and keys mean"
      className="ig-bar-count"
      style={{ ...COUNT_BUTTON, padding: '0 5px', marginLeft: 'auto', border: '1px solid var(--ig-edge)', gap: '4px' }}
      onClick={() => useUiStore.getState().setLegendOpen(!open)}
    >
      <CircleHelp size={15} aria-hidden />
      {words ? <span data-legend-words="">{words}</span> : null}
    </button>
  );
}

export function StateBar(): JSX.Element {
  const nodes = useGraphNodesBesidesSelection();
  const { counts, driftReport, checksLinked } = useMemo(() => glanceCounts(nodes as Node[]), [nodes]);
  const compact = useNarrowWindow(GLANCE_TUNING.compactBarPx);
  return (
    <header style={BAR} data-state-bar="" aria-label="Project state">
      <Place compact={compact} />
      <Group label="Spec" title={GROUP_TITLES.spec} name="spec" compact={compact}>
        {shownStates(SPEC_STATES, counts, compact).map((s) => <Count key={s} state={s} n={counts[s]} />)}
      </Group>
      {checksLinked ? (
        <Group label="Checks" title={GROUP_TITLES.checks} name="checks" compact={compact}>
          {shownStates(CHECK_STATES, counts, compact).map((s) => <Count key={s} state={s} n={counts[s]} />)}
        </Group>
      ) : (
        <Group label="Checks" title={GROUP_TITLES.noChecks} name="checks" compact={compact}>
          <span data-bar-no-checks="" style={{ color: MUTED, padding: compact ? '0 3px' : '0 6px' }}>{compact ? NO_CHECKS_SHORT : NO_CHECKS_WORDS}</span>
        </Group>
      )}
      {driftReport ? (
        <Group label="Drift" title={GROUP_TITLES.drift} name="drift" compact={compact}>
          {shownStates(DRIFT_STATES, counts, compact).map((s) => <Count key={s} state={s} n={counts[s]} />)}
        </Group>
      ) : (
        <Group label="Drift" title={GROUP_TITLES.noDrift} name="drift" compact={compact}>
          <span data-bar-no-drift="" style={{ color: MUTED, padding: compact ? '0 3px' : '0 6px' }}>{compact ? 'no drift' : 'no drift report'}</span>
        </Group>
      )}
      <AgentsGroup compact={compact} />
      <InferredCount />
      <ProblemsCount compact={compact} />
      <ReadOnly compact={compact} />
      <LegendButton />
    </header>
  );
}
