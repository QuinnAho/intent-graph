---
type: research
updated: 2026-11-29
by: research agent (sonnet)
---
# Driving coding agents from many vendors through one seam

Tags: [O] = page or source opened. [S] = search snippet only. Docs were read on 2026-11-29. Repo numbers come from the GitHub API on the same day. Doc pages carry no dates, so each source gets its read date.

## 1. Protocols and formats

| Item | Who supports it | Maturity | License |
|---|---|---|---|
| ACP (editor to agent, JSON-RPC 2.0) | Native flag: Gemini `--experimental-acp`, Copilot `--acp`, OpenCode `opencode acp`, Goose `goose acp`, Cursor hidden `agent acp`. Via adapter: Claude Code, Codex. Cline and OpenHands are on the registry list. Amp and Aider are not on it. [O] | Schema v1.35 released 2026-11-23. Claude's adapter says its v2 is "Preview" and "not frozen". Gemini flag is labelled experimental. [O] | Apache-2.0 |
| MCP | All the agents here read MCP config (Claude, Copilot, Cursor, Cline, Goose, OpenCode seen in docs). [O] | Stable in practice | Not read |
| A2A | No coding-agent CLI found that exposes it. [O] | Linux Foundation project, SDKs in 6 languages | Apache-2.0 |
| AGENTS.md | The agents.md page lists Codex, Gemini CLI, Copilot coding agent, Cursor, Amp, Aider, goose, opencode, Kilo and more. Claude Code is not in the list shown. [O] | Stewarded by the Agentic AI Foundation (Linux Foundation) | Page states none (MIT in repo metadata) |
| Agent Skills (`SKILL.md`) | Copilot CLI loads skills from `.github/`, `.agents/`, `.claude/`. Codex and Gemini have skills dirs (seen in Harbor adapters). [O] | Open format, made by Anthropic, many adopters | Not stated |
| Hooks | No shared format. Claude, Codex and Gemini each have their own. See section 4. [O] | Per vendor | Per vendor |

ACP has no usage or cost field in its overview. Methods are `initialize`, `session/new`, `session/prompt`, `session/request_permission`, `session/cancel`. [O]

## 2. Headless runs, one row per agent

| Agent | Non-interactive + JSON | Cap | Permission / sandbox | Cost or tokens | Resume | Providers |
|---|---|---|---|---|---|---|
| Claude Code | `claude -p --output-format json` or `stream-json --verbose`; `--json-schema` | `--max-turns N`, `--max-budget-usd X` | `--permission-mode default/acceptEdits/plan/auto/dontAsk/bypassPermissions`, `--allowedTools`, `--permission-prompts none`; `--bare` skips hooks | `total_cost_usd` in result (client estimate) | `--resume <id>`, `--continue`, `--fork-session` | Anthropic API, Bedrock, Vertex, Foundry. [O] |
| Codex CLI | `codex exec --json`; `--output-schema f`; `-o file` | None documented | Default read-only. `--sandbox workspace-write` or `danger-full-access`. `--full-auto` removed. `--approve-for-me`. Harbor uses `--dangerously-bypass-approvals-and-sandbox` | Tokens only (`turn.completed.usage`: input, cached, output, reasoning). No USD | `codex exec resume --last` or `<id>` | `--oss` with lmstudio or ollama, `-c` config. OpenAI otherwise. [O] |
| Gemini CLI | `gemini -p`, `--output-format json` or `stream-json` | `maxTurns` flag not documented. Exit code 53 = turn limit | `--approval-mode default/auto_edit/yolo/plan`, `--sandbox`. YOLO is ignored in an untrusted folder unless `GEMINI_CLI_TRUST_WORKSPACE=true` (Harbor comment) | `stats` in json; per-model tokens in the `result` event | `--resume latest` or index | Page shows Gemini models only. [O] |
| OpenCode | `opencode run --format json` | None documented | `--auto` approves all not explicitly denied; permission rules; `OPENCODE_PERMISSION` env | `opencode stats` command | `-c`, `-s <id>`, `--fork` | Any, `-m provider/model`. [O] |
| Cursor CLI (`agent`) | `-p --output-format json/stream-json` | None documented | `--force` / `--yolo`, `--sandbox enabled/disabled` | Not documented | `--resume [id]`, `--continue` | `--model` only. [O] |
| Copilot CLI | `-p`, `--output-format json` (JSONL), `-s` | `--max-autopilot-continues N` only | `--allow-tool`, `--deny-tool`, `--allow-all`, `--assisted-approval`, `--no-ask-user`; `-w` makes a worktree | Not documented | `--resume=ID`, `--continue`, `--session-id` | Bring your own key via `providers.json`. [O] |
| Goose | `goose run -t "..." --output-format json` | `--max-turns` (default 1000) | Not read | Not read | `-r`, `-n name` | `--provider`, `--model`. [O] |
| Aider | `--message "..."`. No JSON output documented. | None | `--yes` | Not documented | Not documented | Any via its docs. Last push 2026-05-22. [O] |
| Amp | `amp -x`, `--stream-json`. Approval need exits with status 1. | Not documented | Not read | Not documented (`--timings` only) | Not documented | Multi-model. [O] |
| Cline | `cline --json "task"` | `-t, --timeout <sec>` | `--auto-approve true/false` | Not documented | Not documented | `-P`, `-m`. [O] |
| OpenHands CLI | `--headless -t ... --json` | None | Always approve in headless | Not documented | Not documented | Not documented. Page says the CLI "is no longer actively maintained". [O] |

## 3. Open source orchestrators and adapter libraries

| Project | License | Drives | Borrow? | Alive (2026-11-29) |
|---|---|---|---|---|
| Vibe Kanban | Apache-2.0 | Claude, Codex, Gemini, Copilot, Amp, Cursor, OpenCode, Droid, Qwen | No. Rust and TS app. Company shut down 2026-04-10, "community maintained" since | 28.9k stars, push 2026-11-28, release 2026-11-15 [O] |
| Claude Squad | AGPL-3.0 | Claude, Codex, Gemini, Aider, OpenCode, Amp, via tmux | No. AGPL, tmux, Windows not mentioned | 8.9k, last release 2026-08-20 [O] |
| Emdash Classic | Apache-2.0 | Claude, Codex, Cursor, OpenCode, Amp, Devin, Qwen, Droid, Copilot | Idea only. Desktop app. Has Windows MSI | 6.3k, pushed 2026-11-29 [O] |
| Sculptor | MIT | Claude, Pi, any terminal agent | No. Research preview, no Windows build listed | 288, release 2026-11-16 [O] |
| Crystal | MIT | Claude | No | Last push 2026-02-26 [O] |
| acpx | MIT | 30 ACP launch profiles (Claude, Codex, Gemini, Cursor, Copilot, OpenCode, Goose, Kilo and more). `--format json` NDJSON events, `exec` one-shot, `flow run` | Yes, as an optional adapter. Pre-1.0. Windows and cost not mentioned | 3.5k, pushed 2026-11-27 [O] |
| Harbor | Apache-2.0 | About 50 "installed agent" adapters in Python, incl. Claude, Codex, Gemini, Copilot, Cursor, OpenCode, Goose, Cline, Aider, OpenHands. Built for evals in containers | Borrow the command lines and the token and cost parsing, not the code | 7.5k, release v0.27.0 2026-11-21 [O] |
| AgentAPI | MIT | Terminal-keystroke wrapper for 11 CLIs | No. Archived, deprecated | [O] |

Newer repos (Paradev, kander, groundcrew, kandev) came up in a topic search. Not read. Conductor was not checked.

## 4. The seam

One adapter, one call: `run(task) -> RunRecord`. The input is a worktree path, a prompt, a model, an effort hint, a wall-clock limit, a spend limit and a permission profile name. The output is exit code, final text, session id, tokens (input, cached, output), cost (USD or null) and the raw event log path. The adapter builds the argv, sets env, parses the vendor stream and returns that record. The JSONL run log, the gates and the held-out verifier stay outside the adapter, in IntentGraph code.

Three adapters cover the plan: Claude, Codex, Gemini. Each is about the size of its Harbor counterpart's command assembly. Harbor's Codex line is `codex exec --dangerously-bypass-approvals-and-sandbox --skip-git-repo-check --model M --json -- PROMPT`. Its Claude line is `claude --verbose --output-format=stream-json --print`. [O]

What an adapter cannot hide:

- **Cost.** Only Claude reports USD and can stop on a budget. Codex and Gemini report tokens. The harness needs its own price table and a wall-clock kill for them. Cost for those two is an estimate.
- **Permissions.** Claude uses rules and modes. Codex uses sandbox levels. Gemini uses approval modes plus folder trust. Copilot uses allow and deny patterns. Define 3 profiles (read-only, edit-in-worktree, full) and map each by hand. Test each map, since flags have moved (Codex `--full-auto` is gone).
- **Hooks.** Claude `SubagentStop` and `Stop` can hold a builder. Codex `Stop` with `block` gives a continuation prompt. Gemini `AfterAgent` can retry. Events and config files differ, and Codex hooks are not shown to run under `exec`. [O] Keep the gate in the harness, not in a hook.
- **Subagents.** Claude has them and logs them under `parent_tool_use_id`. Not verified for Codex or Gemini. A lane should be one agent per run.
- **Structured output.** Claude `--json-schema` and Codex `--output-schema` exist. Gemini has none seen. Make the verifier write a verdict file instead.
- **Config discovery.** Claude `-p` loads project hooks and MCP servers unless `--bare`. Pick one on purpose per lane.

## Recommendation

1. Write a native adapter per CLI, three first: Claude, Codex, Gemini. Keep the RunRecord small and the vendor event log as a file.
2. Do not adopt an orchestrator. The one with the most reach is shutting down, and the others add a UI that the graph replaces. The worktree step is plain `git worktree`.
3. Treat ACP as a later fourth adapter through acpx, for the long tail (OpenCode, Goose, Cursor). Reason: ACP has no cost field, two adapters sit in the middle for Claude and Codex, and acpx is pre-1.0.

Reasons: the loop needs cost, caps and exit codes, and only the native CLIs give them. The three native flag sets are documented and each is one short command. Harbor shows a working version of all three.

This needs a new ADR, since ADR 0029 says Claude only. Decide whether to add `AGENTS.md` back as a pointer to the existing project file, since 0029 removed it.

## Sources (read 2026-11-29)

- Claude Code docs: code.claude.com/docs/en/headless, /cli-reference
- Codex docs: learn.chatgpt.com/docs/non-interactive-mode, /developer-commands, /hooks
- Gemini CLI repo docs: cli/headless.md, cli/cli-reference.md, hooks/index.md
- Copilot CLI reference (github/docs repo, cli-command-reference.md); OpenCode docs source (v1/content/cli.mdx)
- Cursor, Goose, Cline and OpenHands docs pages for their CLI flags
- agentclientprotocol.com (agents list, protocol overview); claude-agent-acp and codex-acp repos
- agents.md, agentskills.io, a2aproject/A2A
- Repos: acpx, harbor (src/harbor/agents/installed/), vibe-kanban and its shutdown post (2026-04-10), claude-squad, emdash, sculptor, agentapi
- GitHub REST API repo metadata, 2026-11-29

## Not verified

- MCP's current spec version and license text.
- Amp: thread resume, permission flags, usage report. Aider: cost flags and JSON. Cline and Goose resume and cost. Kilo CLI flags.
- Whether Codex and Gemini have subagents, and whether Codex hooks fire under `exec`.
- Windows behavior of every CLI. Only Emdash (MSI) and Copilot's case-insensitive path rule were seen. Harbor's adapters assume a POSIX shell.
- Claude Code's AGENTS.md support. It was absent from the agents.md list.
- Codex and Gemini max-turn settings (Gemini exits 53 on a turn limit, but the flag was not found).
- Whether the Anthropic subscription may back a third-party harness. API keys are the safe path.
- Conductor, and the newer repos named above. Star counts for them are unchecked.
- Real runs. No CLI was installed or executed, so every flag is from docs or source, not from a run.
