// the "at work" mark (lane 14): a lane is changing this node, its file, or code it is bound to.
// a square-cornered tag with a pen, so it reads apart from the round status marks and the robot.
// active is filled, idle is hollow and dashed: the fill and the line tell them apart, not the colour.
// on a node it straddles the top border, outside the box, so it never changes a node's size.

import { PenLine } from 'lucide-react';
import type { CSSProperties } from 'react';

import { markLabel, markTitle, type NodeTouch } from '../../../app/agents-model.js';
import { AGENTS_TUNING } from '../../../app/agents-tuning.js';
import { useAgentsStore } from '../../../store/agents.js';

const T = AGENTS_TUNING;

/** the pen in its square, alone: the bar's group, the list's rows, the legend */
export function AtWorkGlyph(props: { active: boolean; hollow?: boolean; size?: number }): JSX.Element {
  const size = props.size ?? T.markIconPx;
  const filled = props.active && props.hollow !== true;
  return (
    <span
      aria-hidden
      data-at-work-glyph={filled ? 'active' : 'idle'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: `${size + 4}px`,
        height: `${size + 4}px`,
        boxSizing: 'border-box',
        borderRadius: '3px',
        border: `1px ${filled ? 'solid' : 'dashed'} ${filled ? T.activeFill : T.idleLine}`,
        background: filled ? T.activeFill : 'transparent',
        color: filled ? T.activeText : T.idleText,
        flexShrink: 0,
      }}
    >
      <PenLine size={size - 2} strokeWidth={2.4} />
    </span>
  );
}

const TAG: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  boxSizing: 'border-box',
  height: `${T.markHeightPx}px`,
  padding: '0 6px 0 3px',
  borderRadius: '4px',
  fontSize: '11px',
  fontWeight: 700,
  lineHeight: 1,
  whiteSpace: 'nowrap',
  flexShrink: 0,
};

export type MarkPlace = 'node' | 'row' | 'inline';

/** the tag: glyph and words. on a node it sits on the top border, on a code row at the row's end. */
export function AtWorkMark(props: { active: boolean; label: string; title: string; n: number; place: MarkPlace }): JSX.Element {
  const { active, place } = props;
  const look: CSSProperties = {
    ...TAG,
    border: `1px ${active ? 'solid' : 'dashed'} ${active ? T.activeFill : T.idleLine}`,
    // the hollow one is drawn on the canvas colour, so a border under it does not show through
    background: active ? T.activeFill : 'var(--ig-canvas)',
    color: active ? T.activeText : T.idleText,
  };
  const at: CSSProperties =
    place === 'node'
      ? { position: 'absolute', top: `${-T.markHeightPx / 2}px`, left: '50%', transform: 'translateX(-50%)', zIndex: 2 }
      : place === 'row'
        ? { marginLeft: 'auto', height: `${T.markHeightPx - 2}px`, fontSize: '10px' }
        : {};
  return (
    <span data-at-work={active ? 'active' : 'idle'} data-at-work-count={props.n} data-at-work-place={place} role="img" aria-label={props.title} title={props.title} style={{ ...look, ...at }}>
      <PenLine size={place === 'row' ? T.rowMarkIconPx : T.markIconPx} strokeWidth={2.4} aria-hidden />
      {props.label}
    </span>
  );
}

/** the mark for a node or a code row, from the lanes on it. nothing when no lane is. */
export function NodeAtWork(props: { acts: ReadonlyArray<NodeTouch>; kind: string | undefined; place: MarkPlace }): JSX.Element | null {
  const agents = useAgentsStore((s) => s.agents);
  const now = useAgentsStore((s) => s.now);
  if (props.acts.length === 0) return null;
  const m = markLabel(props.acts);
  return <AtWorkMark active={m.active} label={m.label} n={m.n} title={markTitle(props.acts, agents, props.kind, now)} place={props.place} />;
}
