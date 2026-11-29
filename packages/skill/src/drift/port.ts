// The model port: one shape for a model call and its result, used by the drift judge and
// the inference script. Pure helpers only (cost, budget, key scrubbing). The adapters are
// claude-cli.ts and openai-compat.ts, the provider data is in providers.ts.

export type CostSource = 'reported' | 'estimated' | 'free' | 'unknown';

export interface Tokens {
  readonly input: number | null;
  readonly output: number | null;
}

export interface ModelCallOptions {
  readonly model: string;
  readonly budgetUsd: number;
  readonly timeoutMs: number;
  readonly systemPrompt: string;
  readonly jsonSchema: object;
  /** Reply cap for the compatible adapter. The Claude call ignores it, its argv stays as it was. */
  readonly maxTokens?: number;
}

export interface ModelCallResult {
  /** structured_output when present, else the result text (Claude), or the parsed JSON of the first choice (compatible). */
  readonly reply: unknown;
  /** 0 when costSource is `unknown`: read costSource before showing it. */
  readonly costUsd: number;
  readonly seconds: number;
  readonly model: string | null;
  readonly error: string | null;
  readonly provider: string;
  readonly tokens: Tokens;
  readonly costSource: CostSource;
}

export interface Price {
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
}

export const NO_TOKENS: Tokens = { input: null, output: null };

export function asRecord(x: unknown): Record<string, unknown> | null {
  return x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
}

export function numberOrNull(x: unknown): number | null {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
}

/** Remove every copy of the key from the text. An empty or missing key changes nothing. */
export function redactKey(text: string, key: string | null): string {
  return key ? text.split(key).join('<key>') : text;
}

/** Scrub the key first, then cut, so a cut can never leave half a key behind. */
export function clipError(text: string, key: string | null, max = 300): string {
  return redactKey(text, key).slice(0, max);
}

export function addTokens(a: Tokens, b: Tokens): Tokens {
  const add = (x: number | null, y: number | null): number | null => (x === null || y === null ? null : x + y);
  return { input: add(a.input, b.input), output: add(a.output, b.output) };
}

/** Two calls added together: the weaker claim wins, so one unknown makes the sum unknown. */
export function mergeCostSource(a: CostSource, b: CostSource): CostSource {
  for (const s of ['unknown', 'estimated', 'reported'] as const) if (a === s || b === s) return s;
  return 'free';
}

/** Dollars from a price table, or null when the model has no price or a token count is missing. */
export function priceCost(model: string, tokens: Tokens, prices: Readonly<Record<string, Price>>): number | null {
  const p = prices[model];
  if (p === undefined || tokens.input === null || tokens.output === null) return null;
  return (tokens.input * p.inputPerMillion + tokens.output * p.outputPerMillion) / 1e6;
}

/** reported, else estimated from the price table, else free, else unknown. Never a silent zero. */
export function settleCost(args: {
  readonly reported: number | null;
  readonly free: boolean;
  readonly model: string;
  readonly tokens: Tokens;
  readonly prices: Readonly<Record<string, Price>>;
}): { costUsd: number; costSource: CostSource } {
  if (args.reported !== null) return { costUsd: args.reported, costSource: 'reported' };
  const est = priceCost(args.model, args.tokens, args.prices);
  if (est !== null) return { costUsd: est, costSource: 'estimated' };
  if (args.free) return { costUsd: 0, costSource: 'free' };
  return { costUsd: 0, costSource: 'unknown' };
}

/** Stop on known spend, and once any call had an unknown cost, also after a fixed number of calls. */
export function budgetReached(s: { readonly spentUsd: number; readonly calls: number; readonly unknownCostCalls: number }, t: { readonly runBudgetUsd: number; readonly unknownCostCallCap: number }): boolean {
  if (s.spentUsd >= t.runBudgetUsd) return true;
  return s.unknownCostCalls > 0 && s.calls >= t.unknownCostCallCap;
}

/** Dollars for a line of text. Unknown cost is said so, never printed as $0, and a free provider says free. */
export function costText(spentUsd: number, unknownCostCalls: number, free = false): string {
  if (unknownCostCalls === 0) return free && spentUsd === 0 ? 'free' : `$${spentUsd.toFixed(4)}`;
  const calls = `${unknownCostCalls} ${unknownCostCalls === 1 ? 'call' : 'calls'}`;
  return spentUsd > 0 ? `$${spentUsd.toFixed(4)} known, cost unknown on ${calls}` : `cost unknown (${calls})`;
}
