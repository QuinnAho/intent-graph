// Providers as data. A new compatible provider is one entry here, no code. Change the
// numbers here, not in the adapters. Model ids and prices below are starting points that
// no run has checked yet: --model overrides the id, and a model with no price is `unknown`.

import type { Price } from './port.js';

export interface ProviderSpec {
  readonly kind: 'claude' | 'openai-compat';
  readonly baseUrl: string | null;
  /** Name of the environment variable that holds the key. The key itself is never stored. */
  readonly keyEnv: string | null;
  /** A local model: cost is zero and says so. */
  readonly free: boolean;
  /** Extra request fields, for example OpenRouter's usage accounting. */
  readonly extraBody: Readonly<Record<string, unknown>>;
  /** null means the tuning file's own model (the Claude alias). */
  readonly judgeModel: string | null;
  readonly inferModel: string | null;
}

export const DEFAULT_PROVIDER = 'claude';

export const PROVIDERS: Readonly<Record<string, ProviderSpec>> = {
  claude: { kind: 'claude', baseUrl: null, keyEnv: null, free: false, extraBody: {}, judgeModel: null, inferModel: null },
  openrouter: {
    kind: 'openai-compat',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyEnv: 'OPENROUTER_API_KEY',
    free: false,
    // usage.include puts the dollar cost in the reply, require_parameters keeps it off endpoints that ignore the schema
    extraBody: { usage: { include: true }, provider: { require_parameters: true } },
    judgeModel: 'anthropic/claude-haiku-4.5',
    inferModel: 'anthropic/claude-haiku-4.5',
  },
  openai: { kind: 'openai-compat', baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', free: false, extraBody: {}, judgeModel: 'gpt-4o-mini', inferModel: 'gpt-4o-mini' },
  ollama: { kind: 'openai-compat', baseUrl: 'http://localhost:11434/v1', keyEnv: null, free: true, extraBody: {}, judgeModel: 'qwen2.5-coder:7b', inferModel: 'qwen2.5-coder:7b' },
  lmstudio: { kind: 'openai-compat', baseUrl: 'http://localhost:1234/v1', keyEnv: null, free: true, extraBody: {}, judgeModel: 'local-model', inferModel: 'local-model' },
};

/** Dollars per million tokens, by the model id as sent. Used only when the reply carries no cost. */
export const MODEL_PRICES: Readonly<Record<string, Price>> = {
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
};

export interface ResolvedProvider {
  readonly name: string;
  readonly spec: ProviderSpec;
  /** Address with no trailing slash, null for Claude. */
  readonly baseUrl: string | null;
  /** The key read from the environment. Goes to the adapter only, never into a result. */
  readonly apiKey: string | null;
}

export type ProviderResolve = { ok: true; provider: ResolvedProvider } | { ok: false; error: string };

/** Pure: a provider name and an optional address to a usable provider, or a plain reason it is not. */
export function resolveProvider(name: string | null, baseUrlOverride: string | null, env: NodeJS.ProcessEnv): ProviderResolve {
  const n = name ?? DEFAULT_PROVIDER;
  const spec = PROVIDERS[n];
  if (spec === undefined) return { ok: false, error: `unknown provider ${n}, known: ${Object.keys(PROVIDERS).join(', ')}` };
  if (spec.kind === 'claude') {
    if (baseUrlOverride !== null) return { ok: false, error: '--base-url needs an OpenAI-compatible provider, not claude' };
    return { ok: true, provider: { name: n, spec, baseUrl: null, apiKey: null } };
  }
  const base = (baseUrlOverride ?? spec.baseUrl ?? '').replace(/\/+$/, '');
  try {
    const u = new URL(base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('not http');
  } catch {
    return { ok: false, error: `--base-url must be an http or https address` };
  }
  let apiKey: string | null = null;
  if (spec.keyEnv !== null) {
    const v = env[spec.keyEnv];
    if (v === undefined || v === '') return { ok: false, error: `provider ${n} needs the ${spec.keyEnv} environment variable, and it is not set` };
    apiKey = v;
  }
  return { ok: true, provider: { name: n, spec, baseUrl: base, apiKey } };
}
