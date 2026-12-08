---
updated: 2026-12-06
---
# IntentGraph: Start Here

This vault is the project's memory. Every session reads this note and [[Board]] first, and writes back what it learns. Open anything else only when the task touches it.

## Status right now (2026-12-06)

| | |
|---|---|
| Direction | Slim to the wedge, visual first. Decided by the owner on 2026-11-27, recorded in [[0029-slim-to-the-wedge]]. On 2026-12-07 the owner set a wider aim: this grows into a graph-first IDE. The thinking and the open calls are in [[2026-12-07 Next IDE - Approaches]], nothing of it is decided yet. |
| Built | The static graph (L0): a tree-sitter walk of the code plus the `/spec` markdown, stored in SQLite, shown with React Flow and ELK. Signed off 2026-05-04. |
| On `main` since 2026-11-29 | The live graph with status marks from linked tests, the drift check, editing on the canvas and by wire, Blueprint-style wires and pins ([[0031-the-graph-follows-blueprint-conventions]]), the inference script and inferred intents on the graph, a state bar with a legend and the robot on what a model said, the data behind "which agent is working on what" (not drawn yet), the graph in a panel of VS Code ([[0032-a-thin-vs-code-extension-around-the-page]]), proposals that fold, an intent that opens in place to list its code, a first view you can read at every width, and the model port ([[0033-a-harness-not-tied-to-one-provider]]). Lane by lane with the evidence: the [[Devlog]]. 688 tests. |
| On `main` since 2026-12-07 | Who is at work, drawn on the page (lane 14, second half), and boxes that stay put when one opens (lane 18): an unfold moves only what it must, the clicked row stays under the mouse, and unfolded proposals stand in one tight column. |
| Next | On `day-2` since 2026-12-08 and not on `main` yet: after an accept the next proposal is selected and the view stays (lane 19), a mark only when it says something (21), places that stay put through an accept (23), and the fast click (22): a select, an unfold and a change on disk each land in well under 100 ms on this repo's graph. React Flow 13 is in too, at the same speed as 12. Then a docked details panel (20, built, on its branch) and lane 15. The [[Board]] has the order. |
| Not right yet | No intent of this repo is bound to code, so every node says pending (call 3). The code block lies outside the first view. See the [[Board]] and [[Known]]. |
| See it | Double-click `open-in-vscode.cmd` to see this repo's graph in a panel of a separate VS Code window (`open-in-vscode-edit.cmd` to edit), or `open-graph.cmd` and `open-graph-edit.cmd` for the browser. A small example with marks and wires to code: `node tools/e2e-live.mjs --serve`. Drift check: `node tools/drift.mjs`. Proposals show on the graph when a report exists under `.runs/infer`, and `node tools/infer.mjs` writes one (it calls a model, a few cents for this repo). Frames with verdicts: `docs/05 - Log/Frames/2026-11-27 Night 1/README.md` and `2026-11-27 Day 2/README.md`. |
| Parked | The May 2026 plan's plumbing: Inngest, AgentRunner, leases, Yjs, retrieval. See the ADR for the list. A thin VS Code extension is in work, see [[0032-a-thin-vs-code-extension-around-the-page]]. |
| Repo | `github.com/QuinnAho/intent-graph`. Lanes build in `.wt/<lane>`. Work lands on an integration branch (`day-2` now) before `main`. |
| Gate | `node tools/verify.mjs all`, then the end-to-end scripts `tools/e2e-live.mjs`, `e2e-edit.mjs`, `e2e-wires.mjs`, `e2e-drift-marks.mjs`, `e2e-inferred.mjs`, `e2e-agents.mjs`, `e2e-glance.mjs`, `e2e-fold.mjs` and `e2e-extension.mjs` (this one opens a VS Code window for about 30 seconds). Frames: `node tools/frames.mjs`. |
| Before the overhaul | Everything as it was on 2026-05-20 is tagged `pre-overhaul-2026-11-27`, including the old Ralph loop and the Codex mirror. |

## Map of the vault

- **01 - Product**: [[Tech Spec]] (the May 2026 plan, now partly parked), [[Architecture]], [[Glossary]], [[Structure]], [[Code Map]] (read this instead of the source tree).
- **02 - Decisions**: the ADRs. [[0029-slim-to-the-wedge]] says which earlier ones are parked.
- **03 - Research**: the November 2026 research ([[2026-11-27 Direction - Approaches]] first), the UX synthesis, open questions, spikes.
- **04 - Workflow**: [[How We Work]], the lift log and audit from the ClaudeMap fork.
- **05 - Log**: [[Devlog]], QA reports and signoffs from the May work, frames.
- **06 - Tasks**: [[Board]], [[Known]] (open faults and limits), the Phase 4 backlog, and the archived May task lists.

## Rules for whoever writes here

- One fact, one place. Link to it instead of copying it.
- Absolute dates. Say what was verified on this machine and what was only read.
- A decision goes in an ADR with its reason. A changed decision gets a new ADR. The old one is marked superseded, never deleted.
- The Board holds open work only. Finished items move to the Devlog in the same turn.
- No secrets, keys or tokens anywhere in the repo.

## Session start and end

1. Start: this note, then [[Board]].
2. End: update the Board, add a few Devlog lines, and fix the status table above if it changed.
