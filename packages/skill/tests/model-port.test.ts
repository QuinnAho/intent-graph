// The model port: the OpenAI-compatible adapter against a fake server started here (node http,
// port 0), the cost rules, the provider data, the flags, and the Claude argv pin. No model is
// ever called for real. A unique marker stands in for the key, and every result and error is
// searched for it.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { judgeArgs } from '../src/drift/claude-cli.js';
import { driftMain, parseDriftArgs } from '../src/drift/cli.js';
import { JUDGE_JSON_SCHEMA, JUDGE_SYSTEM_PROMPT } from '../src/drift/judge.js';
import { callOpenAICompat } from '../src/drift/openai-compat.js';
import { budgetReached, clipError, costText, mergeCostSource, redactKey, settleCost, type ModelCallOptions, type ModelCallResult } from '../src/drift/port.js';
import { MODEL_PRICES, resolveProvider, type ResolvedProvider } from '../src/drift/providers.js';
import { summariseRepeats } from '../src/drift/repeat.js';
import { DRIFT_TUNING } from '../src/drift/tuning.js';
import { parseInferArgs } from '../src/infer/cli.js';
import { INFER_JSON_SCHEMA, INFER_SYSTEM_PROMPT } from '../src/infer/prompt.js';
import { INFER_TUNING } from '../src/infer/tuning.js';

const MARKER = 'sk-marker-7d41c9e2b0a8';

interface Seen {
  readonly url: string;
  readonly auth: string | undefined;
  readonly body: Record<string, unknown>;
}
type Reply = { status: number; json?: unknown; raw?: string } | 'hang';

let server: Server | null = null;
let seen: Seen[] = [];

/** Start a fake endpoint. The handler sees each parsed request and returns what to send. */
async function fake(handler: (s: Seen, n: number) => Reply): Promise<string> {
  seen = [];
  const srv = createServer((req: IncomingMessage, res: ServerResponse) => {
    let text = '';
    req.on('data', (d: Buffer) => (text += d.toString('utf8')));
    req.on('end', () => {
      const s: Seen = { url: req.url ?? '', auth: req.headers['authorization'], body: JSON.parse(text || '{}') as Record<string, unknown> };
      seen.push(s);
      const r = handler(s, seen.length - 1);
      if (r === 'hang') return;
      res.writeHead(r.status, { 'content-type': 'application/json' });
      res.end(r.raw ?? JSON.stringify(r.json ?? {}));
    });
  });
  server = srv;
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(srv.address() as AddressInfo).port}/v1`;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  const s = server;
  server = null;
  if (s) {
    s.closeAllConnections();
    await new Promise<void>((ok) => s.close(() => ok()));
  }
});

const SCHEMA = { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] } as const;
const OPTS: ModelCallOptions = { model: 'gpt-4o-mini', budgetUsd: 0.05, timeoutMs: 5_000, systemPrompt: 'sys', jsonSchema: SCHEMA, maxTokens: 321 };

function provider(name: string, url: string): ResolvedProvider {
  const r = resolveProvider(name, url, { OPENAI_API_KEY: MARKER, OPENROUTER_API_KEY: MARKER });
  if (!r.ok) throw new Error(r.error);
  return r.provider;
}

const choice = (content: string, extra: Record<string, unknown> = {}): { status: number; json: unknown } => ({
  status: 200,
  json: { model: 'served-model', choices: [{ message: { content } }], ...extra },
});

/** Every result and error must be free of the key. */
function noKey(x: unknown): void {
  console.warn('result under test:', JSON.stringify(x));
  expect(JSON.stringify(x)).not.toContain(MARKER);
}

describe('callOpenAICompat against a fake server', { timeout: 30_000 }, () => {
  it('sends the two messages, the schema, max_tokens and a bearer key, and reads a good reply', async () => {
    const url = await fake(() => choice('{"a":"yes"}', { usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
    const r = await callOpenAICompat('the prompt', OPTS, provider('openai', url));
    noKey(r);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe('/v1/chat/completions');
    expect(seen[0]?.auth).toBe(`Bearer ${MARKER}`);
    expect(seen[0]?.body).toMatchObject({
      model: 'gpt-4o-mini',
      max_tokens: 321,
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'the prompt' },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'reply', schema: SCHEMA } },
    });
    // gpt-4o-mini is priced at 0.15 in and 0.60 out per million: 1000 * 0.15 + 500 * 0.60 = 450 millionths of a dollar
    expect(r).toMatchObject({ reply: { a: 'yes' }, error: null, provider: 'openai', model: 'served-model', tokens: { input: 1000, output: 500 }, costSource: 'estimated' });
    expect(r.costUsd).toBeCloseTo(0.00045, 9);
  });

  it('reads usage.cost as reported, ahead of the price table', async () => {
    const url = await fake(() => choice('{"a":"x"}', { usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0123 } }));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r).toMatchObject({ costUsd: 0.0123, costSource: 'reported', tokens: { input: 10, output: 5 } });
  });

  it('asks OpenRouter for usage accounting and a provider that honours the schema', async () => {
    const url = await fake(() => choice('{"a":"x"}', { usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.5 } }));
    const r = await callOpenAICompat('p', { ...OPTS, model: 'anthropic/claude-haiku-4.5' }, provider('openrouter', url));
    noKey(r);
    expect(seen[0]?.body).toMatchObject({ usage: { include: true }, provider: { require_parameters: true } });
    expect(r).toMatchObject({ provider: 'openrouter', costSource: 'reported', costUsd: 0.5 });
  });

  it('says cost is unknown for a model with no price and no reported cost, never zero dollars', async () => {
    const url = await fake(() => choice('{"a":"x"}', { usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    const r = await callOpenAICompat('p', { ...OPTS, model: 'no-price-model' }, provider('openai', url));
    noKey(r);
    expect(r).toMatchObject({ error: null, costSource: 'unknown' });
    expect(costText(r.costUsd, 1)).toBe('cost unknown (1 call)');
    expect(costText(r.costUsd, 1)).not.toContain('$0');
  });

  it('says cost is unknown when a priced model comes back with no token counts', async () => {
    const url = await fake(() => choice('{"a":"x"}'));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r).toMatchObject({ costSource: 'unknown', tokens: { input: null, output: null } });
  });

  it('gives a free provider zero cost marked free, and sends no authorization header', async () => {
    const url = await fake(() => choice('{"a":"x"}', { usage: { prompt_tokens: 7, completion_tokens: 3 } }));
    const r = await callOpenAICompat('p', { ...OPTS, model: 'qwen2.5-coder:7b' }, provider('ollama', url));
    noKey(r);
    expect(seen[0]?.auth).toBeUndefined();
    expect(r).toMatchObject({ costUsd: 0, costSource: 'free', provider: 'ollama', error: null });
  });

  it.each([401, 429, 500])('turns http %i into an error, with the key scrubbed from an echoing body', async (status) => {
    const url = await fake(() => ({ status, json: { error: { message: `bad key ${MARKER} sent`, pad: 'z'.repeat(2000) } } }));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.reply).toBeNull();
    expect(r.error).toContain(`http ${status}`);
    expect(r.error?.length ?? 0).toBeLessThanOrEqual(300);
    expect(r.costSource).toBe('unknown');
  });

  it('keeps a key out of an error even when the body puts it right at the cut', async () => {
    const lead = `http 401: `.length;
    const url = await fake(() => ({ status: 401, raw: `${'a'.repeat(300 - lead - 5)}${MARKER}` }));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.error).toContain('http 401');
  });

  it('reports a reply whose content is not JSON', async () => {
    const url = await fake(() => choice(`sorry, here is prose ${MARKER}`));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.reply).toBeNull();
    expect(r.error).toMatch(/not JSON/);
  });

  it('reports a reply that is missing a required field, and keeps the cost it did cost', async () => {
    const url = await fake(() => choice('{"b":"other"}', { usage: { prompt_tokens: 1, completion_tokens: 1, cost: 0.002 } }));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.reply).toBeNull();
    expect(r.error).toMatch(/no a field/);
    expect(r).toMatchObject({ costUsd: 0.002, costSource: 'reported' });
  });

  it('reports a body with no choices', async () => {
    const url = await fake(() => ({ status: 200, json: { choices: [] } }));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.error).toMatch(/no message content/);
  });

  it('times out on a server that never answers', async () => {
    const url = await fake(() => 'hang');
    const t0 = Date.now();
    const r = await callOpenAICompat('p', { ...OPTS, timeoutMs: 150 }, provider('openai', url));
    noKey(r);
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(r.reply).toBeNull();
    expect(r.error).toMatch(/timed out after 150ms/);
  });

  it('reports a connection that is refused, with no key in the text', async () => {
    const url = await fake(() => choice('{}'));
    await new Promise<void>((ok) => server?.close(() => ok()));
    const r = await callOpenAICompat('p', OPTS, provider('openai', url));
    noKey(r);
    expect(r.error).toMatch(/request failed/);
  });
});

describe('cost and budget rules', () => {
  const prices = MODEL_PRICES;
  it('settles reported, then estimated, then free, then unknown', () => {
    const tokens = { input: 1_000_000, output: 0 };
    expect(settleCost({ reported: 0.5, free: true, model: 'gpt-4o-mini', tokens, prices })).toEqual({ costUsd: 0.5, costSource: 'reported' });
    expect(settleCost({ reported: null, free: false, model: 'gpt-4o-mini', tokens, prices })).toEqual({ costUsd: 0.15, costSource: 'estimated' });
    expect(settleCost({ reported: null, free: true, model: 'local', tokens, prices })).toEqual({ costUsd: 0, costSource: 'free' });
    expect(settleCost({ reported: null, free: false, model: 'local', tokens, prices })).toEqual({ costUsd: 0, costSource: 'unknown' });
  });

  it('stops on known spend, and on a call cap only once a cost was unknown', () => {
    const t = { runBudgetUsd: 1, unknownCostCallCap: 40 };
    expect(budgetReached({ spentUsd: 1, calls: 3, unknownCostCalls: 0 }, t)).toBe(true);
    expect(budgetReached({ spentUsd: 0, calls: 500, unknownCostCalls: 0 }, t)).toBe(false);
    expect(budgetReached({ spentUsd: 0, calls: 39, unknownCostCalls: 1 }, t)).toBe(false);
    expect(budgetReached({ spentUsd: 0, calls: 40, unknownCostCalls: 1 }, t)).toBe(true);
  });

  it('prints known and unknown cost without ever showing unknown as $0', () => {
    expect(costText(0.0123, 0)).toBe('$0.0123');
    expect(costText(0.5, 2)).toBe('$0.5000 known, cost unknown on 2 calls');
    expect(costText(0, 3)).toBe('cost unknown (3 calls)');
  });

  it('says free for a free provider instead of $0.0000', () => {
    // a local model costs nothing, and the line should say so in words
    expect(costText(0, 0, true)).toBe('free');
    // a price in the table still wins, so dollars show
    expect(costText(0.002, 0, true)).toBe('$0.0020');
    // a paid provider that spent nothing still prints dollars, as before
    expect(costText(0, 0)).toBe('$0.0000');
  });

  it('lets one unknown call make a sum unknown', () => {
    expect(mergeCostSource('reported', 'unknown')).toBe('unknown');
    expect(mergeCostSource('reported', 'estimated')).toBe('estimated');
    expect(mergeCostSource('free', 'free')).toBe('free');
  });

  it('scrubs the key before it cuts', () => {
    expect(redactKey(`a ${MARKER} b`, MARKER)).toBe('a <key> b');
    expect(redactKey('plain', null)).toBe('plain');
    expect(clipError(`${'x'.repeat(295)}${MARKER}`, MARKER)).not.toContain(MARKER.slice(0, 4));
  });
});

describe('providers as data', () => {
  it('knows the five and their addresses', () => {
    const env = { OPENAI_API_KEY: 'k', OPENROUTER_API_KEY: 'k' };
    const url = (n: string): string | null => {
      const r = resolveProvider(n, null, env);
      return r.ok ? r.provider.baseUrl : `error: ${r.error}`;
    };
    expect(url('claude')).toBeNull();
    expect(url('openrouter')).toBe('https://openrouter.ai/api/v1');
    expect(url('openai')).toBe('https://api.openai.com/v1');
    expect(url('ollama')).toBe('http://localhost:11434/v1');
    expect(url('lmstudio')).toBe('http://localhost:1234/v1');
  });

  it('fails plainly on an unknown provider, a missing key variable, and a base url on claude', () => {
    expect(resolveProvider('nope', null, {})).toMatchObject({ ok: false, error: expect.stringMatching(/unknown provider nope/) });
    expect(resolveProvider('openai', null, {})).toMatchObject({ ok: false, error: expect.stringMatching(/OPENAI_API_KEY/) });
    expect(resolveProvider('claude', 'http://x', {})).toMatchObject({ ok: false });
    expect(resolveProvider('ollama', 'not a url', {})).toMatchObject({ ok: false });
  });

  it('lets --base-url override the address and drops a trailing slash', () => {
    const r = resolveProvider('ollama', 'http://10.0.0.5:8080/v1/', {});
    expect(r.ok && r.provider.baseUrl).toBe('http://10.0.0.5:8080/v1');
  });
});

describe('flags', () => {
  it('parses the new drift flags and defaults them off', () => {
    const none = parseDriftArgs([], '/repo');
    expect(none.ok && none.args).toMatchObject({ provider: null, model: null, baseUrl: null, repeat: 1 });
    const set = parseDriftArgs(['--provider', 'openai', '--model', 'm', '--base-url', 'http://h/v1', '--repeat', '3'], '/repo');
    expect(set.ok && set.args).toMatchObject({ provider: 'openai', model: 'm', baseUrl: 'http://h/v1', repeat: 3 });
    expect(parseDriftArgs(['--repeat', '0'], '/repo').ok).toBe(false);
    expect(parseDriftArgs(['--repeat', '2', '--range', 'a..b'], '/repo')).toMatchObject({ ok: false, error: expect.stringMatching(/seeded cases only/) });
  });

  it('parses the new inference flags', () => {
    const set = parseInferArgs(['--provider', 'ollama', '--model', 'm', '--base-url', 'http://h/v1'], '/repo');
    expect(set.ok && set.args).toMatchObject({ provider: 'ollama', model: 'm', baseUrl: 'http://h/v1' });
    const none = parseInferArgs([], '/repo');
    expect(none.ok && none.args).toMatchObject({ provider: null, model: null, baseUrl: null });
  });
});

describe('the claude argv with no provider named', () => {
  const FLAGS = ['--safe-mode', '--tools', '', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands', '--setting-sources', 'project', '--permission-prompts', 'none'];
  const golden = (model: string, budget: string, system: string, schema: object): string[] => [
    '-p',
    '--safe-mode',
    '--model', model,
    '--tools', '',
    '--output-format', 'json',
    '--max-budget-usd', budget,
    '--no-session-persistence',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--setting-sources', 'project',
    '--permission-prompts', 'none',
    '--system-prompt', system,
    '--json-schema', JSON.stringify(schema),
  ];

  it('is byte for byte today for the judge, and max_tokens never reaches it', () => {
    const opts = { model: DRIFT_TUNING.judgeModel, budgetUsd: DRIFT_TUNING.perCallBudgetUsd, timeoutMs: DRIFT_TUNING.callTimeoutMs, systemPrompt: JUDGE_SYSTEM_PROMPT, jsonSchema: JUDGE_JSON_SCHEMA, maxTokens: DRIFT_TUNING.maxReplyTokens };
    console.warn('judge argv flags:', FLAGS.join(' '));
    expect(judgeArgs(opts)).toEqual(golden('haiku', '0.05', JUDGE_SYSTEM_PROMPT, JUDGE_JSON_SCHEMA));
  });

  it('is byte for byte today for the inference', () => {
    const opts = { model: INFER_TUNING.model, budgetUsd: INFER_TUNING.perCallBudgetUsd, timeoutMs: INFER_TUNING.callTimeoutMs, systemPrompt: INFER_SYSTEM_PROMPT, jsonSchema: INFER_JSON_SCHEMA, maxTokens: INFER_TUNING.maxReplyTokens };
    expect(judgeArgs(opts)).toEqual(golden('haiku', '0.05', INFER_SYSTEM_PROMPT, INFER_JSON_SCHEMA));
  });
});

// ---- driftMain end to end against the fake server ----

const roots: string[] = [];
afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

function put(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

const SRC = 'export function order(xs: number[]): number[] {\n  return [...xs].sort((a, b) => b - a);\n}\n';
const nodeFor = (id: string): string => `---\nid: ${id}\ntitle: Newest first\nparent: null\nconfidence: asserted\nrealized_by:\n  - src/o.ts#order\n---\n\nItems are sorted newest first.\n`;

/** Three cases: `comment` is settled by hash (no call), `flip` and `steady` are real breaks that reach the judge. */
function seededCases(): string {
  const root = mkdtempSync(join(tmpdir(), 'model-port-cases-'));
  roots.push(root);
  for (const name of ['comment', 'flip', 'steady']) {
    put(root, `${name}/spec/intents/order.md`, nodeFor(`intent-${name}`));
    put(root, `${name}/before/src/o.ts`, SRC);
    put(root, `${name}/case.json`, `{"expect":"${name === 'comment' ? 'aligned' : 'drift'}"}`);
    put(root, `${name}/after/src/o.ts`, name === 'comment' ? SRC.replace('  return', '  // newest first\n  return') : SRC.replace('b - a', 'a - b'));
  }
  return root;
}

function judgeReply(nodeId: string, verdict: string, usage: Record<string, unknown>): { status: number; json: unknown } {
  return choice(JSON.stringify({ node_id: nodeId, verdict, confidence: 'high', evidence: 'return [...xs].sort((a, b) => a - b);', suggested_action: 'check it' }), { usage });
}

function nodeOf(s: Seen): string {
  const messages = s.body['messages'] as { content: string }[];
  return /intent-[a-z]+/.exec(messages[1]?.content ?? '')?.[0] ?? 'intent-unknown';
}

describe('driftMain with --provider openai against the fake server', { timeout: 120_000 }, () => {
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', MARKER);
  });

  it('repeats the seeded cases three times, and counts the one case that flips', async () => {
    const cases = seededCases();
    const perNode = new Map<string, number>();
    const url = await fake((s) => {
      const node = nodeOf(s);
      const n = (perNode.get(node) ?? 0) + 1;
      perNode.set(node, n);
      // the flip case answers aligned on its second run only
      const verdict = node === 'intent-flip' && n === 2 ? 'aligned' : 'drift';
      return judgeReply(node, verdict, { prompt_tokens: 100, completion_tokens: 20, cost: 0.001 });
    });
    const lines: string[] = [];
    const r = await driftMain(['--provider', 'openai', '--base-url', url, '--repeat', '3', '--cases', cases], '/repo', (l) => lines.push(l));
    console.warn('run lines:\n' + lines.join('\n'));
    console.warn('summary line:', r.note);
    // by hand: per run, comment is aligned by hash (correct), flip and steady are judged. flip is right in runs 1 and 3, steady in all 3,
    // so 3 + 2 + 3 = 8 right judgments of 9, 1 flipped case, 6 judged calls at $0.001 each
    expect(r.note).toBe('openai gpt-4o-mini: 3 runs of 3 cases, accuracy 8 of 9, 1 flipped, $0.0060, ' + (r.note.match(/[\d.]+s of model time/)?.[0] ?? '?'));
    expect(r.ok).toBe(false);
    expect(seen).toHaveLength(6);
    expect(seen.every((s) => s.auth === `Bearer ${MARKER}`)).toBe(true);
    expect(lines.some((l) => l.startsWith('FLIPPED flip:'))).toBe(true);
    const report = r.report as { provider: string; model: string; repeat: { flips: number; cases: { name: string; verdicts: string[]; flipped: boolean }[] } };
    expect(report).toMatchObject({ provider: 'openai', model: 'gpt-4o-mini' });
    expect(report.repeat.flips).toBe(1);
    expect(report.repeat.cases.find((c) => c.name === 'flip')).toMatchObject({ verdicts: ['drift', 'aligned', 'drift'], flipped: true });
    const row = (r.report as { reports: Record<string, { pairs: Record<string, unknown>[] }> }).reports['steady']?.pairs[0];
    expect(row).toMatchObject({ provider: 'openai', input_tokens: 100, output_tokens: 20, cost_source: 'reported', cost_usd: 0.001, judge_model: 'served-model' });
    noKey({ note: r.note, lines, report: r.report });
  });

  it('says cost unknown, not $0, for a model with no price and no reported cost', async () => {
    const cases = seededCases();
    const url = await fake((s) => judgeReply(nodeOf(s), 'drift', { prompt_tokens: 100, completion_tokens: 20 }));
    const r = await driftMain(['--provider', 'openai', '--model', 'mystery-model', '--base-url', url, '--cases', cases], '/repo', () => undefined);
    console.warn('summary line:', r.note);
    expect(r.note).toMatch(/2 judged pairs, cost unknown \(2 calls\)$/);
    expect(r.note).not.toContain('$0');
    expect((r.report as { tuning: { judgeModel: string } }).tuning.judgeModel).toBe('mystery-model');
    expect(seen[0]?.body['model']).toBe('mystery-model');
  });

  it('fails before any call on an unknown provider or a key variable that is not set', async () => {
    const url = await fake(() => choice('{}'));
    const a = await driftMain(['--provider', 'nope'], '/repo', () => undefined);
    expect(a).toMatchObject({ ok: false, report: null });
    expect(a.note).toMatch(/unknown provider nope/);
    vi.stubEnv('OPENAI_API_KEY', '');
    const b = await driftMain(['--provider', 'openai', '--base-url', url], '/repo', () => undefined);
    expect(b).toMatchObject({ ok: false, report: null });
    expect(b.note).toMatch(/OPENAI_API_KEY/);
    expect(seen).toHaveLength(0);
  });

  it('with no provider the default is claude and the judge model is the tuning alias', async () => {
    const cases = seededCases();
    const judge = async (_p: string, nodeId: string): Promise<ModelCallResult> => ({
      reply: { node_id: nodeId, verdict: 'drift', confidence: 'high', evidence: 'x', suggested_action: 'y' },
      costUsd: 0,
      seconds: 0,
      model: 'fake',
      error: null,
      provider: 'claude',
      tokens: { input: null, output: null },
      costSource: 'reported',
    });
    const r = await driftMain(['--cases', cases], '/repo', () => undefined, judge);
    expect(r.report).toMatchObject({ provider: 'claude', model: 'haiku' });
  });
});

describe('summariseRepeats', () => {
  it('works out flips and accuracy by hand', () => {
    const o = (name: string, expectV: 'drift' | 'aligned', verdict: 'drift' | 'aligned' | 'unclear') => ({ name, expect: expectV, verdict, pairs: [], no_pair: false, error: null });
    const s = summariseRepeats([
      [o('a', 'drift', 'drift'), o('b', 'aligned', 'aligned')],
      [o('a', 'drift', 'unclear'), o('b', 'aligned', 'aligned')],
    ]);
    // a: drift, unclear (1 right of 2, flipped). b: aligned twice (2 right, steady). 3 of 4, 1 flip.
    expect(s).toMatchObject({ runs: 2, correct: 3, total: 4, flips: 1 });
    expect(s.cases.map((c) => [c.name, c.flipped])).toEqual([['a', true], ['b', false]]);
  });
});
