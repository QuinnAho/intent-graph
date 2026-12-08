// Original to IntentGraph (no ClaudeMap analog). Extracts the visual vocabulary
// shared across SystemNode/FileNode/FunctionNode in claudemap into a single
// composable component. The eight IntentGraph node kinds compose <NodeChrome>
// plus their per-kind body. This is the "chrome, health backgrounds, dim/ghost/
// highlight states, hidden handles" surface called out in the lift plan.

import { Handle, Position, useNodeId, useNodesData } from '@xyflow/react';
import { CircleCheck, CircleDashed, CircleHelp, CircleX, Equal, OctagonAlert, ShieldCheck, TriangleAlert, Bot } from 'lucide-react';
import { useContext, useEffect, type CSSProperties, type ReactNode } from 'react';

import { GLANCE_TUNING } from '../../../app/glance-tuning.js';
import { inferredKeyHint, modelDecided, nodeMark, pendingTitle, ROBOT_DRIFT_TITLE, ROBOT_TITLE } from '../../../app/glance-model.js';
import { inferredWords, sameAsLabel, type InferredInfo } from '../../../app/inferred-model.js';
import { useUiStore } from '../../../store/ui-slice.js';
import { SPEC_KINDS } from '../../../transport/live-source.js';
import { getNodeIcon, type NodeKind } from '../nodeIcons.js';
import { RenameField } from './RenameField.js';
import { PinContext } from '../../edges/wire-context.js';
import { pinLabel, type PinSide } from '../../edges/wire-plan.js';
import { wireStyle } from '../../edges/WireEdge.js';
import { HEADER_COLORS, MARK_TUNING, NEXT_TUNING, PROPOSAL_TUNING, WIRE_TUNING } from '../../view-tuning.js';
import { chipHidden } from '../../nest-model.js';
import { activityOf, pickLook } from '../../../app/agents-model.js';
import { useAgentsStore } from '../../../store/agents.js';
import { NodeAtWork } from './AtWorkMark.js';

export type NodeHealth = 'green' | 'yellow' | 'red';
export type NodeHighlight = 'none' | 'subtle' | 'lead';
/** check status from verified_by, per adr 0030 */
export type CheckStatus = 'verified' | 'failed' | 'pending';
export type DriftVerdict = 'aligned' | 'drift' | 'unclear';
/** the drift check's verdict for a spec node, from the newest report (live server only) */
export interface DriftInfo {
  verdict: DriftVerdict;
  evidence: string;
  suggested_action: string;
  commit: string;
  decided_by: string;
  reported_at: string;
  entries: number;
  /** a bound source file changed after the report was written */
  stale: boolean;
}

export interface NodeChromeData {
  /** Node kind drives the icon + default sizing. */
  kind: NodeKind;
  /** Single-line label rendered in the header. */
  label: string;
  /** Body content rendered under the header. */
  body?: ReactNode;
  /** Optional health pip; absence means no pip. */
  health?: NodeHealth;
  /** Whether the surface tints to reflect health. */
  healthOverlay?: boolean;
  /** Selection / highlight state — drives border + shadow. */
  highlight?: NodeHighlight;
  isSelected?: boolean;
  /** Visibility states — drive opacity. */
  isDimmed?: boolean;
  isGhosted?: boolean;
  /** Check status of a spec node. Absence means no mark (code nodes). */
  checkStatus?: CheckStatus;
  /** Drift verdict of a spec node. Absence means the report has no entry for it. */
  drift?: DriftInfo;
  /** Anchor warnings for this node, shown as a count with the text on hover. */
  warnings?: ReadonlyArray<string>;
  /** A proposal a model inferred from the code, not yet accepted. Drawn dashed, with its words. */
  inferred?: InferredInfo;
  /** An intent with code: its own count says how much code, so the pin chip leaves the code out (lane 13). */
  ownsCodeCount?: boolean;
  /** Render the in and out pins. Default true. */
  handlesHidden?: boolean;
}

const HEALTH_BACKGROUND: Record<NodeHealth, string> = {
  green: 'rgba(63, 185, 80, 0.05)',
  yellow: 'rgba(210, 153, 34, 0.08)',
  red: 'rgba(248, 81, 73, 0.10)',
};

const HEALTH_PIP: Record<NodeHealth, string> = {
  green: 'transparent',
  yellow: '#d29922',
  red: '#f85149',
};

// icon, word and colour together, so the mark reads without colour
export const CHECK_MARK: Record<CheckStatus, { Icon: typeof CircleCheck; color: string; border: string }> = {
  verified: { Icon: CircleCheck, color: '#3fb950', border: 'rgba(63, 185, 80, 0.55)' },
  failed: { Icon: CircleX, color: '#f85149', border: 'rgba(248, 81, 73, 0.65)' },
  pending: { Icon: CircleDashed, color: 'var(--ig-text-muted, #8b949e)', border: 'var(--ig-edge)' },
};

// the one icon for what a model said and no person confirmed, with its words as the title
export function RobotIcon(props: { size?: number; title?: string }): JSX.Element {
  const title = props.title ?? ROBOT_TITLE;
  return (
    <span data-robot="" role="img" aria-label={title} title={title} style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
      <Bot size={props.size ?? GLANCE_TUNING.robotSize} aria-hidden />
    </span>
  );
}

const CHECK_MEANING: Record<CheckStatus, string> = {
  verified: 'the tests in verified_by pass',
  failed: 'a test in verified_by fails',
  pending: 'no test result yet',
};

export function StatusMark(props: { status: CheckStatus; reasons?: ReadonlyArray<string> }): JSX.Element {
  const { Icon, color, border } = CHECK_MARK[props.status];
  return (
    <span
      data-check-status={props.status}
      aria-label={`checks ${props.status}`}
      title={props.status === 'pending' ? pendingTitle(props.reasons) : `checks ${props.status}: ${CHECK_MEANING[props.status]}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 7px 2px 5px',
        borderRadius: '999px',
        border: `1px solid ${border}`,
        color,
        fontSize: '11px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      <Icon size={13} strokeWidth={props.status === 'failed' ? 2.6 : 2.2} />
      {props.status}
    </span>
  );
}

// aligned is quiet, unclear is a caution, drift is loud. icon and word on every one.
export const DRIFT_MARK: Record<DriftVerdict, { Icon: typeof CircleCheck; color: string; border: string; background: string }> = {
  aligned: { Icon: ShieldCheck, color: 'var(--ig-text-muted, #8b949e)', border: 'var(--ig-edge)', background: 'transparent' },
  unclear: { Icon: CircleHelp, color: '#d29922', border: 'rgba(210, 153, 34, 0.7)', background: 'rgba(210, 153, 34, 0.12)' },
  drift: { Icon: OctagonAlert, color: '#fff', border: '#f85149', background: '#da3633' },
};

export function driftTitle(d: DriftInfo): string {
  return `drift ${d.verdict}${d.stale ? ', stale: a bound file changed after the report' : ''}`;
}

const DRIFT_MEANING: Record<DriftVerdict, string> = {
  aligned: 'the code still does what the spec says',
  unclear: 'the drift check could not decide',
  drift: 'the code no longer does what the spec says',
};

export function DriftMark(props: { drift: DriftInfo }): JSX.Element {
  const { drift } = props;
  const { Icon, color, border, background } = DRIFT_MARK[drift.verdict];
  const byModel = modelDecided(drift);
  return (
    <span
      data-drift={drift.verdict}
      data-drift-stale={drift.stale ? 'true' : 'false'}
      aria-label={driftTitle(drift)}
      title={`${driftTitle(drift)}: ${DRIFT_MEANING[drift.verdict]}${byModel ? `. ${ROBOT_DRIFT_TITLE}` : ''}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 7px 2px 5px',
        borderRadius: '999px',
        border: `1px ${drift.stale ? 'dashed' : 'solid'} ${border}`,
        background,
        color,
        fontSize: '11px',
        fontWeight: drift.verdict === 'drift' ? 700 : 600,
        whiteSpace: 'nowrap',
        flexShrink: 0,
        // a stale mark must not look current
        opacity: drift.stale ? 0.5 : 1,
      }}
    >
      <Icon size={13} strokeWidth={drift.verdict === 'drift' ? 2.6 : 2.2} />
      {drift.verdict}
      {drift.stale ? ' (stale)' : ''}
      {byModel ? <RobotIcon title={ROBOT_DRIFT_TITLE} /> : null}
    </span>
  );
}

export function WarningMark(props: { warnings: ReadonlyArray<string> }): JSX.Element {
  return (
    <span
      data-warnings={props.warnings.length}
      title={`${props.warnings.length} anchor ${props.warnings.length === 1 ? 'warning' : 'warnings'}:\n${props.warnings.join('\n')}`}
      aria-label={`${props.warnings.length} anchor warnings`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: '#d29922', fontSize: '11px', fontWeight: 600, flexShrink: 0 }}
    >
      <TriangleAlert size={13} />
      {props.warnings.length}
    </span>
  );
}

// an inferred node: dashed, with the word and its confidence, so it never reads by colour alone
const INFERRED_BORDER = 'rgba(167, 139, 250, 0.8)';
const INFERRED_HEADER = 'rgba(167, 139, 250, 0.08)';
// a planned proposal cites only placeholder code, so it is drawn fainter than one whose code works.
// lane 17: faint enough to tell apart, its text keeps 4.5 to 1 or better (view-tuning, tested)
const PLANNED_OPACITY = PROPOSAL_TUNING.plannedOpacity;

const PILL: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '1px 7px 1px 5px',
  borderRadius: '999px',
  border: '1px dashed var(--ig-edge)',
  fontSize: '11px',
  fontWeight: 600,
  whiteSpace: 'nowrap',
  color: 'var(--ig-text)',
};

const WORD_TITLES: Record<string, string> = {
  'confidence inferred': 'Confidence inferred: the model read it from the code it cites',
  'confidence semantic': 'Confidence semantic: the model read it from what the code seems to mean',
  planned: 'Planned: the code it cites is only a placeholder, the real code is not written yet',
};

/** the dashed pill with the robot that every proposal carries */
export function InferredPill(props: { word?: string }): JSX.Element {
  return (
    <span data-inferred-word="" title={ROBOT_TITLE} style={{ ...PILL, borderColor: INFERRED_BORDER }}>
      <RobotIcon />
      {props.word ?? 'inferred'}
    </span>
  );
}

function InferredRow(props: { info: InferredInfo }): JSX.Element {
  const words = inferredWords(props.info);
  const same = sameAsLabel(props.info);
  const write = useUiStore((s) => s.editConfig.write);
  return (
    <div data-inferred-row="" style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '2px', padding: '5px 14px 6px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'nowrap', overflow: 'hidden' }}>
        <InferredPill word={words[0] ?? 'inferred'} />
        {words.slice(1).map((w) => (
          <span key={w} data-inferred-word={w} title={WORD_TITLES[w] ?? w} style={{ ...PILL, fontWeight: 500, opacity: PROPOSAL_TUNING.wordOpacity }}>
            {w}
          </span>
        ))}
      </div>
      {/* the keys, over the words on hover and on keyboard focus, so the box never changes size (see index.css) */}
      <div className="ig-key-hint" data-key-hint="">
        {inferredKeyHint(write)}
      </div>
      {same ? (
        <div data-inferred-same="" title={same} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', lineHeight: '16px', opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <Equal size={12} aria-hidden style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{same}</span>
        </div>
      ) : null}
    </div>
  );
}

function pickSurface(data: NodeChromeData): string {
  if (data.healthOverlay && data.health) {
    return HEALTH_BACKGROUND[data.health];
  }
  if (data.highlight === 'lead') return 'rgba(120, 169, 255, 0.08)';
  if (data.highlight === 'subtle') return 'rgba(255, 255, 255, 0.012)';
  return 'var(--ig-node)';
}

function pickBorder(data: NodeChromeData): string {
  if (data.isSelected) return 'rgba(120, 169, 255, 0.7)';
  if (data.highlight === 'lead') return 'rgba(120, 169, 255, 0.42)';
  if (data.highlight === 'subtle') return 'rgba(255, 255, 255, 0.07)';
  return 'var(--ig-edge)';
}

function pickOpacity(data: NodeChromeData): number {
  if (data.isGhosted) return 0.1;
  if (data.isDimmed) return 0.42;
  return 1;
}

export const EMPTY_SIDE: PinSide = { drawn: 0, hidden: {}, kinds: [] };

export function pinStyle(s: PinSide): CSSProperties {
  const color = s.kinds.length > 0 ? wireStyle(s.kinds[0]!).color : 'var(--ig-edge)';
  const connected = s.drawn > 0 || Object.keys(s.hidden).length > 0;
  return {
    width: `${WIRE_TUNING.pinSize}px`,
    height: `${WIRE_TUNING.pinSize}px`,
    minWidth: 0,
    minHeight: 0,
    top: `${WIRE_TUNING.pinTop}px`,
    boxSizing: 'border-box',
    borderRadius: '50%',
    border: `2px solid ${color}`,
    // a ring only when nothing is connected
    background: connected ? color : 'var(--ig-canvas)',
    pointerEvents: 'none',
  };
}

// "3 code": wires to the other block are not drawn, the pin says how many there are
export function PinCount(props: { side: 'in' | 'out'; label: string }): JSX.Element {
  // above the node corner on the pin's side, so it never sits on a box border
  return (
    <span
      data-pin-count={props.side}
      title={`${props.label} not drawn, in the other block`}
      style={{
        position: 'absolute',
        bottom: `calc(100% + ${WIRE_TUNING.countGap}px)`,
        ...(props.side === 'out' ? { right: 0 } : { left: 0 }),
        padding: '1px 6px',
        borderRadius: '999px',
        border: '1px solid var(--ig-edge)',
        background: 'var(--ig-canvas)',
        color: 'var(--ig-text)',
        opacity: 0.8,
        fontSize: '10px',
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
      }}
    >
      {props.label}
    </span>
  );
}

// one input pin west, one output pin east. on a spec node a wire starts at the output pin and ends
// at an input pin, and only when the canvas takes connections (writes on). code pins never connect.
// lane 17: every pin says what dragging it does, the ones that take no wire say why
const CODE_PIN_TITLE = 'Wires to and from code are drawn from the spec, a code pin takes no drag';
const PROPOSAL_PIN_TITLE = 'A proposal is not a file yet, so its pins take no wire. Accept it first';

function Pins(props: { spec: boolean; ownsCode: boolean; proposal: boolean }): JSX.Element {
  const id = useNodeId();
  const info = useContext(PinContext).get(id ?? '');
  const inSide = info?.in ?? EMPTY_SIDE;
  const outSide = info?.out ?? EMPTY_SIDE;
  const inLabel = pinLabel(chipHidden(inSide.hidden, props.ownsCode));
  const outLabel = pinLabel(outSide.hidden);
  return (
    <>
      {props.spec ? (
        <>
          <Handle id="in" type="target" position={Position.Left} isConnectableStart={false} style={{ ...pinStyle(inSide), pointerEvents: 'auto' }} title="In pin: drop a wire from another node here to hang that node under this one" />
          <Handle id="out" type="source" position={Position.Right} isConnectableEnd={false} style={{ ...pinStyle(outSide), pointerEvents: 'auto' }} title="Out pin: drag from here onto a concept to hang this node under it" />
        </>
      ) : (
        <>
          <Handle id="in" type="target" position={Position.Left} isConnectable={false} style={{ ...pinStyle(inSide), pointerEvents: 'auto' }} title={props.proposal ? PROPOSAL_PIN_TITLE : CODE_PIN_TITLE} />
          <Handle id="out" type="source" position={Position.Right} isConnectable={false} style={{ ...pinStyle(outSide), pointerEvents: 'auto' }} title={props.proposal ? PROPOSAL_PIN_TITLE : CODE_PIN_TITLE} />
        </>
      )}
      {inLabel ? <PinCount side="in" label={inLabel} /> : null}
      {outLabel ? <PinCount side="out" label={outLabel} /> : null}
    </>
  );
}

// a title just saved from the canvas stays on screen until the live update brings it
const PENDING_TITLE_MS = 5000;

export function NodeChrome(props: { data: NodeChromeData; headerAction?: ReactNode; under?: ReactNode }): JSX.Element {
  const { data: given } = props;
  const nodeId = useNodeId();
  // lane 17: the pending mark says why, from the server's reasons on the node
  const rawData = useNodesData(nodeId ?? '')?.data;
  const ownData = rawData as { statusReasons?: ReadonlyArray<string> } | undefined;
  // lane 14: the lanes at work on this node, and how a picked lane draws it
  const acts = activityOf(rawData ? { data: rawData } : undefined);
  const look = useAgentsStore((s) => pickLook(s.pick, nodeId));
  // a picked lane lights what it touches and dims the rest, its concepts stay as they are
  const data: NodeChromeData = look === 'none' || look === 'kept' ? given : { ...given, isDimmed: given.isDimmed === true || look === 'dim', ...(look === 'lit' ? { highlight: 'lead' as const } : {}) };
  const reasons = ownData?.statusReasons;
  // lane 21: a pending node with no check linked draws no mark, its status stays on the body for scripts
  const mark = nodeMark(data.checkStatus, reasons, MARK_TUNING.quietPending);
  const renaming = useUiStore((s) => nodeId !== null && s.renameId === nodeId);
  // a title can be renamed in place only on a spec node and only when the server takes writes
  const renamable = useUiStore((s) => s.editConfig.write) && SPEC_KINDS.has(data.kind);
  const pending = useUiStore((s) => (nodeId !== null ? s.pendingTitles[nodeId] : undefined));
  const setPendingTitle = useUiStore((s) => s.setPendingTitle);
  const shown = pending ?? data.label;
  useEffect(() => {
    if (nodeId === null || pending === undefined) return undefined;
    if (data.label === pending) {
      setPendingTitle(nodeId, null);
      return undefined;
    }
    const t = window.setTimeout(() => setPendingTitle(nodeId, null), PENDING_TITLE_MS);
    return () => window.clearTimeout(t);
  }, [nodeId, pending, data.label, setPendingTitle]);
  const Icon = getNodeIcon(data.kind);
  const surface = pickSurface(data);
  const border = pickBorder(data);
  // lane 19: an accepted or dismissed proposal dims at the press, until the live update takes it away
  const settling = useUiStore((s) => nodeId !== null && s.settling.has(nodeId));
  const opacity = pickOpacity(data) * (data.inferred?.planned ? PLANNED_OPACITY : 1) * (settling ? NEXT_TUNING.settlingOpacity : 1);
  const inferred = data.inferred;
  const showPip = data.health !== undefined && data.health !== 'green';
  const showHandles = data.handlesHidden !== false;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'visible',
      }}
    >
      {/* a proposal is not a file yet, so its pins take no wire */}
      {showHandles ? <Pins spec={SPEC_KINDS.has(data.kind) && !inferred} ownsCode={data.ownsCodeCount === true} proposal={inferred !== undefined} /> : null}
      {/* lane 14: on the top border, outside the box, so the node keeps its size */}
      {acts.length > 0 ? (
        <span style={{ opacity: look === 'dim' ? pickOpacity(data) : 1 }}>
          <NodeAtWork acts={acts} kind={data.kind} place="node" />
        </span>
      ) : null}
      <div
        className="ig-node-body"
        data-pick-look={look}
        {...(data.checkStatus ? { 'data-node-check-status': data.checkStatus } : {})}
        {...(settling ? { 'data-settling': '' } : {})}
        {...(inferred ?{ 'data-inferred': inferred.proposal_id, 'data-inferred-planned': inferred.planned ? 'true' : 'false' } : {})}
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: surface,
          border: inferred ? `1.5px dashed ${data.isSelected ? border : INFERRED_BORDER}` : `1px solid ${border}`,
          borderRadius: '12px',
          boxShadow: data.isSelected
            ? '0 10px 24px rgba(120, 169, 255, 0.14)'
            : '0 2px 8px rgba(0, 0, 0, 0.30)',
          opacity,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'opacity 180ms ease, box-shadow 180ms ease',
          color: 'var(--ig-text)',
        }}
      >
        <div
          data-node-header={data.kind}
          style={{
            backgroundColor: inferred ? INFERRED_HEADER : HEADER_COLORS[data.kind] ?? 'transparent',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            minHeight: '44px',
            borderBottom: data.body !== undefined && !inferred ? '1px solid var(--ig-edge)' : 'none',
          }}
        >
          <Icon size={18} />
          <span
            style={{
              fontSize: '13px',
              fontWeight: 600,
              minWidth: 0,
              // the whole title shows, on as many lines as it needs (see layout/title-room.ts)
              overflowWrap: 'anywhere',
              lineHeight: '18px',
              flex: 1,
              position: 'relative',
            }}
            data-node-title=""
            {...(renamable && !renaming ? { 'data-renamable': '', title: 'Double-click or F2 to rename' } : {})}
          >
            {/* while the rename field is open the text stays, hidden, so the box does not change */}
            <span style={renaming ? { visibility: 'hidden' } : undefined}>{shown}</span>
            {renaming && nodeId ? <RenameField id={nodeId} label={data.label} /> : null}
          </span>
          {data.warnings && data.warnings.length > 0 ? <WarningMark warnings={data.warnings} /> : null}
          {mark ? <StatusMark status={mark} {...(reasons ? { reasons } : {})} /> : null}
          {data.drift ? <DriftMark drift={data.drift} /> : null}
          {props.headerAction}
          {showPip && data.health ? (
            <div
              title={`health ${data.health}`}
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: HEALTH_PIP[data.health],
              }}
            />
          ) : null}
        </div>
        {inferred ? <InferredRow info={inferred} /> : null}
        {/* lane 13: the code count and rows of an intent, part of this node */}
        {props.under}
        {data.body !== undefined ? (
          <div style={{ padding: '10px 14px', fontSize: '12px', lineHeight: 1.4, flex: 1 }}>
            {data.body}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function getDefaultChromeSize(kind: NodeKind, expanded: boolean): { width: number; height: number } {
  // Conservative defaults — per-kind components override via getLayoutSize.
  if (kind === 'code_symbol') return { width: 200, height: 56 };
  if (kind === 'task') return { width: 220, height: expanded ? 110 : 72 };
  return { width: 220, height: expanded ? 110 : 72 };
}
