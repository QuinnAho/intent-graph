---
type: approaches
updated: 2026-12-07
by: the orchestrator, from three research passes the same day
---
# From the wedge to a graph-first IDE

The owner on 2026-12-07, paraphrased: this is going to turn into the next generation's IDE. Big ideas need creative thinking and deep research, we need a system to build it out effectively, and things have to run fast. Think about how to harness this, how to outline the code, and what open source to fork from.

This note is the thinking and a recommendation. Nothing here is built or decided. It widens [[0029-slim-to-the-wedge]], so the pick becomes a new ADR.

## The product in one sentence

An IDE for the age of agents: you work on a living graph of what the software must do and why, agents write the code underneath, and every intent carries its own proof that the code still does it.

## Why this is the next IDE and not another one

- In today's IDE the text file is the truth and a person writes it. The 2026 wave (agent windows, command centres, spec files) puts agents in the middle but keeps code as the truth. Their specs are long linear documents, and the write-ups agree on what fails: the spec goes stale.
- When agents write most of the code, a person's work is to decide and to verify. So the main view should be what a person decides on (intents, constraints, decisions), and the tool's job is to prove the code still matches.
- Three things nobody ships together, as of this research: a spec you edit as a graph, obligations tied to checks that really run (some of them held back from the agent that builds), and an intent-level drift check. Papers found this month report that agents pass the tests they can see and fail held-back ones, which is the case for our verifier.
- A handful of early projects draw a spec as a graph. None was found with the checks and the drift check.

## Question 1: how to harness this

Two meanings, one answer: **the way we build it is the product.**

Today a hand-run loop builds this repo: a board, a note per lane, a fresh agent in a worktree, a scripted gate, a second agent with checks the builder never saw, frames for the owner, a merge. Each piece is a thing the product already has a name for:

| By hand today | In the product |
|---|---|
| The board | The graph, filtered by state |
| A lane note | An intent with its obligations |
| The gate | Checks tied to intents |
| Held-back checks | Obligations the building agent cannot see |
| The verifier | An independent judge |
| Frames | Evidence on the node |
| The run log | Who works on what, on the graph (lane 14 draws it) |

So the build system is not a second project. Each step that moves from the orchestrator's hands into the product makes the next lane cheaper. The goal to aim at: the day the board file is retired because this repo's own graph runs its lanes.

What the harness stands on:

| Part | Stand on | Why |
|---|---|---|
| Driving an agent | Agent Client Protocol (Apache-2.0) | One wire for many agents. Found today: protocol version 1 is stable, official SDKs, about 55 agents listed, adapters for Claude and Codex. It has no cost field and nothing for boards, worktrees or gates. |
| Giving an agent the graph | Model Context Protocol | Tools and context: ask for an intent, its obligations, its code. |
| Board, worktrees, gate, verifier, run record | Our own code | Nobody ships a gate plus a held-back verifier before merge. The open orchestrators found are sunsetting, deprecated, archived, AGPL or a preview. |

The research of 2026-11-29 called ACP pre-1.0 with preview adapters, and today's pass calls it stable. A one-day spike settles it: run one real lane through ACP with two different agents and compare with the command-line adapter.

The build loop itself has to get fast. A lane today is about 20 minutes of building and 40 or more of gate, verifier and notes. From the research and our own logs:

1. Timing asserts that fail under load force the scripts to run one after the other. Measure inside the page instead, then run the scripts side by side.
2. Pick the end-to-end scripts by what a change touched, the way large teams now select tests.
3. Warm worktrees: link `node_modules` instead of installing, and reuse a build when its inputs did not change.
4. Gate and verifier at the same time, since both only read.
5. One script that dispatches, gates, verifies and queues the merge, in place of the orchestrator's hands. That script is the agent port of [[2026-11-29 Harness - Approaches]].

## Question 2: how to outline the code

Four rules, then the layers.

- **The file is the API.** `/spec` markdown stays the open, durable format. Git and any agent can read it.
- **A core with no window.** The core never imports a view, and a view never reads a file. They talk over one typed protocol.
- **Changes, not snapshots.** A file changes, the core recomputes what depends on it, and sends what changed by id. The view applies it by id. This is the speed fix and the architecture at once.
- **Budgets are tests.** 100 ms from a click to a response under the pointer, 1 s to settled. A check in the gate fails when a budget breaks.

| Layer | Holds | Today |
|---|---|---|
| `spec` | The format: schemas, read, write, validate | `packages/shared`, parts of `packages/skill` |
| `core` | Watch, project into SQLite, index code to stable symbol ids, anchors, obligations, drift, the change feed | `packages/skill` (live, infer, drift) |
| `protocol` | Queries, commands and the change feed as one contract, also offered as MCP tools | Ad hoc JSON between server and page |
| `harness` | The agent port, worktrees, gates, the verifier, run records, budgets | By hand, plus the model port |
| `view` | The graph: a store keyed by id, the nodes, levels of detail | `packages/webview` |
| `shells` | Thin hosts: the editor extension, a browser page, a Claude Code plugin, later a window of our own | `packages/extension`, the dev server |

This is a move by seams, one layer at a time, never a rewrite. TypeScript stays. A native core would not help today: the measured 0.8 s of a click is the page drawing every node again, the layout is 15 ms. The protocol keeps the door open for a native indexer when a repo is large enough to need one.

## Question 3: what to fork

**Fork nothing now. Depend on a few things, borrow ideas from many.** A fork is a second product to maintain.

| Verdict | What | Why |
|---|---|---|
| Depend on | React Flow 13 (MIT) | Released 2026-11-16 as a speed release: split stores and per-node subscriptions. Breaking changes, no published numbers, so measure. |
| Depend on | ELK for the first layout, our own arithmetic after it | Both in place. ELK's interactive mode is worth one test. |
| Depend on | tree-sitter or the TypeScript compiler for symbols, SCIP-style ids mapped to ids of our own | Path-and-name ids break on a rename, ours must not. |
| Depend on | The ACP and MCP SDKs | See question 1. |
| Depend on | The VS Code extension API as the first shell | One extension runs in VS Code and in the funded forks, which are VS Code compatible and install from Open VSX. Staying an extension ships into all of them at once. |
| Borrow | Kanban-over-worktrees tools | A card is a worktree, diff comments go back to the agent, linked `node_modules`. |
| Borrow | Spec toolkits (Spec Kit, OpenSpec, Kiro) | A change as a folder that archives into the spec, tasks that trace to requirement numbers, a converge step. |
| Borrow | Canvas node editors | One canvas layer for far zoom, DOM cards near. |
| Escape route | Eclipse Theia (EPL-2.0) | The one way to own the window without a fork, if the extension API blocks a graph-first layout. |
| Skip | A fork of VS Code | Monthly upstream merges, Microsoft's own extensions refuse forks, and a funded open fork was archived in June 2026. Only large companies keep one alive. |
| Skip | A fork of Zed | GPL, Rust, and no way for an extension to draw a custom view. |
| Skip | tldraw, AGPL orchestrators, sync engines, a Rust core | Licence, licence, built for many users, and not where our time goes. |

## A road, each step with its own go

1. **Finish the three experience lanes** (19, 21, 20). Already go.
2. **Fast.** Profile a click, move to React Flow 13, keep unchanged nodes the same object, send changes by id, cheap code nodes when zoomed out. A budget check joins the gate. Best done before lane 20 so the dock is built once.
3. **A fast loop.** Steps 1 to 4 of the list above. Target: a gate under 5 minutes.
4. **The tool builds itself.** The ACP spike, the agent port, one run record, run a lane from the graph. Needs call 3 (anchors) first.
5. **Out of the panel.** Publish for the forks through Open VSX. Theia only if the panel becomes the limit.

## Calls for the owner

1. **The road:** by layers with the extension first (recommended), fork an editor now, or a window of our own now.
2. **The sentence:** keep, or change words.
3. **Speed before the dock?** Yes (recommended) or the dock first.
4. **The ACP spike:** one day, yes or later.

## Sources and limits

Full notes with a link per claim are kept outside the repo with the run records of 2026-12-07 (shells, harness, speed). Main sources: the Void, Zed, Positron and Theia project pages, the VS Code webview guide, the ACP repository and agents list, the MCP post of 2026-07-28, the React Flow release notes of 2026-11-16 and its performance page, the ELK documentation, and write-ups on spec-driven tools.

Not confirmed: speed numbers for React Flow 13, team sizes and licences of the closed forks, what building on Theia costs, release dates of several tools, the bodies of the held-back-test papers. Many items came from search summaries and are marked so in the full notes.
