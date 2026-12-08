---
updated: 2026-12-06
---
# Board

Open work only. A finished lane moves to the [[Devlog]] in the same turn. Rules: [[How We Work]]. Faults and limits that are known and still open: [[Known]].

`main` holds everything up to lane 18 and its polish round. `day-2` is ahead of it since 2026-12-08, see the handoff below. New lanes branch from `day-2`. Green and verified lanes merge into `day-2` and then into `main`: the owner gave a standing OK for that late on 2026-11-27. Frames of anything visual still go to the owner, in the same report.

## Lanes with a go

The owner on 2026-11-27, paraphrased: editing on the graph has to be easy and intuitive, and every lane ends with polish. That evening: this should be a tool for every day. It should show the state of the project at all times, the high-level implementation behind each intent, the status of the spec, and more of what the AI is thinking. What a model inferred carries a robot icon, and the graph shows which agent is working on what.

The owner on 2026-12-07, paraphrased: this grows into the next IDE, and it has to be fast. Protocols such as MCP will fade, and code and files are the lasting interface for agents, because that is what models are trained on. Open models that run on a person's own machine will dominate in time, the way the personal computer did, so the tool supports every harness and leans on things that last. An agent protocol may do for now, finer control may be needed, and an open harness such as OpenCode could be what orchestrates. Seeing what an agent does and why matters most. The whole tool should feel like a 3D editor, not literally: a viewport with panels around it. The thinking is in [[2026-12-07 Next IDE - Approaches]].

| Lane | What | Status |
|---|---|---|
| 19 next after accept | After an accept or a dismiss the next proposal of that concept is selected at the press and the view stays, the way a triage list works. Five presses of one key, or five clicks at one spot, settle five proposals | on `day-2` since 2026-12-08 (merge `d0c76ce`), not on `main`. Not right yet: the places jump when an accept makes the concept change shape (call 26). Note: [[next-proposal]] |
| 20 docked details | The details panel gets room of its own at the right of a wide window, so a click selects, the panel shows it and the graph never moves. A narrow window keeps the sheet at the foot | go on 2026-12-07 (call 17). In work on the branch `details-dock` since 2026-12-08, cut from `day-2` with lane 22 on it. Before lane 15, which builds into the panel. It is the first panel of an editor-style layout. Note: [[details-dock]] |
| 15 what the AI is thinking | For a proposal: what the model was shown and why it said so. For drift: the judge's reasons. For an agent at work: its task | after lane 20. The note is drafted, see [[thinking]] (held-back checks in `.runs/day-4/held-out/thinking.md`). Its part D asks the model for a short "why" per proposal and waits for the owner's yes |

### Handoff (2026-12-08, about 12:25 PM, the end of the night run)

Done, on `day-2` and pushed, not on `main`:

- Lane 21, a mark only when it says something (merge `f95142e`), and the `e2e-fold` script fix (`1a4536a`).
- Lane 23, places that stay put through an accept (`b360c5e`). Call 26 was taken as a yes for it, to be confirmed.
- Lane 22, the fast click: parts A, B and D (`f9df833`) and part C, React Flow 13 (`1a61b90`). Gate on `1a61b90`: 802 tests, every script green.
- From before the night: the proposed [[0034-a-graph-first-ide-on-things-that-last]], lane 19, the first open jump fix.

In flight:

- Lane 20, the docked panel, on the branch `details-dock` (worktree `.wt/details-dock`), with `day-2` and React Flow 13 merged in at `a9cf842`. Its gate on 12 was 22 of 22 with 814 tests, and on `a9cf842`, with 13, 22 of 22 with 815 tests. A verifier passed the promise (a click moves the view 0 px, the base moved 391 to 791) and found one fault: a typed draft is lost when the window crosses 900 px. The fix is pushed as `aa8bbe5`: the changed draft is kept in the store while it differs from what is saved, and the menu's Rename opens a folded dock. Its builder ran the gate (815 tests) and the dock script 5 times, all green. The orchestrator has not gated that head, and the verifier's own draft check has not run against it. It is not merged: it is visual, and the owner sees it first.
- Not run: `e2e-extension`.

Next three steps:

1. Lane 20: gate the fix head `aa8bbe5` (`.runs` has the gate script of 2026-12-08), run the draft check again, show the owner the frames, then merge into `day-2`. Calls 28 to 30 below came out of its checks.
2. Lane 15 ([[thinking]]), which builds into the dock. Read its note again against the dock's files first. Its part D changes what the model is asked and waits for the owner's yes.
3. Delete the merged worktrees under `.wt` with their branches once nothing runs from there (`next-proposal`, `first-open-jump`, `steady-boxes`, `quiet-marks`, `accept-places`, `fold-flake`, `fast-click`, `fast-wire`, `flow-13`, and the gate and verify checkouts). Run `e2e-extension` after VS Code has restarted.

For the owner:

- `main` has not moved since 2026-12-07. It moves on the owner's word.
- The yes to everything open, given for the night, was used for call 26 only. Calls 3 to 15, 24 and the proposed ADR 0034 are as they were. New: calls 27 to 30.
- A checkout that was on React Flow 12 needs `pnpm install` once, then `pnpm -r run build`, before the page shows the night's work.

Also open:

- Extension leftovers with no lane yet: a status bar item, the editor's theme, a stable address per workspace, the line above a bound function (needs call 3).

Open for the owner: the calls below. A yes on ADR 0034 and call 3 unblock the most. The two intents that were moved to another concept on 2026-11-29 are saved as one commit on the branch `model-port`, pushed. Nobody but the owner should merge or drop it.

## Waiting on the owner

Calls 1 and 2 are settled by lanes 12 and 13: the proposals fold into one row per concept, and an intent opens in place.

3. **ADR 0030, the anchor format.** Accept it? Until then anchors live only on fixtures, so every node of this repo shows pending, no wire runs from a spec node to code, and nesting has nothing real to show.
4. **Which words are target kinds?** `spec/intents/README.md` and all 12 intents of this repo use `module` and `api`. The code schema (`packages/shared/src/schemas/node.ts:31`) only knows node kinds such as `code_module`, and the new-intent form offers those nine. Recommended: the README's words.
5. **A real gap found by the drift check.** `intent-concurrent-agents-stay-consistent` promises a version on every node and edge, and the `edge` table has none (commit `b38e2cd`, still true). Park the intent with the rest of the May plan, or keep it as a debt?
6. **Three spec files still name Codex as a client** (`spec/intents/one-skill-three-clients.md` and two concepts). A spec changes only with a human yes.
7. **Public repo hygiene.** One small call, written up in the owner's private notes.
8. **Install the extension in the owner's editor?** It works in a separate window today (`open-in-vscode.cmd`). Installing it means packaging a `.vsix` first, which needs the server bundled (ADR 0032). Recommended: use the separate window for a few days, then decide.
9. **One "needs attention" number in the bar?** The verifier of lane 11 missed a single total. Recommended: yes, at the left of the bar, counting failing, drift, unclear, stale and problems, and a click walks through them. Open: whether what a model inferred counts too. On this repo that is 66 and would drown the rest.
10. Settled on 2026-12-07 with call 17: a click selects, and the docked panel of lane 20 shows the details. The form is to look like details, not like an edit in progress.
11. **Delete in the right-click menu?** The walk missed it. A delete removes a spec file, so it waits for a yes. Recommended: yes, with undo, and only with editing on.
12. **A harness not tied to one provider.** The owner picked the road on 2026-11-29 ([[0033-a-harness-not-tied-to-one-provider]]), and step 1, the model port, is on `main`. Still open from [[2026-11-29 Harness - Approaches]]: the second provider to try, and whether IntentGraph starts agents itself or only shows them.
13. **Three layers and one text box.** The owner's thought of 2026-11-29: intent, how the code works, the code, and one text box as the way in. Research: [[2026-11-29 Layers and Prompt Box - Others]]. Recommended: the box writes a proposed intent you confirm, a Run sends it through the harness, and the middle layer is built per intent (not one map of the whole repo), proposed and then checked. Needs call 3 first. Thought, not a go.
14. **Intents go stale against each other.** The owner's thought of 2026-11-29: projects change all the time, so intents grow stale when they contradict each other or a newer direction, and catching that is part of why this tool exists. Today only a drift verdict can be stale (its code changed after the report). Kinds seen on this repo already: contradicted (call 6), superseded by a decision (the intents ADR 0029 parked), a promise the code never kept (call 5). Ideas, in order: suspect links without a model (a change upstream marks what is wired to it "to review" until a person confirms, the way requirements tools such as DOORS do it), retire with `supersedes` instead of delete so an intent's history stays on the graph, then a contradiction check between neighbouring intents through the model port, proposed and settled by a person. Needs research, an approaches note and a new ADR for the spec format. Thought, not a go.
15. **Workflow preferences a person can set.** The owner's thought of 2026-11-29: a few high-level settings for how the workflow runs, a preferences kind of thing. The numbers exist today, but only as tuning data in code (`DRIFT_TUNING`, `INFER_TUNING`, `FIT_TUNING` and the rest). Candidates: the model provider and model, spending caps, when the drift check runs, how strict a verdict must be to mark drift, whether agents may propose spec changes, edit on or off by default. Open: where they live (a file in the repo beside `/spec`, per user, or both, the way VS Code has workspace and user settings), and the hard rule that JSON is for export only, so a settings file would be YAML or markdown with frontmatter. Needs research and an approaches note. Thought, not a go.

Calls 16 to 19 were settled by the owner on 2026-12-07, each as recommended: after an accept the next proposal is selected and the view stays (lane 19), the details panel is docked (lane 20, which settles call 10 too), a node shows a mark only when it says something (lane 21), and unfolded proposals stand in one column (the polish round of lane 18 already does).

Calls 20 to 23 and 25 were answered with one yes by the owner on 2026-12-07, read as the recommended side of each, with a steer on top (above, under "Lanes with a go"): the road is by layers with the editor extension first, the product sentence stands, the speed lane comes before the dock, and the parked scaffolds go when the harness layer starts. The one-day protocol test of call 23 is now wider: drive one lane through an open harness and through the agent protocol, and compare what each lets us see and steer. The road and the steer wait as a proposed ADR for the owner's yes.

24. **Ten branches of the first night** (`blueprint-wires`, `brain-overhaul`, `drift-check`, `drift-marks`, `edit-polish`, `harness`, `live-graph`, `night-1`, `vault-notes`, `visual-edit`). Their work reached `main` in other commits and git cannot show that. The owner said yes to deleting them, and the delete was refused by the session's safety check because they are not merged. They are saved in one bundle file with the run records of 2026-12-07. Open: the owner runs the delete, or keeps them.
26. Taken as yes on 2026-12-08 under the owner's yes to everything open that night, to be confirmed: places stay put through an accept (lane 23, on `day-2`, see the [[Devlog]]).
27. **Places across a reload.** Since lane 23 an accept moves nothing sideways, but a fresh load packs the top level again by the size of each concept. After a few accepts a reload moved 53 of 68 boxes by up to 1058 px on a copy of this repo. Keeping them means storing places somewhere: in the browser per workspace (nothing in the repo, lost on another machine), or in a small file beside `/spec` (shared, shows in git, and the hard rule says such a file is YAML or markdown, not JSON). The other road is a first layout that orders concepts by something that does not change with their size, which moves today's first view once. Recommended: the browser first, it is one lane and takes nothing from the other roads.
28. **From which width the dock.** Lane 20 docks the details from 900 px up, the number in its note. At 900 the dock leaves a canvas of 520 px, a clicked node at the edge stays cut because a click no longer moves the view, and with the legend open 180 px of graph are left. A verifier could read a node from about 1100. Recommended: dock from 1100, the sheet below. One number in `DOCK_TUNING` and one width in `tools/e2e-dock.mjs`.
29. **A walk from the bar and the half rule.** A click on a count in the bar picks a node, and since lane 23 the view moves only when less than half of that node shows. So the second press on "concepts" at 1440 leaves the concept cut 38 px at the left and 44 at the top. The rule was made for the next proposal after an accept. Recommended: a pick from the bar, from Add intent and from `?focus=` brings the node in whole, and the half rule stays for triage.
30. **A key between the canvas and the dock.** By keys the dock is reached with Enter on a node. Tab walks the nodes first, 11 stops on this repo. Editors use F6 to step from pane to pane. Recommended: F6 and Shift+F6, shown in the dock's empty state.

## Next, not started (each needs a go)

1. Proposed anchors on the graph: a lane proposes which code and tests each intent maps to, shows them dashed, and the owner confirms each one on the canvas (needs call 4).
2. One pin per relation kind, and levels of detail when zoomed out (ADR 0031, steps 5 and 7).
3. Run the drift check from the page, with a spending cap, instead of from the command line.
4. Package as a Claude Code plugin: a skill, hooks and a small MCP server for graph queries.
5. Capture intent from agent chats as proposed nodes, confirmed by a human.
6. Decide what happens to the parked scaffolds in `packages/skill/src` (orchestrator, agent-runner, retrieval).
7. React Flow 13 migration: part of the speed lane of call 22. Version 13 came out on 2026-11-16 as a speed release.
