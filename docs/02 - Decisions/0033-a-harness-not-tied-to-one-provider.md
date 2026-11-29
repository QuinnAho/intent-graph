# ADR 0033 — A harness not tied to one provider

## Status

Accepted. Decided by the owner on 2026-11-29. Supersedes point 8 of ADR 0029 ("Claude only"). The rest of ADR 0029 stands.

## Context

The owner wants IntentGraph to grow into an end-to-end harness: an intent goes to an agent in its own worktree, scripted gates and a fresh verifier check the work, every run is logged, and the graph shows who works on what. The owner does not want it tied to one provider forever.

Research on 2026-11-29 ([[2026-11-29 Harness - Approaches]], with the agent layer and model layer notes beside it) found:

- The spec, the gates, the run log and the worktrees are already neutral. The drift judge, the inference script and every agent are tied to Claude.
- Only Claude reports cost in dollars and stops on a budget. Codex and Gemini report tokens only.
- No model library reports cost for every provider. Plain HTTP to an OpenAI-compatible endpoint reaches OpenRouter, OpenAI, Ollama and LM Studio with the same request.
- No open source orchestrator fits as a base. Agent protocols (ACP) have no cost field yet.

The owner picked option B of that note: two small seams, Claude stays the default.

## Decision

1. **A model port.** The judge and the inference call one function: a prompt, a model, a schema, a budget and a timeout in, a reply, cost, tokens, seconds and the provider out. The Claude CLI is one adapter. A second adapter speaks to any OpenAI-compatible endpoint with plain `fetch`, so no model SDK comes in and the lint rule stays as it is.
2. **One run record.** Every run, whoever made it, is one JSONL line. Shared fields use the OpenTelemetry GenAI names (`gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`). Our own fields carry an `ig.` prefix.
3. **An agent port**, later: `run(task)` returns a run record. One adapter per agent CLI, Claude first. Command lines may be borrowed from Harbor (Apache-2.0), not its code. The gates and the held-out verifier stay outside every adapter.
4. **Cost is never shown as zero when it is unknown.** A provider that reports cost is read. Otherwise a price table in tuning data gives an estimate, marked as one. A local model costs zero. Anything else says "cost unknown".
5. **Keys come from the environment only**, never from a file in the repo, a report or a log line. A subscription login is used only through the vendor's own CLI.
6. **Claude stays the default.** Every step keeps today's behaviour when no other provider is named.

Still open for the owner: which second provider to try first, and whether IntentGraph starts agents itself or only shows agents started elsewhere. Points 3 and the "run from the graph" step wait for that.

## Consequences

- The parked AgentRunner of ADR 0004 stays parked. The model port is a small function, not that runner.
- Each new provider is one adapter file, proven by tests against a fake endpoint before any paid call.
- `node tools/drift.mjs` becomes the way to compare judges: the same seeded cases, several runs per judge, accuracy, flips, cost and time side by side.
- An `AGENTS.md` that points to the project rules may come back, so other agents read them. ADR 0029 removed the old one with the Codex mirror.
