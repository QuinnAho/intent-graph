---
type: approaches
updated: 2026-11-29
by: the orchestrator, from two research notes the same day
---
# An end-to-end harness that is not tied to one provider

The owner on 2026-11-29, paraphrased: research how to turn this into an end-to-end harness, without being tied to one provider forever.

Read as: the loop that runs by hand today (pick an intent, send it to an agent in a worktree, gate it, verify it with checks the builder never saw, log the run, show who works on what) becomes something IntentGraph runs, and any agent or model can sit in it. Today [[0029-slim-to-the-wedge]] says Claude only.

Research behind this: [[2026-11-29 Harness - Agent Layer]] and [[2026-11-29 Harness - Model Layer]].

## What is already neutral

- The spec: plain markdown under `/spec`.
- The gates: `tools/verify.mjs` and the end-to-end scripts are plain node.
- The run log: JSONL, and the live server already reads it and the git worktrees (lane 14).
- The worktrees: plain `git worktree`.

## What is tied to Claude

- The drift judge and the inference script call `claude -p` (`packages/skill/src/drift/claude-cli.ts`).
- Every agent is a Claude Code subagent, and the rules live in `.claude/` skills, agents and hooks.
- ADR 0029 points 6 and 8: ship as a Claude Code plugin, Claude only.

## Facts that shape the choice

- Only Claude reports cost in dollars and stops on a budget. Codex and Gemini report tokens only, so a neutral harness needs its own price table and a wall-clock kill.
- No library gives cost for every provider. The Vercel AI SDK reports tokens only. OpenRouter returns cost.
- A subscription login works only through the vendor's own CLI. A shipped product should use API keys (Anthropic's terms say so for its login).
- Gemini CLI has no schema flag. Codex and Claude do.
- Permissions, hooks and subagents differ per vendor and no adapter hides them. The gate has to live in the harness, not in a hook.
- The biggest open source orchestrator (Vibe Kanban) lost its company in April 2026. Claude Squad is AGPL. None fits as a base.
- ACP (Agent Client Protocol) reaches many agents through one protocol, but has no cost field and its Claude and Codex adapters are previews.

## Options

| | What | Cost | Read |
|---|---|---|---|
| A | Stay Claude only | nothing now | Simple. Lock-in grows with every lane that leans on Claude Code features. |
| **B** | **Two small seams, Claude stays the default** | 3 to 4 lanes, spread out | **Recommended.** A model port for the judge and inference, an agent port for lanes, one run record. Each new provider is one adapter file. |
| C | Adopt an orchestrator and feed it tasks | an install and a second UI | Skip. The candidates are dying, AGPL or desktop apps that duplicate the graph. |
| D | ACP first, through acpx | one adapter for many agents | Later, as a fourth adapter for the long tail. No cost field, pre-1.0. |
| E | A framework (AI SDK, Mastra, LangChain) for model calls | a dependency | Not yet. The AI SDK is the swap if provider quirks pile up, a one-file change behind the port. |

## Option B in steps

Each step is a lane with its own go.

1. **Model port.** `call(prompt, {model, schema, budget, timeout}) -> {reply, cost, tokens, seconds, provider, error}`. The Claude CLI stays as one adapter. A second adapter does plain `fetch` to any OpenAI-compatible endpoint (OpenRouter, OpenAI, Ollama, LM Studio). No SDK, so the lint rule stays. `node tools/drift.mjs --provider X` runs the seeded cases 3 to 5 times per judge and prints accuracy, flips, cost and time. This proves neutrality on the part we built.
2. **One run record.** Every run, by any agent, is one JSONL line with OpenTelemetry GenAI names (`gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`) plus our own (`ig.cost_usd`, `ig.verdict`, `ig.commit`). Lane 14 draws it whoever the agent was.
3. **Agent port.** `run(task) -> RunRecord`: a worktree, a prompt, a model, a time and spend limit, and one of three permission profiles (read-only, edit in worktree, full). Claude first, then Codex. Command lines borrowed from Harbor (Apache-2.0), not its code. The gates and the held-out verifier stay outside the adapter.
4. **Run from the graph.** A lane starts from an intent on the canvas with a spending cap, and its run shows on the graph while it works.

Also: an `AGENTS.md` that points to the project rules, so other agents read them. ADR 0029 removed it with the Codex mirror.

## Calls for the owner

1. **The road:** B (recommended), A or D.
2. **The second provider to try first:** an OpenRouter key (pay per call, reaches every vendor, returns cost), Ollama on this machine (free, an install, slower), or Codex CLI (a ChatGPT login, no budget cap).
3. **How far the harness goes:** IntentGraph starts the agents itself (steps 3 and 4), or it only records and shows what agents started elsewhere do (steps 1 and 2).

A yes on B needs a new ADR that supersedes point 8 of ADR 0029. Nothing is built before the pick.

## Not verified

- No other CLI was installed or run. Every Codex and Gemini flag is from docs or source.
- Windows behaviour of Codex, Gemini, Harbor and promptfoo.
- The OpenTelemetry GenAI pages themselves. The names come from a second-hand write-up and are still "Development".
- Whether a harness may launch the owner's own logged-in CLI once it ships to others. Treat it as no: API keys for anything shipped.
