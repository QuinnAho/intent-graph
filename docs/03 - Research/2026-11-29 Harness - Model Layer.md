---
type: research
updated: 2026-11-29
by: research agent (sonnet)
---

# Harness: the model layer

Question: how can IntentGraph make its model calls, run records and checks provider neutral? Tags: [O] page opened, [S] search snippet or second-hand only. All pages were fetched on 2026-11-29 and carry no page date unless shown. Package dates are from the npm registry [O].

## Findings

### 1. Libraries and gateways

| Option | Providers | Structured output | Cost | License, alive | Key or login |
|---|---|---|---|---|---|
| Vercel AI SDK `ai` 7.0.184, modified 2026-11-27 | Anthropic, OpenAI, Google, OpenRouter, OpenAI-compatible (covers Ollama and LM Studio), Ollama community provider | `generateText` with `Output.object({schema})` [O]. Anthropic: `structuredOutputMode` auto uses native `output_config.format` on current models, else a JSON tool [O] | Tokens only: `usage.inputTokens/outputTokens`, cache and reasoning detail. No cost field [O]. Cost needs your own price table | Apache-2.0, very active | API key. Community CLI providers for Claude Code and Codex use a subscription login (below) |
| OpenRouter | One endpoint, many vendors incl. Anthropic, OpenAI, Google, and local only via your own routing | `response_format` json_schema. Support is per endpoint, and `strict` is not enforced everywhere. Set `require_parameters: true` [O] | `usage.cost` in credits on every response, plus `upstream_inference_cost` for BYOK [O] | Hosted service. Fee not stated on the page | API key only |
| LiteLLM gateway | 100+ providers behind one OpenAI-style endpoint [O] | Passes the provider's own feature through [not opened] | Records cost per request, per key, team, tag [O] | MIT. Python server, Docker | API key. Heavy for one developer |
| Mastra `@mastra/core` 1.86.0 | `provider/model` strings, keys from env [O] | Zod, JSON Schema, `response.object`. Some models fall back to a second structuring call [O] | Not documented on the structured-output page [O] | Apache-2.0, very active. An agent framework, more than we need | API key |
| LangChain.js `langchain` 1.6.8 | OpenAI, Anthropic, Gemini, xAI native [O] | `responseFormat` with provider or tool strategy [O] | Not documented on that page [O] | MIT, active. Large surface | API key |

Subscription logins. The Claude Code terms say developers building products should use API keys, and that third parties may not route requests through Pro or Max credentials for their users. Ordinary individual use of the unmodified CLI is allowed [O, Claude Code legal page]. The community AI SDK providers `ai-sdk-provider-claude-code` (4.4.1, MIT) and `ai-sdk-provider-codex-cli` (2.4.0, MIT) wrap the CLIs and use a login, with native schema support [O]. Neither page documents cost. The Claude one rides the Agent SDK, which that policy points at API keys. A single-owner repo is fine today. A shipped plugin is not.

Better option than the list: none found. The AI SDK is the TypeScript standard. The cheapest neutral road is plain HTTP to an OpenAI-compatible endpoint (OpenRouter, Ollama [O, blog dated 2024-12-06], OpenAI). The `json_schema` response format is the same on each.

### 2. Keep shelling out

| CLI | Schema | Budget cap | Cost and tokens | Auth |
|---|---|---|---|---|
| `claude -p` | `--json-schema`, validated, print mode [O] | `--max-budget-usd`, a client-side estimate that can pass the cap [O] | `total_cost_usd`, `structured_output` (what our code reads) | Login or key |
| `codex exec` | `--output-schema file` with `-o file` [O] | None documented [O] | `--json` gives JSONL turn events. Token fields not opened | Saved login by default. Docs say API keys suit automation and ChatGPT login is for trusted runners [O] |
| `gemini -p` | No schema flag in the CLI reference [O] | None documented [O] | `--output-format json` gives `response` and `stats` (token metrics). No cost [O] | Not documented on the pages opened |

Trade-offs against an SDK. CLIs reuse a login, so the cost is flat. A call is slower because a process starts each time, and the full agent loop is present even with tools off. Cost is an estimate or missing. A schema is a hint on Gemini. Windows is awkward: our code already hunts for `claude.exe` behind the `.cmd` shim. No page opened covers Windows for Codex or Gemini. An SDK call is one HTTP request, shows real tokens, and runs the same on Windows, but needs a paid key.

### 3. Run records

- The OTel GenAI conventions are still all "Development". Nothing is stable. They moved to a separate repository on 2026-06-12 (v1.42.0) and had no tagged release as of 2026-07-16 [S, a dev.to write-up, its facts match the "moved" banner on the official pages I opened]. No official cost attribute: cost is derived from tokens and model [S].
- Stable-enough names to copy: `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, and `invoke_agent`, `chat`, `execute_tool` as the span tree [S]. These names were renamed during 2026, so pin them in one mapping.
- Emitters today. Claude Code: metrics `claude_code.cost.usage` (USD) and `claude_code.token.usage`, log event `claude_code.api_request` with `model`, `cost_usd`, token counts, and beta traces `claude_code.llm_request`. Exporters are console and OTLP. No file exporter [O]. Gemini CLI: OTLP or an outfile, with `gen_ai.client.token.usage` and `gen_ai.request.model` partly in the standard names, other fields CLI-specific [O]. Codex: `otel.exporter`, `trace_exporter`, `metrics_exporter` keys with OTLP http or grpc. Event field names not found [O].
- Viewer. Langfuse self-hosting needs web, worker, Postgres, Redis, ClickHouse and S3 [O]. That is too much for one developer. Phoenix runs from a terminal or Docker [O, page thin on detail]. Neither is needed yet.

### 4. Eval harnesses

- promptfoo 0.126.0, MIT, TypeScript, active (2026-11-18). Has providers for the Claude Agent SDK (cost cap, subscription login with `apiKeyRequired: false`), Codex SDK, and a script `exec:` provider that treats stdout as the answer. Cost assertions fail when cost is unknown [O]. Windows on the pages opened: one note on network paths only. Best fit.
- Inspect AI: Python, runs Claude Code, Codex CLI and Gemini CLI in sandboxes through a bridge, examples use Docker [O]. Strong for whole-lane comparison, wrong language.
- Harbor: "any agent, any model, any task, any sandbox". Docker is the default sandbox, cloud sandboxes optional [O]. Terminal-Bench link, Windows and license not confirmed. Later, for whole lanes.
- SWE-bench harness: not opened.

Borrow: the matrix idea (cases by providers, same assertions) and cost assertions. Do not adopt a framework for 10 or so seeded cases.

## Recommendation

1. Add one small port in `packages/skill/src/drift`: `call(prompt, {model, schema, budgetUsd, timeoutMs}) -> {reply, costUsd, tokens, seconds, model, provider, error}`. This is already the shape of `callClaude`. The judge and the inference script depend on the port, not on `claude-cli.ts`.
2. Keep `claude-cli.ts` as one adapter. Add one adapter that does `fetch` to an OpenAI-compatible `/chat/completions` with `response_format: json_schema`, with the base URL and key from env. That reaches OpenRouter (Anthropic, OpenAI, Google), OpenAI and Ollama or LM Studio. Cost is `usage.cost` on OpenRouter, a price table in tuning data elsewhere, and 0 for local. No SDK import, so the ESLint rule needs no change. If provider quirks pile up, swap this adapter for the AI SDK `generateText` plus `Output.object`. That swap is a one-file change.
3. Compare judges with the existing `node tools/drift.mjs`. Add `--provider` and `--model`, run each seeded case 3 to 5 times per judge, and print accuracy, verdict flips, cost and seconds per judge. Same cases, same schema, same system prompt. Do the first run with one cloud model and one local one.
4. Write each run as a JSONL line using `gen_ai.*` names (`gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`) plus our own `ig.cost_usd`, `ig.verdict`, `ig.commit`, `ig.case`. An OTLP export can come later from the same record. No Langfuse yet.
5. Wrap this in promptfoo only if the matrix grows past what the script prints.

Why this and not the AI SDK first: the gap is a second adapter, not a framework. The AI SDK has no cost field, so we would still hand-write cost. Fetch costs about 40 lines. The CLI route stays for owner-login runs. It is the only way to use subscriptions, and Codex and Gemini give no budget cap, so they are weak as judges.

Other options for later: AI SDK (industry standard, pick if tools or streaming are needed), `codex exec --output-schema` adapter (cheap to add, no cost cap), LiteLLM (pick only if a team needs keys and budgets).

## Sources

- Claude Code CLI reference, https://code.claude.com/docs/en/cli-reference [O]
- Claude Code monitoring, https://code.claude.com/docs/en/monitoring-usage [O, first 100k of 183k characters]
- Claude Code legal and compliance, https://code.claude.com/docs/en/legal-and-compliance [O]
- Codex non-interactive mode, https://learn.chatgpt.com/docs/non-interactive-mode [O]. Codex config reference, https://learn.chatgpt.com/docs/config-file/config-reference [O, partial]
- Gemini CLI headless, CLI reference and telemetry docs, github.com/google-gemini/gemini-cli/docs/cli [O]
- AI SDK structured data, generateText reference, Anthropic provider (first 100k of 114k characters), AI Gateway, Claude Code and Codex community providers, under https://ai-sdk.dev [O]
- OpenRouter structured outputs and usage accounting, https://openrouter.ai/docs [O]
- LiteLLM gateway, https://docs.litellm.ai/docs/simple_proxy [O]. Mastra and LangChain.js structured-output pages [O]
- Ollama structured outputs, https://ollama.com/blog/structured-outputs (2024-12-06) [O]
- OTel GenAI: official pages show only the "moved" banner [O]. Status and names from https://dev.to/azena-ai/opentelemetrys-genai-semantic-conventions-are-not-stable-yet-heres-what-actually-shipped-in-2026-3mke (mid-July 2026) [O, secondary]
- Langfuse self-hosting [O]. Phoenix self-hosting [O, thin]
- promptfoo providers [O]. Inspect AI and agent bridge [O]. Harbor docs [O, thin]. npm registry versions [O]

## Not verified

- The OTel spec pages themselves (status, attribute names): only a secondary write-up read.
- `codex exec --json` token fields, and whether Codex reports cost. Gemini CLI auth and any schema enforcement.
- Whether `total_cost_usd` in `claude -p` on a subscription login is a real charge or only an estimate (the docs say client-side estimate).
- Gemini's OpenAI-compatible endpoint with `json_schema`, and LM Studio structured output.
- Windows behaviour of Codex, Gemini, promptfoo, Harbor and Inspect.
- OpenRouter fees and Anthropic models' schema behaviour through it.
- LiteLLM, Mastra and LangChain.js cost fields beyond the pages opened. SWE-bench harness. Terminal-Bench details.
- Whether the Claude Agent SDK wrapper on a personal login stays within the terms for a shipped product. Treat it as no.
