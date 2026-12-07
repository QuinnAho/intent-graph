# ADR 0034 — A graph-first IDE on things that last

## Status

Proposed on 2026-12-07. It waits for the owner's yes and may still change until then. If accepted it widens ADR 0029 (the wedge stays the core, the aim grows), sharpens point 3 of ADR 0033 (the agent port) and takes the VS Code extension off the parked list. Nothing in it is built.

## Context

The owner on 2026-12-07, paraphrased: this grows into the next generation's IDE, it needs a system that builds it well, and it has to be fast. Protocols such as MCP will fade, and code and files are the lasting interface for agents. Open models that run on a person's own machine will dominate in time, so the tool supports every harness and leans on things that last. An agent protocol may do for now, finer control may be needed, and an open harness could be what orchestrates. Seeing what an agent does and why matters most. The tool should feel like a 3D editor: a viewport with panels around it.

Six research passes that day are summed up in [[2026-12-07 Next IDE - Approaches]]. What they found, in short:

- Nobody ships a spec edited as a graph together with obligations tied to real checks and an intent-level drift check. Spec tools write long linear documents, and their known failure is the stale spec.
- A fork of an editor is a second product. A funded open fork of VS Code was archived in 2026. One extension runs in VS Code and in the large forks at once.
- The agent-era conventions that spread widest are plain files (`AGENTS.md`, skills as folders). MCP is not fading by the numbers found, and agents do well writing code against an API. Neither side is settled.
- One open model was found that drives a coding agent on a single machine. The gap to closed models is not measured on equal terms.
- Of the open harnesses read, one gives a hook on every tool call, prompt and model request, and another the clearest JSON event stream. No open orchestrator has a gate and a held-back verifier.
- A click takes 0.8 s today because the page draws every node again. The layout takes 15 ms.
- Game engine editors share one skeleton: a viewport, an outliner, details, a content browser, an output log and a toolbar with Play.

## Decision

1. **The aim.** An IDE for the age of agents: a person works on a living graph of what the software must do and why, agents write the code underneath, and every intent carries its own proof that the code still does it. The two things of ADR 0029 that nobody ships stay the part only we build.
2. **Things that last are the foundation.** Files (the `/spec` markdown, `AGENTS.md`, skills), git (worktrees and branches), a command with an exit code (the gate) and lines of JSON (run records and events). Every surface an agent uses is first a file or a command with JSON output. A protocol is an adapter over those, never the only way in. This holds for MCP and for an editor-to-agent protocol alike.
3. **No fork.** The page stays a web app in thin shells. The editor extension is the first shell. A framework that gives a window of our own without a fork is the way out if a panel becomes the limit.
4. **Any harness.** The agent port of ADR 0033 stays ours and small: a task is a worktree, a prompt file and a command, and a run is a record. Adapters come in this order: an open harness, for the depth of what it lets us see and steer, then a JSON event stream, Claude Code as today, and an agent protocol as one more. Claude stays the default until another adapter passes the same lanes. No harness becomes the foundation.
5. **Any model.** Open models are first-class through the OpenAI-compatible adapter of the model port. What a local model can do is measured against our own gate and printed, never assumed. Context is built per intent, small and exact, so a small model can use it.
6. **Insight first.** Every run writes one event log, lines of JSON with our own fields and shared names where a standard has them. The graph draws it: which agent, on which intent, doing what, and why.
7. **Layers by seams.** The spec format, a core with no window, one protocol, the harness, the view, and thin shells. The core sends what changed by id, never a whole graph. The move is one layer at a time, never a rewrite.
8. **Budgets are checks.** 100 ms from a click to a response under the pointer and 1 s to a settled page, held by a check in the gate.
9. **The layout of a game editor.** The graph is the viewport. Around it: an outliner, details, a content browser, an output log and a toolbar that runs agents and the gate. A selection fills the details, F frames it, and layouts are saved by name.
10. **A proof has to be able to fail.** Research of 2026 shows agents passing the tests they can see and failing hidden ones, and "verified" results that were bound to nothing. So an intent shows the checks its builder could see and the held-back ones apart, each check is audited by breaking the behaviour on purpose, and the spec and the held-back checks stay owned by a person. Agents propose.
11. **A cheap path for a small change.** A fix that changes no intent needs no new node and no ceremony. The graph is where a person decides, not a form to fill in.

## Consequences

- Each point is built by lanes that each need their own go. This ADR starts no work.
- The speed lane comes first: React Flow 13, unchanged nodes stay the same object, changes by id, a budget check.
- The docked details panel of lane 20 is the first panel of the layout. An outliner and an output log follow, in the page and as native views of the editor extension.
- Graph queries and checks become one command-line tool with JSON output. A small MCP server, if wanted, wraps it.
- The parked scaffolds in `packages/skill/src` (orchestrator, agent-runner, retrieval) are deleted when the harness layer starts. The lint rule on model-call imports moves with the model port.
- One open harness and one local model are each tried on a real lane before anything depends on them.
- On acceptance the direction line in `CLAUDE.md` and the start note are updated, and the parked list loses the extension.
