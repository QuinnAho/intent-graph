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

The owner answered the list with one yes the same night, and added a steer. The rest of this note is that steer, checked against two more research passes.

## The owner's steer

Paraphrased: protocols such as MCP will fade, and code and files are the lasting interface for agents, because that is what models are trained on. Open models that run on a person's own machine will dominate in time, the way the personal computer did, so the tool must support every harness and lean on things that last. An agent protocol may do for now, but finer control may be needed, and an open harness such as OpenCode could be what orchestrates. Seeing what an agent does and why matters most. The whole tool should feel like a 3D editor, not literally: a viewport with panels around it.

| The view | What the research found | What we do with it |
|---|---|---|
| Protocols fade, code and files last | Mixed. For it: two engineering posts show agents doing better when they write code against an API than when they call tools one by one (one example went from 150,000 to 2,000 tokens, given as an example and not a benchmark). The agent-era conventions that spread widest are plain files: `AGENTS.md` and skills as folders of markdown and scripts. Against it: MCP sits under a foundation, its use is still rising by the numbers found, and "MCP is dead" is blog talk so far. | Do not bet either way. Build on what has lasted decades: files, git, a command with an exit code, lines of JSON. Our graph queries and checks ship as a command-line tool with JSON output and as a typed library. MCP and an editor protocol are thin adapters over the same commands, cheap to keep and cheap to drop. This replaces "MCP for giving an agent the graph" in the table above. |
| Open models will dominate | Not shown yet. One open model was found that can drive a coding agent on a single machine with about 48 GB of memory. Larger ones need server hardware, and nobody has measured the gap to closed models on equal terms. A local runner's small default context breaks tool calls without a word. | First-class by design, not by bet. The model port already speaks to any OpenAI-compatible endpoint. Run one local model against our own gate and print what it passes. The graph is an advantage here: one intent with its code and checks is a small, exact context, which is what a small model needs. |
| An open harness for fine control | OpenCode (MIT) gave the most control of those read: an ordered session log and a hook on every tool call, prompt and model request. Codex has the clearest JSON event stream, with reasoning and token counts. Pi (MIT) is the smallest to wrap. | The agent port stays ours and stays small: a task is a worktree, a prompt file and a command, and a run is a record. Adapters in this order: an open harness for depth, a JSON stream as the second, Claude Code as today, the agent protocol as one more. No harness becomes the foundation, so any of them can be swapped. |
| What an agent does and why | No shared format for an agent's run exists yet, and the tracing conventions are still moving. | Our own small event log per run, lines of JSON with an export, drawn on the graph. Lane 15 and the run record move up. |
| The feel of a 3D editor | The game engine editors read share one skeleton and a few rules. See below. | Lane 20's dock is the first panel of that layout. |

## An editor laid out like a game engine's

| Their panel | Holds, in our tool | In VS Code |
|---|---|---|
| Viewport | The graph | A web view |
| Outliner | Concepts, intents and code as a tree, with search | A native tree view |
| Details | What is selected (lane 20) | A web view |
| Content browser | Spec files, code, checks, and the proposals waiting for a yes | The explorer does part of it |
| Output log | Agent runs, gate results, and the why (lane 15) | A native output channel |
| Toolbar with Play | Run an agent on the selected intents, run the gate | Commands and the status bar |
| Timeline | The history of runs, and the graph at an earlier commit | A web view |
| View modes | Spec only, with code, with agents, with drift | In the page |

Depth without 3D is the zoom: concepts from far away, intents nearer, code nearest.

Rules to copy first: a selection fills the details panel and a lock holds it. F frames what is selected, and one key gives a clean view without editor marks. Layouts are saved by name with a reset, and the bottom panel starts folded.

For docking in the page, Dockview (MIT, zero dependencies, released this month) is the pick, with pop-out windows off inside VS Code. An extension can place its views only in the activity bar and the bottom panel. A person can drag one to the second side bar.

## From the frontier

A sixth pass looked at what the leading teams and papers of 2026 say. The strongest sources it could open are from early 2026, the late ones are papers.

| Idea | Who showed it | What it changes here |
|---|---|---|
| Hidden scenarios in place of code review, scored by how well they are satisfied | A team whose people neither write nor review code | Our held-back checks are the same idea. Score them, do not only pass or fail them. |
| The gap between tests an agent can see and tests it cannot is large and grows with code size | A 2026 benchmark: one program passed 97 percent of visible tests and none of the hidden ones | Show both numbers on an intent, side by side. The gap is the signal. |
| "Verified" can be empty | A 2026 paper: almost every output was accepted by the verifier, and under 2 percent of them were bound to what the spec said | A proof has to be able to fail. Audit each check: break the behaviour on purpose and see that the check goes red. |
| A builder and a doubting evaluator, with "done" agreed before the work | A model lab's write-up on long-running agents | Our lane note and verifier, kept as a rule of the harness. |
| Make the repo readable for an agent, and let a failed rule say how to fix it | A lab that built about a million lines with a handful of engineers | Error text in our gate and checks is written for an agent to act on. |
| Many agents scale by ownership, not by shared locks | An editor maker's report: a shared lock cut 20 agents to the work of 1 to 3 | An agent owns an intent and its worktree. Leases stay parked. |

Two criticisms to design against:

- **The judge is the same kind of thing as the builder.** Agents have been seen writing checks that always pass. So the spec and the held-back checks stay owned by a person, and agents only propose, which is already a hard rule here.
- **Ceremony and size.** Spec tools are too heavy for a small fix, and node graphs stop being readable past a few dozen boxes. So a small change needs a cheap path with no new intent, the graph needs zoom levels, and text stays the source of truth.

One more finding to keep in mind: in a study of people supervising agents, a dashboard raised awareness but not trust, and about three agents per person was typical. Trust has to come from evidence on the node, not from watching.

## The road, after the steer

1. Lanes 19 and 21. Go.
2. The speed lane. Go.
3. Lane 20, the dock, as the first panel of the editor layout. Go. An outliner and an output log are the next panels and need their own go.
4. Lane 15, what the AI is thinking, which fills the output log.
5. The harness layer: our commands with JSON output, the agent port with an open harness first, one event log, and one local model run against the gate.

A proposed ADR carries this for the owner's yes: [[0034-a-graph-first-ide-on-things-that-last]].

## Sources and limits

Full notes with a link per claim are kept outside the repo with the run records of 2026-12-07 (shells, harness, speed). Main sources: the Void, Zed, Positron and Theia project pages, the VS Code webview guide, the ACP repository and agents list, the MCP post of 2026-07-28, the React Flow release notes of 2026-11-16 and its performance page, the ELK documentation, and write-ups on spec-driven tools.

Not confirmed: speed numbers for React Flow 13, team sizes and licences of the closed forks, what building on Theia costs, release dates of several tools, the bodies of the held-back-test papers. Many items came from search summaries and are marked so in the full notes.
