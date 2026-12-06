// rules for who is working on what (lane 14): the lanes from /graph.json, the bar's words, the list's
// rows, the "at work" mark's words, and which nodes a picked lane lights up. pure, so every case can be
// tested. the glue is agents-actions.ts, the views AgentsGroup, AgentsPanel and AtWorkMark.
// the page keeps nothing about a lane but which one is picked: everything here comes from the server.

import type { Node } from '@xyflow/react';

export type LaneState = 'active' | 'idle';
export type TouchKind = 'changed' | 'code_changed';

/** one row of `agents` in /graph.json, LiveActivitySchema in the shared package */
export interface AgentLane {
  readonly lane: string;
  readonly worktree: string | null;
  readonly state: LaneState;
  readonly changedAt: string | null;
  readonly files: number;
  readonly uncommitted: number;
  readonly cut: boolean;
  readonly role: string | null;
  readonly model: string | null;
  readonly effort: string | null;
  readonly task: string | null;
}

/** one lane on a node, NodeActivitySchema in the shared package */
export interface NodeTouch {
  readonly lane: string;
  readonly state: LaneState;
  readonly touch: TouchKind;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const stateOf = (v: unknown): LaneState => (v === 'active' ? 'active' : 'idle');

/** the `agents` list of the envelope. a static graph.json has none, then the list is empty. */
export function readAgents(envelope: unknown): AgentLane[] {
  const raw = (envelope as { agents?: unknown } | null)?.agents;
  if (!Array.isArray(raw)) return [];
  const out: AgentLane[] = [];
  const seen = new Set<string>();
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue;
    const r = a as Record<string, unknown>;
    const lane = str(r['lane']);
    // a lane is its branch, so it is the key. a second row with the same name would be ambiguous on a mark.
    if (lane === null || seen.has(lane)) continue;
    seen.add(lane);
    out.push({
      lane,
      worktree: str(r['worktree']),
      state: stateOf(r['state']),
      changedAt: str(r['changed_at']),
      files: count(r['files']),
      uncommitted: count(r['uncommitted']),
      cut: r['cut'] === true,
      role: str(r['role']),
      model: str(r['model']),
      effort: str(r['effort']),
      task: str(r['task']),
    });
  }
  return out;
}

/** a node's `activity` from the envelope, null when it has none */
export function readActivity(raw: unknown): NodeTouch[] | null {
  if (!Array.isArray(raw)) return null;
  const out: NodeTouch[] = [];
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue;
    const r = a as Record<string, unknown>;
    const lane = str(r['lane']);
    if (lane === null || out.some((t) => t.lane === lane)) continue;
    out.push({ lane, state: stateOf(r['state']), touch: r['touch'] === 'code_changed' ? 'code_changed' : 'changed' });
  }
  return out.length > 0 ? out : null;
}

/** the lanes on a node, as the loader put them in its data */
export function activityOf(node: Pick<Node, 'data'> | undefined): ReadonlyArray<NodeTouch> {
  const a = (node?.data as { activity?: unknown } | undefined)?.activity;
  return Array.isArray(a) ? (a as NodeTouch[]) : [];
}

/** a lane is listed when it is active or holds changed files. one with neither counts for nothing. */
export const holdsWork = (a: AgentLane): boolean => a.state === 'active' || a.files > 0;

export interface AgentsSummary {
  readonly atWork: number;
  readonly idle: number;
  /** worktrees with no changed file and no recent change */
  readonly empty: number;
  readonly tone: 'work' | 'idle' | 'none';
  readonly label: string;
  /** the words in a narrow bar: the number alone, the title says the rest */
  readonly short: string;
  /** what the label adds to short. a bar under 1360 px drops it, as it drops the group names (index.css) */
  readonly tail: string;
  /** a compact bar (under 600 px): the number only, nothing when nobody is. the pen's fill says at work or idle. */
  readonly tiny: string;
  readonly title: string;
}

export const NOBODY = 'nobody at work';

export function agentsSummary(agents: ReadonlyArray<AgentLane>, open: boolean): AgentsSummary {
  const atWork = agents.filter((a) => a.state === 'active').length;
  const idle = agents.filter((a) => a.state === 'idle' && a.files > 0).length;
  const empty = agents.length - atWork - idle;
  const tone = atWork > 0 ? 'work' : idle > 0 ? 'idle' : 'none';
  const label = tone === 'work' ? `${atWork} at work` : tone === 'idle' ? `${idle} idle` : NOBODY;
  const short = tone === 'work' ? String(atWork) : tone === 'idle' ? `${idle} idle` : 'nobody';
  const tail = label.slice(short.length);
  const tiny = tone === 'work' ? String(atWork) : tone === 'idle' ? String(idle) : '';
  const parts = [`${atWork} at work (changed something in the last 10 minutes)`, `${idle} idle with changes`];
  if (empty > 0) parts.push(`${empty} ${empty === 1 ? 'worktree' : 'worktrees'} with no changes`);
  const action = agents.length === 0 ? 'No worktree holds work.' : `Click to ${open ? 'close' : 'open'} the list.`;
  return { atWork, idle, empty, tone, label, short, tail, tiny, title: `Agents: ${parts.join(', ')}. ${action}` };
}

const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'always', style: 'long' });
const UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: 'day', ms: 86_400_000 },
  { unit: 'hour', ms: 3_600_000 },
  { unit: 'minute', ms: 60_000 },
];

/** how long since the newest change, in words: "just now", "3 minutes ago", "2 hours ago" */
export function agoWords(changedAt: string | null, nowMs: number): string {
  if (changedAt === null) return 'no change yet';
  const at = Date.parse(changedAt);
  if (!Number.isFinite(at)) return 'no change yet';
  const ms = Math.max(0, nowMs - at);
  for (const { unit, ms: size } of UNITS) {
    if (ms >= size) return RELATIVE.format(-Math.floor(ms / size), unit);
  }
  return 'just now';
}

const plural = (n: number, one: string, many: string = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "5 files, 2 not committed", "1 file, all committed", "no files changed" */
export function filesWords(a: Pick<AgentLane, 'files' | 'uncommitted' | 'cut'>): string {
  if (a.files === 0) return 'no files changed';
  const files = `${a.cut ? 'more than ' : ''}${plural(a.files, 'file')}`;
  return a.uncommitted === 0 ? `${files}, all committed` : `${files}, ${a.uncommitted} not committed`;
}

/** the words a node kind counts under in a row: "3 files, 1 intent" */
const TOUCH_WORDS: ReadonlyArray<{ kind: string; one: string }> = [
  { kind: 'code_module', one: 'file' },
  { kind: 'intent', one: 'intent' },
  { kind: 'constraint', one: 'constraint' },
  { kind: 'decision', one: 'decision' },
  { kind: 'concept', one: 'concept' },
];
export const TOUCHES_NOTHING = 'touches nothing on the graph';

/** every node a lane touches, by id, in graph order */
export function touchedBy(nodes: ReadonlyArray<Node>, lane: string): Node[] {
  return nodes.filter((n) => activityOf(n).some((t) => t.lane === lane));
}

/** how much of the graph a lane touches, in words */
export function touchWords(touched: ReadonlyArray<Pick<Node, 'type'>>): string {
  if (touched.length === 0) return TOUCHES_NOTHING;
  const parts: string[] = [];
  let known = 0;
  for (const w of TOUCH_WORDS) {
    const n = touched.filter((t) => t.type === w.kind).length;
    known += n;
    if (n > 0) parts.push(plural(n, w.one));
  }
  if (touched.length > known) parts.push(plural(touched.length - known, 'other node'));
  return parts.join(', ');
}

/** a long task is cut to max characters with an ellipsis. the full text goes in the title. */
export function cutTask(task: string, max: number): string {
  const chars = Array.from(task);
  return chars.length <= max ? task : `${chars.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

export interface AgentRow {
  readonly lane: string;
  readonly state: LaneState;
  /** the task when the run log gives one, else the branch */
  readonly head: string;
  /** the full head, for the title */
  readonly headFull: string;
  /** small beside the head: the branch when the head is a task, the role and the model when known */
  readonly meta: ReadonlyArray<string>;
  readonly ago: string;
  readonly files: string;
  readonly touches: string;
  /** the nodes it touches, 0 means a click does nothing */
  readonly touched: number;
  readonly title: string;
}

/** the time of the newest change, or -1 so a lane with none goes last */
const changedMs = (a: AgentLane): number => {
  const t = a.changedAt === null ? NaN : Date.parse(a.changedAt);
  return Number.isFinite(t) ? t : -1;
};

/** active first, then by newest change, then by name so the order never flickers */
export function sortLanes(agents: ReadonlyArray<AgentLane>): AgentLane[] {
  return [...agents].sort((a, b) => {
    if (a.state !== b.state) return a.state === 'active' ? -1 : 1;
    const d = changedMs(b) - changedMs(a);
    if (d !== 0) return d;
    return a.lane < b.lane ? -1 : a.lane > b.lane ? 1 : 0;
  });
}

const stateWords = (s: LaneState): string => (s === 'active' ? 'at work' : 'idle');

/** the list under the bar: one row per lane that holds work, and the names of the rest folded into one line */
export function agentRows(agents: ReadonlyArray<AgentLane>, nodes: ReadonlyArray<Node>, nowMs: number, taskCut: number): { rows: AgentRow[]; empty: string[] } {
  const rows: AgentRow[] = [];
  for (const a of sortLanes(agents.filter(holdsWork))) {
    const touched = touchedBy(nodes, a.lane);
    const headFull = a.task ?? a.lane;
    const meta = [...(a.task !== null ? [a.lane] : []), ...(a.role !== null ? [a.role] : []), ...(a.model !== null ? [a.model] : [])];
    const ago = agoWords(a.changedAt, nowMs);
    const touches = touchWords(touched);
    rows.push({
      lane: a.lane,
      state: a.state,
      head: cutTask(headFull, taskCut),
      headFull,
      meta,
      ago,
      files: filesWords(a),
      touches,
      touched: touched.length,
      title: `${headFull}\n${[a.lane, a.role, a.model, a.effort].filter((x) => x !== null).join(', ')}. ${stateWords(a.state)}, last change ${ago}.${a.worktree !== null ? ` Worktree ${a.worktree}.` : ' The served checkout.'}\n${touched.length > 0 ? `Click to light up the ${touches} it touches.` : `It ${TOUCHES_NOTHING}.`}`,
    });
  }
  const empty = agents.filter((a) => !holdsWork(a)).map((a) => a.lane).sort();
  return { rows, empty };
}

export const emptyWords = (n: number): string => `${plural(n, 'worktree')} with no changes`;

/** the "at work" mark on a node: its number, words, and whether it is filled */
export function markLabel(acts: ReadonlyArray<NodeTouch>): { n: number; active: boolean; label: string } {
  const n = acts.length;
  const actives = acts.filter((a) => a.state === 'active').length;
  const active = actives > 0;
  if (n <= 1) return { n, active, label: active ? 'at work' : 'idle' };
  if (actives === n) return { n, active, label: `${n} at work` };
  if (actives === 0) return { n, active, label: `${n} idle` };
  return { n, active, label: `${n} lanes` };
}

const KIND_WORDS: Readonly<Record<string, string>> = { intent: 'intent', constraint: 'constraint', decision: 'decision', concept: 'concept' };

/** what a lane does to a node, in words */
export function touchPhrase(touch: TouchKind, kind: string | undefined): string {
  if (kind === 'code_module' || kind === 'code_symbol') return 'is changing this file';
  const k = (kind !== undefined ? KIND_WORDS[kind] : undefined) ?? 'node';
  return touch === 'code_changed' ? `is changing code this ${k} is bound to` : `is changing this ${k}'s file`;
}

/** who: the task or the branch, with the role when known */
export function whoWords(lane: string, a: AgentLane | undefined): string {
  if (!a) return lane;
  const head = a.task !== null ? `"${a.task}" (${[a.lane, a.role].filter((x) => x !== null).join(', ')})` : a.role !== null ? `${a.lane} (${a.role})` : a.lane;
  return head;
}

/** the mark's title: one line per lane, who, what and how long ago */
export function markTitle(acts: ReadonlyArray<NodeTouch>, agents: ReadonlyArray<AgentLane>, kind: string | undefined, nowMs: number): string {
  const byLane = new Map(agents.map((a) => [a.lane, a]));
  return acts
    .map((t) => {
      const a = byLane.get(t.lane);
      const when = a ? `, last change ${agoWords(a.changedAt, nowMs)}` : '';
      return `${t.state === 'active' ? 'At work' : 'Idle'}: ${whoWords(t.lane, a)} ${touchPhrase(t.touch, kind)}${when}.`;
    })
    .join('\n');
}

/** the lanes on the code row of an open intent: the ones on the file node of that row's path */
export function rowActivity(path: string | null, byId: (id: string) => Pick<Node, 'data'> | undefined): ReadonlyArray<NodeTouch> {
  if (path === null) return [];
  return activityOf(byId(`code_module:${path}`));
}

export interface PickView {
  readonly lane: string;
  /** the nodes the lane touches: lit */
  readonly touched: ReadonlySet<string>;
  /** the concepts that hold a touched node: kept, not dimmed */
  readonly holders: ReadonlySet<string>;
  /** what the view fits: the drawn touched nodes, and for a hidden one the concept it is folded in */
  readonly fit: ReadonlyArray<string>;
}

/** what a pick lights up. hidden nodes stay hidden and nothing unfolds: a folded node brings its concept into the fit. null when the lane touches nothing. */
export function pickView(nodes: ReadonlyArray<Node>, lane: string): PickView | null {
  const touched = touchedBy(nodes, lane);
  if (touched.length === 0) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const holders = new Set<string>();
  const fit: string[] = [];
  const add = (id: string): void => {
    if (!fit.includes(id)) fit.push(id);
  };
  for (const n of touched) {
    let up = n.parentId;
    // a parent loop is cut by the loader, the guard is only a fence
    for (let i = 0; up !== undefined && i < 64; i++) {
      holders.add(up);
      up = byId.get(up)?.parentId;
    }
    if (n.hidden !== true) {
      add(n.id);
      continue;
    }
    // the nearest drawn concept stands in for a folded node
    let p = n.parentId !== undefined ? byId.get(n.parentId) : undefined;
    for (let i = 0; p !== undefined && p.hidden === true && i < 64; i++) p = p.parentId !== undefined ? byId.get(p.parentId) : undefined;
    if (p) add(p.id);
  }
  return { lane, touched: new Set(touched.map((n) => n.id)), holders, fit };
}

/** how a node is drawn while a lane is picked */
export type PickLook = 'none' | 'lit' | 'kept' | 'dim';
export function pickLook(view: PickView | null, id: string | null): PickLook {
  if (view === null || id === null) return 'none';
  if (view.touched.has(id)) return 'lit';
  if (view.holders.has(id)) return 'kept';
  return 'dim';
}

/** a live update keeps the pick while the lane exists and still touches a node, else it is cleared */
export function keepPick(picked: string | null, agents: ReadonlyArray<AgentLane>, nodes: ReadonlyArray<Node>): PickView | null {
  if (picked === null || !agents.some((a) => a.lane === picked)) return null;
  return pickView(nodes, picked);
}
