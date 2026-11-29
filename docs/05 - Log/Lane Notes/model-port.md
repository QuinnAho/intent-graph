---
lane: model-port
branch: model-port
worktree: .wt/model-port
status: merged into day-2 on 2026-11-29
go: owner, 2026-11-29 (option B of the harness note)
---
# Harness step 1: a model port

## The ask

The owner, paraphrased: turn this into an end-to-end harness that is not tied to one provider forever. On 2026-11-29 the owner picked option B of [[2026-11-29 Harness - Approaches]], recorded in [[0033-a-harness-not-tied-to-one-provider]]. This lane is step 1: the judge and the inference go through one model port, the Claude CLI stays the default adapter, and a second adapter speaks to any OpenAI-compatible endpoint. Read ADR 0033 and the model layer note ([[2026-11-29 Harness - Model Layer]]) first.

## What exists (read these, not the whole tree)

Paths under `S/` are `packages/skill/src/`.

- `S/drift/claude-cli.ts`: `callClaude(prompt, opts)` spawns `claude -p` in an empty temp folder and returns `ClaudeCallResult` (`reply`, `costUsd`, `seconds`, `model`, `error`). `judgeArgs()` builds the argv and is pinned by tests in `packages/skill/tests/drift-judge.test.ts` and `drift-fixes.test.ts`.
- The seams are already there: `JudgeFn` in `S/drift/run.ts:18` and `InferCall` in `S/infer/run.ts:15` both return a `ClaudeCallResult`. The real calls are built in `realJudge()` in `S/drift/cli.ts` and `realCall()` in `S/infer/cli.ts`. Tests pass their own function in.
- Arguments: `parseDriftArgs()` in `S/drift/cli.ts`, `parseInferArgs()` in `S/infer/cli.ts`. Numbers: `DRIFT_TUNING` in `S/drift/tuning.ts`, `INFER_TUNING` beside the inference code.
- Cost is summed as a number in both runs (`S/drift/run.ts` around lines 165 to 231, `S/infer/run.ts` around 183 to 237), and the drift run stops once `runBudgetUsd` is passed.
- The live server must not import the drift or inference code: `tools/e2e-drift-marks.mjs` and `tools/e2e-inferred.mjs` check that no file under `S/live` imports from `../drift/` or `../infer/`. Keep every new file under `S/drift/` so those checks still cover it.
- The lint rule `intentgraph/agent-runner-only` forbids importing the model calls of the `ai` package outside `S/agent-runner`. Plain `fetch` imports nothing, so the rule stays as it is.

## Scope

1. **The port.** One type for a model call and its result, used by the judge and the inference. The result keeps today's fields and adds `provider`, `tokens` (`input`, `output`, each a number or null) and `costSource`: `reported`, `estimated`, `free` or `unknown`. Rename `ClaudeCallResult` to a neutral name and update its users.
2. **The Claude adapter** is `claude-cli.ts` as it is. With no provider named, the argv sent to `claude` is byte for byte what it is today, for both the judge and the inference.
3. **An OpenAI-compatible adapter**, new, with plain `fetch` to `<baseUrl>/chat/completions`: the system prompt and the prompt as two messages, the model, `response_format` of type `json_schema` with the same schema the Claude call gets, and a `max_tokens` from tuning. The reply is the parsed JSON of the first choice's content. A timeout through `AbortController`. An `Authorization: Bearer` header only when the provider names a key variable and it is set.
4. **Providers as tuning data**, not code: `claude` (the default), `openrouter` (`https://openrouter.ai/api/v1`, key in `OPENROUTER_API_KEY`, asks for cost in the usage report), `openai` (`https://api.openai.com/v1`, key in `OPENAI_API_KEY`), `ollama` (`http://localhost:11434/v1`, no key, free), `lmstudio` (`http://localhost:1234/v1`, no key, free). Each names a default judge model and inference model. `--base-url` overrides the address of any compatible provider.
5. **Cost.** `usage.cost` when the reply has it (`reported`). Else a price table in tuning data, dollars per million input and output tokens per model (`estimated`). A provider marked free gives 0 (`free`). Else `unknown`. A cost that is unknown is never printed as `$0`: the line says "cost unknown", and the run's totals count those calls. The drift run budget still stops on known cost, and with unknown cost it also stops after a call cap from tuning (40).
6. **The key never leaves the environment.** It is not in a result, an error, a log line or a report. An error from the endpoint is cut to 300 characters with the key removed if it ever appears.
7. **Flags.** `node tools/drift.mjs --provider <name> --model <id> --base-url <url> --repeat <n>`, and `node tools/infer.mjs --provider <name> --model <id> --base-url <url>`. `--repeat` is for the seeded cases only: each case is judged n times, and the summary adds, per case, the verdicts and whether they flipped, and in total accuracy, flips, cost (or unknown) and seconds, with the provider and model named in the line. An unknown provider, or a provider whose key variable is not set, fails before any call with a clear line and exit 1.
8. **Reports only gain fields.** The drift and inference reports keep every field they have. Each judged row also gets `provider` and the tokens. The live server and the page read these reports.

## Files the builder may touch

- `packages/skill/src/drift/**`
- `packages/skill/src/infer/cli.ts`, `packages/skill/src/infer/run.ts` and the inference tuning file
- `packages/skill/tests/**`
- `tools/drift.mjs` and `tools/infer.mjs`, only for usage text if it lives there
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `eslint.config.mjs`, any `package.json` or the lock file, `tools/e2e-*.mjs` (another lane works there), `packages/webview/**`, `packages/skill/src/live/**` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is above the base's 624.
2. Tests run the new adapter against a fake OpenAI-compatible server started inside the test (node `http` on port 0): a good reply, a reply with `usage.cost`, one without, a model with a price and one without, a free provider, HTTP 401, 429 and 500, a reply whose content is not JSON, a reply missing a required field, and a server that never answers. Each asserts the result fields and that a unique marker set as the key appears nowhere in the result or the error.
3. A test runs `driftMain` on the seeded cases with `--provider openai --base-url <fake server> --repeat 3` and a fake that flips one case. It asserts the summary line: the provider and model, the flip count of 1, and the accuracy.
4. A test pins that with no provider the argv for `claude` is unchanged for the judge and for the inference.
5. A new test file runs five times in a row green.
6. No new dependency. The lint rule unchanged. No paid model call by the builder: everything runs against fakes.

## Not in this lane

- The run record with OpenTelemetry names (step 2), the agent port (step 3), running from the graph (step 4).
- Choosing the second provider and any live run against it. That waits for the owner (call 12 on the [[Board]]).
- A Codex or Gemini CLI adapter for the judge. Later, if the owner wants a login-based second judge.

## Stop clause

Stop and report after 90 minutes, or if the gate cannot be made green in two tries. Stop if the report shapes cannot stay additive, or if keeping the Claude argv unchanged needs a change to the Claude call itself. If time runs short, finish and commit whole steps in the order 1, 2, 3, 6, 5, 4, 7, 8 and list what is left.

## Reuse record

Looked at before the start, the builder adds what it finds:

- OpenAI-compatible `chat/completions` with `response_format` `json_schema`: adopt the request shape. It is the same for OpenRouter, OpenAI, Ollama and LM Studio.
- OpenRouter usage accounting (`usage.cost`): adopt.
- Vercel AI SDK (Apache-2.0): skip for now. It reports tokens but no cost, and it is a dependency. Swapping it in later is one adapter file.
- promptfoo (MIT): skip for now. Ten seeded cases do not need a framework. Borrow its idea of the same cases across providers with the same assertions.
- Harbor (Apache-2.0): not for this lane. Its command lines are for the agent port.

Added by the builder:

- Node's own `fetch`, `http` and `AbortController`: adopt. No dependency, and the fake server in the tests is node `http` on port 0.
- OpenRouter `provider.require_parameters` request field: adopt, from the research note, so a route that ignores the schema is not chosen.

## Builder notes

New files, all under `packages/skill/src/drift/`: `port.ts` (types and pure cost, budget and key rules), `providers.ts` (provider and price data, `resolveProvider`), `openai-compat.ts` (the adapter), `call-model.ts` (picks the adapter), `repeat.ts` (flips and accuracy). `ClaudeCallResult` is now `ModelCallResult` in `port.ts`, and `claude-cli.ts` keeps `judgeArgs` untouched.

- Reports only gain fields. Judged rows get `provider`, `input_tokens`, `output_tokens` and `cost_source` (null on hash, budget and missing rows). Totals get `unknown_cost_calls` and `model_calls` (drift), `unknown_cost_calls` (inference). Folder rows get the same four row fields. Cases reports get `provider`, `model`, `unknown_cost_calls`, and `repeat` when `--repeat` is above 1.
- The shared row schema in `packages/shared` was not touched, so a reader that parses with it drops the new row fields. Add them there when the page should show them.
- `cost_usd` stays a number and is 0 when `cost_source` is `unknown`. Every printed line goes through `costText`, which says "cost unknown", never `$0`.
- Call cap: `unknownCostCallCap` (40) in both tuning files. It applies once any call had an unknown cost. The inference uses it too.
- An errored call from a paid provider is counted as unknown cost, since nothing says it was free.
- `--repeat` accuracy counts a judgment as right only when the verdict equals what the case expects, so `unclear` is a miss.
- The adapter sends `connection: close`. Without it a reused socket that the server had already closed gave "fetch failed" on a slow run.
- Default model ids and the one price in `providers.ts` are starting points. No run has checked them. `strict` is not set on the schema, because no provider has been tried with it.
- `--model` also changes the inference cache key (it already held the model).

## Results

- Built at `cc10db7`. The builder stalled near the end, and the orchestrator finished and committed it: `PASS all`, 656 tests, `model-port.test.ts` 5 of 5.
- A fresh verifier (sonnet, medium) ran 15 held-back checks against fakes, with no paid call: 14 pass. The default argv for `claude` is byte for byte the base's, for the judge and the inference. The key appears nowhere in output or files, also when the endpoint echoes it back. Unknown cost never prints as `$0`. `--repeat 3` with one flipped case reports 26 of 27 and 1 flip. The call cap stops at 40 with unknown cost. The same summary line from PowerShell and Git Bash.
- The one fail: a bad `--provider`, or a provider whose key is not set, still wrote `report.json` and `latest.json`. That came from `tools/drift.mjs`, the same on the base. It mattered beyond the check: the live page reads `latest.json`, so a typo in a flag wiped its drift marks.
- Fix round (`63cd89f`): `tools/drift.mjs` writes nothing when there is no report, the way `tools/infer.mjs` already did. Both bad cases now exit 1 with a clear line and write 0 files. A free provider's line says "free" in place of `$0.0000`. One new test.
- Live, the default with no flags (`node tools/drift.mjs`): `PASS drift`, caught 4 of 4 breaking, 0 of 5 harmless flagged, 7 judged pairs, $0.0033.
- Merged `day-2` into the lane (`79fff45`): `PASS all`, 657 tests.

Left open:

- A provider that never answers costs the full timeout on every call: 120 s each, 873 s for the 7 seeded calls. A run could stop after a few timeouts in a row.
- The default model ids and the one price in `providers.ts` are still unchecked against a real endpoint. That waits for the owner's pick of a second provider.

## Orchestrator's check

Outside the builder's file list: `tools/drift.mjs` (the write guard) and `tools/infer.mjs` (usage comment only), both in the fix round.
