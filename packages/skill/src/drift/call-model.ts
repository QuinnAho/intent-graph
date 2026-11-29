// Glue: pick the adapter for a resolved provider. The judge and the inference both call this.

import { callClaude } from './claude-cli.js';
import { callOpenAICompat } from './openai-compat.js';
import type { ModelCallOptions, ModelCallResult } from './port.js';
import type { ResolvedProvider } from './providers.js';

export type ModelCaller = (prompt: string, opts: ModelCallOptions) => Promise<ModelCallResult>;

export function modelCaller(p: ResolvedProvider): ModelCaller {
  return p.spec.kind === 'claude' ? (prompt, opts) => callClaude(prompt, opts) : (prompt, opts) => callOpenAICompat(prompt, opts, p);
}
