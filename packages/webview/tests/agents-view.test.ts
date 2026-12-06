// who is working on what (lane 14): the lanes reach the page, the bar's words, the list's rows, the
// mark's words and what a pick lights up. every expected value is worked out by hand in the comment
// above it, and each case prints what it checks.
import type { Node } from '@xyflow/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  NOBODY,
  TOUCHES_NOTHING,
  activityOf,
  agentRows,
  agentsSummary,
  agoWords,
  cutTask,
  emptyWords,
  filesWords,
  holdsWork,
  keepPick,
  markLabel,
  markTitle,
  pickLook,
  pickView,
  readActivity,
  readAgents,
  rowActivity,
  sortLanes,
  touchPhrase,
  touchWords,
  type AgentLane,
} from '../src/app/agents-model.js';
import { AGENTS_TUNING } from '../src/app/agents-tuning.js';
import { useAgentsStore } from '../src/store/agents.js';
import { useGraphStore } from '../src/store/graph-slice.js';
import { applyGraphUpdate, loadGraphFromJson, type GraphJsonEnvelope } from '../src/transport/graph-json-loader.js';
import { runLayout } from '../src/graph/layout/index.js';

vi.mock('../src/graph/layout/index.js', () => ({
  runLayout: vi.fn(async (nodes: Array<{ id: string }>) => nodes.map((n, i) => ({ id: n.id, x: i * 100, y: 0 }))),
}));
vi.mock('../src/graph/layout/sizing.js', () => ({ getLayoutSize: () => ({ width: 200, height: 60 }) }));

// warn is the console method the lint allows, the other test files print the same way
const show = (what: string, v: unknown): void => console.warn(`${what}: ${JSON.stringify(v)}`);

// the clock every case reads: noon on the lane's day
const NOW = Date.parse('2026-12-06T12:00:00Z');
const at = (iso: string): string => new Date(Date.parse(iso)).toISOString();

const lane = (name: string, over: Partial<AgentLane> = {}): AgentLane => ({
  lane: name, worktree: `.wt/${name}`, state: 'idle', changedAt: null, files: 0, uncommitted: 0, cut: false, role: null, model: null, effort: null, task: null, ...over,
});
const node = (id: string, type: string, activity?: unknown, over: Partial<Node> = {}): Node => ({
  id, type, position: { x: 0, y: 0 }, data: { label: id, kind: type, ...(activity !== undefined ? { activity } : {}) }, ...over,
});

describe('reading the lanes from /graph.json', () => {
  it('keeps well formed rows, drops the rest and a second row of the same lane', () => {
    const got = readAgents({
      agents: [
        { lane: 'a', worktree: '.wt/a', state: 'active', changed_at: '2026-12-06T11:57:00.000Z', files: 2, uncommitted: 1, cut: false, role: 'engineer', model: 'opus', effort: 'high', task: 'make add faster' },
        { lane: '', state: 'active' },
        'not a row',
        { lane: 'a', state: 'idle' },
        { lane: 'b', worktree: null, state: 'weird', changed_at: null, files: -3, uncommitted: 1.7 },
      ],
    });
    show('lanes', got);
    // two rows: a as sent, b with a bad state read as idle, a negative count as 0 and 1.7 as 1
    expect(got.map((a) => a.lane)).toEqual(['a', 'b']);
    expect(got[0]).toEqual(lane('a', { state: 'active', changedAt: '2026-12-06T11:57:00.000Z', files: 2, uncommitted: 1, role: 'engineer', model: 'opus', effort: 'high', task: 'make add faster' }));
    expect(got[1]).toEqual(lane('b', { worktree: null, files: 0, uncommitted: 1 }));
    expect(readAgents({ nodes: [] })).toEqual([]);
    expect(readAgents(null)).toEqual([]);
  });

  it('reads a node activity list, one entry per lane', () => {
    const got = readActivity([{ lane: 'a', state: 'active', touch: 'changed' }, { lane: 'a', state: 'idle', touch: 'changed' }, { lane: 'b', state: 'idle', touch: 'code_changed' }, { state: 'active' }]);
    show('activity', got);
    expect(got).toEqual([{ lane: 'a', state: 'active', touch: 'changed' }, { lane: 'b', state: 'idle', touch: 'code_changed' }]);
    expect(readActivity(undefined)).toBeNull();
    expect(readActivity([])).toBeNull();
  });
});

describe('the bar group', () => {
  it('counts active lanes as at work, idle lanes with files as idle, and the rest for nothing', () => {
    const agents = [lane('w', { state: 'active', files: 2 }), lane('i', { files: 3 }), lane('e1'), lane('e2')];
    const s = agentsSummary(agents, false);
    show('summary', s);
    // 1 active, 1 idle with files, 2 with neither
    expect([s.atWork, s.idle, s.empty, s.tone, s.label, s.short]).toEqual([1, 1, 2, 'work', '1 at work', '1']);
    expect(s.title).toBe('Agents: 1 at work (changed something in the last 10 minutes), 1 idle with changes, 2 worktrees with no changes. Click to open the list.');
    expect(holdsWork(agents[2]!)).toBe(false);
    // under 1360 px the bar drops the tail: "1" stays, " at work" goes. idle has no tail, nobody keeps "nobody".
    expect(s.tail).toBe(' at work');
    expect([agentsSummary([lane('i', { files: 1 })], false).tail, agentsSummary([], false).short, agentsSummary([], false).tail]).toEqual(['', 'nobody', ' at work']);
    // under 600 px: the number of lanes alone, nothing for nobody. two idle lanes with files read 2.
    expect([s.tiny, agentsSummary([lane('i', { files: 2 }), lane('j', { files: 1 })], false).tiny, agentsSummary([], false).tiny]).toEqual(['1', '2', '']);
  });

  it('reads "1 idle" with only idle lanes that hold changes, and "nobody at work" with neither', () => {
    const idle = agentsSummary([lane('i', { files: 1 }), lane('e')], true);
    const none = agentsSummary([lane('e')], false);
    const empty = agentsSummary([], false);
    show('idle', idle.label);
    show('none', [none.label, empty.label, empty.title]);
    expect([idle.tone, idle.label]).toEqual(['idle', '1 idle']);
    expect(idle.title.endsWith('Click to close the list.')).toBe(true);
    expect([none.tone, none.label, empty.label]).toEqual(['none', NOBODY, 'nobody at work']);
    expect(empty.title).toBe('Agents: 0 at work (changed something in the last 10 minutes), 0 idle with changes. No worktree holds work.');
  });
});

describe('the rows of the list', () => {
  it('says how long ago in words', () => {
    const cases: Array<[string | null, string]> = [
      // 3 minutes before noon
      [at('2026-12-06T11:57:00Z'), '3 minutes ago'],
      // 30 seconds: under a minute
      [at('2026-12-06T11:59:30Z'), 'just now'],
      [at('2026-12-06T11:59:00Z'), '1 minute ago'],
      // 2 hours 5 minutes: the biggest whole unit
      [at('2026-12-06T09:55:00Z'), '2 hours ago'],
      // 2 days and 1 hour
      [at('2026-12-04T11:00:00Z'), '2 days ago'],
      // a clock a little ahead of the page is "just now", never "in 1 minute"
      [at('2026-12-06T12:00:20Z'), 'just now'],
      [null, 'no change yet'],
      ['not a time', 'no change yet'],
    ];
    for (const [when, want] of cases) {
      show(String(when), agoWords(when, NOW));
      expect(agoWords(when, NOW)).toBe(want);
    }
  });

  it('says the files in words', () => {
    expect(filesWords({ files: 5, uncommitted: 2, cut: false })).toBe('5 files, 2 not committed');
    expect(filesWords({ files: 1, uncommitted: 0, cut: false })).toBe('1 file, all committed');
    expect(filesWords({ files: 0, uncommitted: 0, cut: false })).toBe('no files changed');
    expect(filesWords({ files: 2000, uncommitted: 3, cut: true })).toBe('more than 2000 files, 3 not committed');
  });

  it('says how much of the graph a lane touches', () => {
    const t = [node('code_module:a.ts', 'code_module'), node('code_module:b.ts', 'code_module'), node('code_module:c.ts', 'code_module'), node('intent-x', 'intent')];
    show('touches', touchWords(t));
    expect(touchWords(t)).toBe('3 files, 1 intent');
    expect(touchWords([node('k', 'constraint'), node('t', 'task')])).toBe('1 constraint, 1 other node');
    expect(touchWords([])).toBe(TOUCHES_NOTHING);
  });

  it('cuts a long task to the tuned length with an ellipsis', () => {
    const long = 'x'.repeat(AGENTS_TUNING.taskCutChars + 30);
    const cut = cutTask(long, AGENTS_TUNING.taskCutChars);
    show('cut length', Array.from(cut).length);
    // max - 1 characters and the ellipsis: exactly max
    expect(Array.from(cut).length).toBe(AGENTS_TUNING.taskCutChars);
    expect(cut.endsWith('…')).toBe(true);
    expect(cutTask('short', 10)).toBe('short');
  });

  it('puts active lanes first, then the newest change, and folds lanes with nothing into one line', () => {
    const agents = [
      lane('old-idle', { files: 1, changedAt: at('2026-12-05T12:00:00Z') }),
      lane('new-idle', { files: 4, uncommitted: 4, changedAt: at('2026-12-06T10:00:00Z') }),
      lane('busy', { state: 'active', files: 5, uncommitted: 2, changedAt: at('2026-12-06T11:57:00Z'), role: 'engineer', model: 'opus', task: 'make add faster' }),
      lane('empty-b'),
      lane('empty-a'),
    ];
    const nodes = [
      node('code_module:src/math.ts', 'code_module', [{ lane: 'busy', state: 'active', touch: 'changed' }]),
      node('intent-adds', 'intent', [{ lane: 'busy', state: 'active', touch: 'code_changed' }]),
      node('intent-other', 'intent'),
    ];
    const { rows, empty } = agentRows(agents, nodes, NOW, 40);
    show('rows', rows.map((r) => [r.lane, r.head, r.meta, r.ago, r.files, r.touches]));
    show('empty', empty);
    expect(rows.map((r) => r.lane)).toEqual(['busy', 'new-idle', 'old-idle']);
    const busy = rows[0]!;
    // the task is the head, the branch, role and model go small beside it
    expect([busy.head, busy.meta, busy.ago, busy.files, busy.touches, busy.touched]).toEqual(['make add faster', ['busy', 'engineer', 'opus'], '3 minutes ago', '5 files, 2 not committed', '1 file, 1 intent', 2]);
    // no task: the branch is the head and is not said twice
    expect([rows[1]!.head, rows[1]!.meta, rows[1]!.ago, rows[1]!.touches, rows[1]!.touched]).toEqual(['new-idle', [], '2 hours ago', TOUCHES_NOTHING, 0]);
    expect(rows[1]!.title.endsWith(`It ${TOUCHES_NOTHING}.`)).toBe(true);
    expect(empty).toEqual(['empty-a', 'empty-b']);
    expect(emptyWords(6)).toBe('6 worktrees with no changes');
    expect(emptyWords(1)).toBe('1 worktree with no changes');
  });

  it('keeps the order of two lanes with the same time by name, and a lane with no time last', () => {
    const same = at('2026-12-06T11:00:00Z');
    const got = sortLanes([lane('b', { files: 1, changedAt: same }), lane('none', { files: 1 }), lane('a', { files: 1, changedAt: same })]).map((a) => a.lane);
    show('order', got);
    expect(got).toEqual(['a', 'b', 'none']);
  });
});

describe('the at work mark', () => {
  it('shows a 2 for two lanes, and says active or idle in words and fill', () => {
    const one = markLabel([{ lane: 'a', state: 'active', touch: 'changed' }]);
    const idle = markLabel([{ lane: 'a', state: 'idle', touch: 'changed' }]);
    const two = markLabel([{ lane: 'a', state: 'active', touch: 'changed' }, { lane: 'b', state: 'active', touch: 'changed' }]);
    const mixed = markLabel([{ lane: 'a', state: 'active', touch: 'changed' }, { lane: 'b', state: 'idle', touch: 'changed' }]);
    const twoIdle = markLabel([{ lane: 'a', state: 'idle', touch: 'changed' }, { lane: 'b', state: 'idle', touch: 'changed' }]);
    show('marks', [one, idle, two, mixed, twoIdle]);
    expect(one).toEqual({ n: 1, active: true, label: 'at work' });
    expect(idle).toEqual({ n: 1, active: false, label: 'idle' });
    expect(two).toEqual({ n: 2, active: true, label: '2 at work' });
    // one of two at work: filled, and the words do not claim both
    expect(mixed).toEqual({ n: 2, active: true, label: '2 lanes' });
    expect(twoIdle).toEqual({ n: 2, active: false, label: '2 idle' });
  });

  it('says who, what and how long ago in its title', () => {
    const agents = [lane('lane-a', { state: 'active', changedAt: at('2026-12-06T11:57:00Z'), role: 'engineer', task: 'make add faster' }), lane('lane-b', { changedAt: at('2026-12-06T10:00:00Z') })];
    const file = markTitle([{ lane: 'lane-a', state: 'active', touch: 'changed' }, { lane: 'lane-b', state: 'idle', touch: 'changed' }], agents, 'code_module', NOW);
    const intent = markTitle([{ lane: 'lane-a', state: 'active', touch: 'code_changed' }], agents, 'intent', NOW);
    show('file title', file);
    show('intent title', intent);
    expect(file).toBe('At work: "make add faster" (lane-a, engineer) is changing this file, last change 3 minutes ago.\nIdle: lane-b is changing this file, last change 2 hours ago.');
    expect(intent).toBe('At work: "make add faster" (lane-a, engineer) is changing code this intent is bound to, last change 3 minutes ago.');
    expect(touchPhrase('changed', 'intent')).toBe("is changing this intent's file");
    // a lane the list no longer has still gets its name
    expect(markTitle([{ lane: 'gone', state: 'idle', touch: 'changed' }], [], 'code_module', NOW)).toBe('Idle: gone is changing this file.');
  });

  it('marks a code row with the lanes on the file node of its path', () => {
    const file = node('code_module:src/math.ts', 'code_module', [{ lane: 'a', state: 'active', touch: 'changed' }]);
    const byId = (id: string): Node | undefined => (id === file.id ? file : undefined);
    expect(rowActivity('src/math.ts', byId)).toEqual([{ lane: 'a', state: 'active', touch: 'changed' }]);
    expect(rowActivity('src/greet.ts', byId)).toEqual([]);
    expect(rowActivity(null, byId)).toEqual([]);
  });
});

describe('picking a lane', () => {
  const act = [{ lane: 'a', state: 'active', touch: 'changed' }];
  const nodes = [
    node('concept-calc', 'concept'),
    node('intent-adds', 'intent', act, { parentId: 'concept-calc' }),
    node('concept-folded', 'concept'),
    // a folded node: hidden, so its concept stands in for it in the fit
    node('intent-hidden', 'intent', act, { parentId: 'concept-folded', hidden: true }),
    node('code_module:src/math.ts', 'code_module', act),
    node('code_module:src/greet.ts', 'code_module'),
  ];

  it('lights the touched nodes, keeps their concepts, dims the rest and fits what is drawn', () => {
    const v = pickView(nodes, 'a');
    show('pick', v && { touched: [...v.touched], holders: [...v.holders], fit: v.fit });
    expect(v).not.toBeNull();
    expect([...v!.touched]).toEqual(['intent-adds', 'intent-hidden', 'code_module:src/math.ts']);
    expect([...v!.holders]).toEqual(['concept-calc', 'concept-folded']);
    expect(v!.fit).toEqual(['intent-adds', 'concept-folded', 'code_module:src/math.ts']);
    expect(nodes.map((n) => pickLook(v, n.id))).toEqual(['kept', 'lit', 'kept', 'lit', 'lit', 'dim']);
    expect(pickLook(null, 'intent-adds')).toBe('none');
  });

  it('gives nothing for a lane that touches no node, and a live update drops a pick whose lane is gone', () => {
    expect(pickView(nodes, 'nobody')).toBeNull();
    expect(keepPick('a', [lane('a')], nodes)?.lane).toBe('a');
    expect(keepPick('a', [lane('b')], nodes)).toBeNull();
    expect(keepPick(null, [lane('a')], nodes)).toBeNull();
  });
});

describe('the lanes reach the page', () => {
  const envelope = (activity: unknown, agents: unknown): GraphJsonEnvelope =>
    ({
      _format: 'intentgraph-l0-export',
      _version: 1,
      nodes: [
        { id: 'intent-adds', kind: 'intent', title: 'Adds', body: {}, confidence: 'asserted', parent_id: null, ...(activity ? { activity } : {}) },
        { id: 'code_module:src/math.ts', kind: 'code_module', title: 'math.ts', body: {}, confidence: 'asserted', parent_id: null, path: 'src/math.ts', ...(activity ? { activity } : {}) },
      ],
      edges: [],
      agents,
    }) as unknown as GraphJsonEnvelope;

  beforeEach(() => {
    useGraphStore.setState({ nodes: [], edges: [], status: 'idle', errorMessage: null, layoutReady: false });
    useAgentsStore.setState({ agents: [], pick: null, open: false });
    vi.mocked(runLayout).mockClear();
  });

  it('copies activity into node data and agents into the store, and an update of only these keeps every place with no layout', async () => {
    await loadGraphFromJson({ payload: envelope(null, []) });
    const before = useGraphStore.getState().nodes.map((n) => [n.id, n.position, n.width, n.height]);
    const layouts = vi.mocked(runLayout).mock.calls.length;
    expect(activityOf(useGraphStore.getState().nodes[0])).toEqual([]);

    const act = [{ lane: 'lane-a', state: 'active', touch: 'changed' }];
    const agents = [{ lane: 'lane-a', worktree: '.wt/lane-a', state: 'active', changed_at: '2026-12-06T11:57:00.000Z', files: 1, uncommitted: 1, cut: false, role: null, model: null, effort: null, task: null }];
    expect(await applyGraphUpdate(envelope(act, agents))).toBe(true);
    const after = useGraphStore.getState().nodes;
    show('positions before', before);
    show('activity after', after.map((n) => [n.id, activityOf(n)]));
    expect(after.map((n) => [n.id, n.position, n.width, n.height])).toEqual(before);
    expect(after.map((n) => activityOf(n))).toEqual([act, act]);
    expect(useAgentsStore.getState().agents.map((a) => a.lane)).toEqual(['lane-a']);
    // no layout ran for an update that only moved the marks
    expect(vi.mocked(runLayout).mock.calls.length).toBe(layouts);
  });

  it('keeps a pick through an update while the lane is there, and clears it when the lane is gone', async () => {
    const act = [{ lane: 'lane-a', state: 'active', touch: 'changed' }];
    const agents = [{ lane: 'lane-a', worktree: '.wt/lane-a', state: 'active', changed_at: null, files: 1, uncommitted: 1, cut: false, role: null, model: null, effort: null, task: null }];
    await loadGraphFromJson({ payload: envelope(act, agents) });
    useAgentsStore.getState().setPick(pickView(useGraphStore.getState().nodes, 'lane-a'));
    await applyGraphUpdate(envelope(act, agents));
    expect(useAgentsStore.getState().pick?.lane).toBe('lane-a');
    await applyGraphUpdate(envelope(null, []));
    show('pick after removal', useAgentsStore.getState().pick);
    expect(useAgentsStore.getState().pick).toBeNull();
  });
});
