// Adapter: one model call to any OpenAI-compatible `<baseUrl>/chat/completions` with plain
// fetch. No model SDK is imported (the agent-runner lint rule stays intact). The key is
// read by providers.ts, sent in one header, and scrubbed from every error text.

import { asRecord, clipError, numberOrNull, settleCost, NO_TOKENS, type ModelCallOptions, type ModelCallResult, type Price, type Tokens } from './port.js';
import { MODEL_PRICES, type ResolvedProvider } from './providers.js';

function tokensOf(usage: Record<string, unknown> | null): Tokens {
  if (usage === null) return NO_TOKENS;
  return { input: numberOrNull(usage['prompt_tokens']), output: numberOrNull(usage['completion_tokens']) };
}

/** The top-level `required` names of the schema the caller sent, which the reply must carry. */
function missingField(reply: unknown, schema: object): string | null {
  const required = (schema as { required?: unknown }).required;
  if (!Array.isArray(required)) return null;
  const obj = asRecord(reply);
  if (obj === null) return 'the reply is not a JSON object';
  for (const k of required) if (typeof k === 'string' && !(k in obj)) return `the reply has no ${k} field`;
  return null;
}

export async function callOpenAICompat(
  prompt: string,
  opts: ModelCallOptions,
  p: ResolvedProvider,
  prices: Readonly<Record<string, Price>> = MODEL_PRICES,
): Promise<ModelCallResult> {
  const t0 = Date.now();
  const key = p.apiKey;
  const seconds = (): number => Math.round((Date.now() - t0) / 100) / 10;
  const fail = (error: string, extra: Partial<ModelCallResult> = {}): ModelCallResult => ({
    reply: null,
    costUsd: 0,
    seconds: seconds(),
    model: null,
    error: clipError(error, key),
    provider: p.name,
    tokens: NO_TOKENS,
    // a refused or broken call is not billed as far as we can tell, but only a local model is known to be free
    costSource: p.spec.free ? 'free' : 'unknown',
    ...extra,
  });

  // one connection per call: a reused idle socket that the server already closed fails the next call with "fetch failed"
  const headers: Record<string, string> = { 'content-type': 'application/json', connection: 'close' };
  if (key !== null) headers['authorization'] = `Bearer ${key}`;
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [
      { role: 'system', content: opts.systemPrompt },
      { role: 'user', content: prompt },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'reply', schema: opts.jsonSchema } },
    ...(opts.maxTokens !== undefined ? { max_tokens: opts.maxTokens } : {}),
    ...p.spec.extraBody,
  };

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs);
  let status = 0;
  let text = '';
  try {
    const res = await fetch(`${p.baseUrl ?? ''}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal });
    status = res.status;
    text = await res.text();
  } catch (e) {
    const timedOut = ctl.signal.aborted;
    return fail(timedOut ? `timed out after ${opts.timeoutMs}ms` : `request failed: ${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }

  if (status < 200 || status >= 300) return fail(`http ${status}: ${text}`);

  let json: Record<string, unknown> | null;
  try {
    json = asRecord(JSON.parse(text));
  } catch {
    json = null;
  }
  if (json === null) return fail(`unreadable reply: ${text}`);

  const usage = asRecord(json['usage']);
  const tokens = tokensOf(usage);
  const model = typeof json['model'] === 'string' ? json['model'] : opts.model;
  const cost = settleCost({ reported: numberOrNull(usage?.['cost']), free: p.spec.free, model: opts.model, tokens, prices });
  const done = (error: string | null, reply: unknown): ModelCallResult => ({
    reply,
    ...cost,
    seconds: seconds(),
    model,
    error: error === null ? null : clipError(error, key),
    provider: p.name,
    tokens,
  });

  const choices = json['choices'];
  const message = Array.isArray(choices) ? asRecord(asRecord(choices[0])?.['message']) : null;
  const content = message?.['content'];
  if (typeof content !== 'string') return done('the reply has no message content', null);
  let reply: unknown;
  try {
    reply = JSON.parse(content.trim());
  } catch {
    return done(`the reply is not JSON: ${content}`, null);
  }
  const missing = missingField(reply, opts.jsonSchema);
  if (missing !== null) return done(missing, null);
  return done(null, reply);
}
