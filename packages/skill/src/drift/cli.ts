// Entry for tools/drift.mjs. Parses args, runs a range or the seeded cases,
// writes nothing itself: it returns the report and a one-line note.

import { readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

import { modelCaller } from './call-model.js';
import { runCases, type CasesRun } from './cases.js';
import { JUDGE_JSON_SCHEMA, JUDGE_SYSTEM_PROMPT } from './judge.js';
import { costText } from './port.js';
import { resolveProvider, type ResolvedProvider } from './providers.js';
import { summariseRepeats } from './repeat.js';
import { runDrift, type JudgeFn, type Tuning } from './run.js';
import { loadSpecNodes, type AnchorOverlay } from './spec-nodes.js';
import { DRIFT_TUNING } from './tuning.js';

export interface DriftArgs {
  readonly provider: string | null;
  readonly model: string | null;
  readonly baseUrl: string | null;
  /** Times each seeded case is judged. 1 unless --repeat says more. */
  readonly repeat: number;
  readonly mode: 'range' | 'cases';
  readonly range: string | null;
  readonly root: string;
  readonly spec: string;
  readonly anchors: string | null;
  readonly cases: string;
  readonly last: number | null;
  readonly judgeAll: boolean;
  readonly runBudgetUsd: number | null;
}

export type ArgsParse = { ok: true; args: DriftArgs } | { ok: false; error: string };

export const DRIFT_USAGE =
  'usage: node tools/drift.mjs [--cases <dir>] | --range <a>..<b> [--root <dir>] [--spec <dir>] [--anchors <file>] [--last <n>] [--judge-all] [--budget <usd>] [--provider <name>] [--model <id>] [--base-url <url>] [--repeat <n>]';

/** Pure: argv (after the script name) to options. No flags means the seeded cases. */
export function parseDriftArgs(argv: readonly string[], repoRoot: string): ArgsParse {
  const flags = new Map<string, string>();
  const bools = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] ?? '';
    if (a === '--judge-all') {
      bools.add(a);
      continue;
    }
    if (!['--range', '--root', '--spec', '--anchors', '--cases', '--last', '--budget', '--provider', '--model', '--base-url', '--repeat'].includes(a)) return { ok: false, error: `unknown argument ${a}` };
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) return { ok: false, error: `${a} needs a value` };
    flags.set(a, v);
    i += 1;
  }
  const abs = (p: string, base: string): string => (isAbsolute(p) ? p : resolve(base, p));
  const range = flags.get('--range') ?? null;
  // a leading dash would reach git as an option, and a triple dot means something else
  if (range !== null && (range.startsWith('-') || range.includes('...') || !/^\S+\.\.\S+$/.test(range))) return { ok: false, error: `--range must look like <a>..<b>, got ${range}` };
  if (range !== null && flags.has('--cases')) return { ok: false, error: '--range and --cases are separate modes' };
  const root = abs(flags.get('--root') ?? repoRoot, process.cwd());
  const lastRaw = flags.get('--last');
  const last = lastRaw === undefined ? null : Number(lastRaw);
  if (last !== null && (!Number.isInteger(last) || last < 1)) return { ok: false, error: '--last must be a positive whole number' };
  const budgetRaw = flags.get('--budget');
  const runBudgetUsd = budgetRaw === undefined ? null : Number(budgetRaw);
  if (runBudgetUsd !== null && !(runBudgetUsd > 0)) return { ok: false, error: '--budget must be a positive number of dollars' };
  const repeatRaw = flags.get('--repeat');
  const repeat = repeatRaw === undefined ? 1 : Number(repeatRaw);
  if (!Number.isInteger(repeat) || repeat < 1) return { ok: false, error: '--repeat must be a positive whole number' };
  if (repeat > 1 && range !== null) return { ok: false, error: '--repeat is for the seeded cases only' };
  return {
    ok: true,
    args: {
      provider: flags.get('--provider') ?? null,
      model: flags.get('--model') ?? null,
      baseUrl: flags.get('--base-url') ?? null,
      repeat,
      mode: range === null ? 'cases' : 'range',
      range,
      root,
      spec: abs(flags.get('--spec') ?? join(root, 'spec'), process.cwd()),
      anchors: flags.has('--anchors') ? abs(flags.get('--anchors') ?? '', process.cwd()) : null,
      cases: abs(flags.get('--cases') ?? join(repoRoot, 'tests', 'fixtures', 'drift-cases'), process.cwd()),
      last,
      judgeAll: bools.has('--judge-all'),
      runBudgetUsd,
    },
  };
}

export interface DriftMainResult {
  readonly ok: boolean;
  readonly note: string;
  readonly report: unknown;
}

function realJudge(tuning: Tuning, provider: ResolvedProvider): JudgeFn {
  const call = modelCaller(provider);
  return (prompt) =>
    call(prompt, {
      model: tuning.judgeModel,
      budgetUsd: tuning.perCallBudgetUsd,
      timeoutMs: tuning.callTimeoutMs,
      systemPrompt: JUDGE_SYSTEM_PROMPT,
      jsonSchema: JUDGE_JSON_SCHEMA,
      maxTokens: tuning.maxReplyTokens,
    });
}

function sumTotals(run: CasesRun, f: (t: { cost_usd: number; unknown_cost_calls: number; judge_seconds: number; judged: number }) => number): number {
  return Object.values(run.reports).reduce((n, r) => n + f(r.totals), 0);
}

export async function driftMain(
  argv: readonly string[],
  repoRoot: string,
  log: (line: string) => void,
  judgeOverride?: JudgeFn,
): Promise<DriftMainResult> {
  const parsed = parseDriftArgs(argv, repoRoot);
  if (!parsed.ok) return { ok: false, note: `${parsed.error}. ${DRIFT_USAGE}`, report: null };
  const a = parsed.args;
  // a provider that cannot be used fails here, before any call
  const resolved = resolveProvider(a.provider, a.baseUrl, process.env);
  if (!resolved.ok) return { ok: false, note: `${resolved.error}. ${DRIFT_USAGE}`, report: null };
  const provider = resolved.provider;
  const tuning: Tuning = {
    ...DRIFT_TUNING,
    judgeModel: a.model ?? provider.spec.judgeModel ?? DRIFT_TUNING.judgeModel,
    ...(a.runBudgetUsd !== null ? { runBudgetUsd: a.runBudgetUsd } : {}),
  };
  const judge = judgeOverride ?? realJudge(tuning, provider);

  if (a.mode === 'cases') {
    const runs: CasesRun[] = [];
    for (let i = 0; i < a.repeat; i += 1) {
      if (a.repeat > 1) log(`run ${i + 1} of ${a.repeat}`);
      runs.push(await runCases(a.cases, judge, { tuning, judgeAll: a.judgeAll, log }));
    }
    const run = runs[0] as CasesRun;
    const s = run.score;
    const cost = runs.reduce((n, r) => n + sumTotals(r, (t) => t.cost_usd), 0);
    const unknownCalls = runs.reduce((n, r) => n + sumTotals(r, (t) => t.unknown_cost_calls), 0);
    const judged = runs.reduce((n, r) => n + sumTotals(r, (t) => t.judged), 0);
    const modelSeconds = Math.round(runs.reduce((n, r) => n + sumTotals(r, (t) => t.judge_seconds), 0) * 10) / 10;
    for (const o of run.outcomes) log(`${o.expect === 'drift' ? (o.verdict === 'drift' ? 'caught ' : 'MISSED ') : o.verdict === 'drift' ? 'FLAGGED' : 'ok     '} ${o.name}: expect ${o.expect}, got ${o.verdict}${o.no_pair ? ' (no pair)' : ''}${o.error ? ` - ${o.error}` : ''}`);
    const common = { provider: provider.name, model: tuning.judgeModel, unknown_cost_calls: unknownCalls };
    if (a.repeat === 1) {
      const note = `caught ${s.caught} of ${s.breaking} breaking, missed ${s.missed}, wrongly flagged ${s.wronglyFlagged} of ${s.harmless} harmless, ${s.unclear} unclear, ${s.errors} errors, ${judged} judged pairs, ${costText(cost, unknownCalls, provider.spec.free)}`;
      return {
        ok: s.breaking > 0 && s.missed === 0 && s.wronglyFlagged === 0 && s.errors === 0,
        note,
        report: { mode: 'cases', cases_root: a.cases, judge_all: a.judgeAll, tuning, score: s, cost_usd: cost, outcomes: run.outcomes, reports: run.reports, ...common },
      };
    }
    const sum = summariseRepeats(runs.map((r) => r.outcomes));
    for (const c of sum.cases) log(`${c.flipped ? 'FLIPPED' : 'steady '} ${c.name}: expect ${c.expect}, got ${c.verdicts.join(', ')}`);
    const note = `${provider.name} ${tuning.judgeModel}: ${sum.runs} runs of ${sum.cases.length} cases, accuracy ${sum.correct} of ${sum.total}, ${sum.flips} flipped, ${costText(cost, unknownCalls, provider.spec.free)}, ${modelSeconds}s of model time`;
    return {
      ok: runs.every((r) => r.score.breaking > 0 && r.score.missed === 0 && r.score.wronglyFlagged === 0 && r.score.errors === 0),
      note,
      report: {
        mode: 'cases',
        cases_root: a.cases,
        judge_all: a.judgeAll,
        tuning,
        score: s,
        cost_usd: cost,
        outcomes: run.outcomes,
        reports: run.reports,
        ...common,
        repeat: { runs: sum.runs, accuracy_correct: sum.correct, accuracy_total: sum.total, flips: sum.flips, model_seconds: modelSeconds, cases: sum.cases },
      },
    };
  }

  let overlay: AnchorOverlay | undefined;
  if (a.anchors) {
    try {
      overlay = JSON.parse(readFileSync(a.anchors, 'utf8')) as AnchorOverlay;
    } catch (e) {
      return { ok: false, note: `cannot read --anchors ${a.anchors}: ${(e as Error).message}`, report: null };
    }
  }
  const loaded = loadSpecNodes(a.spec, overlay);
  for (const e of loaded.errors) log(`  spec warning: ${e.file}: ${e.message}`);
  const report = await runDrift({
    root: a.root,
    range: a.range ?? '',
    nodes: loaded.nodes,
    judge,
    tuning,
    log,
    ...(a.last !== null ? { last: a.last } : {}),
    ...(a.judgeAll ? { judgeAll: true } : {}),
  });
  const t = report.totals;
  const unlinked = report.commits.reduce((n, c) => n + c.no_linked_intent.length, 0);
  const note = `${report.commits.length} commits, ${t.pairs} pairs (${t.judged} judged, ${t.by_hash} by hash), ${t.drift} drift, ${t.unclear} unclear, ${t.errors} errors, ${t.budget_skipped} over budget, ${t.missing_targets} missing targets, ${unlinked} changed files with no linked intent, ${costText(t.cost_usd, t.unknown_cost_calls, provider.spec.free)}`;
  return {
    // a missing target is a broken binding (ADR-0030), so it fails the check like drift does
    ok: t.drift === 0 && t.errors === 0 && t.budget_skipped === 0 && t.missing_targets === 0,
    note,
    report: { mode: 'range', spec_root: a.spec, anchors: a.anchors, spec_warnings: loaded.errors, tuning, provider: provider.name, model: tuning.judgeModel, ...report },
  };
}
