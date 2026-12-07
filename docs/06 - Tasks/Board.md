---
updated: 2026-12-06
---
# Board

Open work only. A finished lane moves to the [[Devlog]] in the same turn. Rules: [[How We Work]]. Faults and limits that are known and still open: [[Known]].

`main` and `day-2` were equal at `011f074` on 2026-11-29: lanes 7 to 13, 16 and 17, the first half of 14 and the model port. New lanes branch from `day-2`. Green and verified lanes merge into `day-2` and then into `main`: the owner gave a standing OK for that late on 2026-11-27. Frames of anything visual still go to the owner, in the same report.

## Lanes with a go

The owner on 2026-11-27, paraphrased: editing on the graph has to be easy and intuitive, and every lane ends with polish. That evening: this should be a tool for every day. It should show the state of the project at all times, the high-level implementation behind each intent, the status of the spec, and more of what the AI is thinking. What a model inferred carries a robot icon, and the graph shows which agent is working on what.

| Lane | What | Status |
|---|---|---|
| 18 steady boxes, polish round | The unfolded state made tight and fit for a narrow panel: rows a card's gap apart, one column, 64 px after a push, Tab from the row to its first proposal | **in work** since 2026-12-06 evening on branch `steady-boxes`. The lane itself is on `day-2` since `3f1089e`. Scope and the verifier's numbers: [[steady-boxes]], "Polish round". The owner picks one or two columns from its frames |
| 15 what the AI is thinking | For a proposal: what the model was shown and why it said so. For drift: the judge's reasons. For an agent at work: its task | after the polish round. The note is drafted, see [[thinking]] (held-back checks in `.runs/day-4/held-out/thinking.md`). Its part D asks the model for a short "why" per proposal and waits for the owner's yes |

### Handoff (2026-12-06, about 10 PM)

- Lane 18 is on `day-2` at `3f1089e`, gated on the merged head and pushed. The third round, the gate and the verifier are in the [[Devlog]]. `main` is still `011f074` and has neither lane 18 nor the second half of lane 14.
- In work: the polish round of lane 18. Nothing else runs.

Next, in order:

1. Gate the polish round, look at its frames, merge it into `day-2`. The owner picks one or two columns.
2. Lane 15: parts A to C and E. Part D on the owner's yes.
3. `main` to `day-2` on a word that names it. Run `e2e-extension` first, it was not run on 2026-12-06.

Also open:

- Speed: click to settled is about 0.8 s for an unfold and 0.9 s for an open intent, because every node is drawn again (the layout is about 15 ms). A lane that draws only what changed would be the next polish. It needs a go.
- Extension leftovers with no lane yet: a status bar item, the editor's theme, a stable address per workspace, the line above a bound function (needs call 3).
- The run log of the day is `.runs/day-4/log.jsonl`, the gates are in `.runs/day-4/gate-b9f142f/` and `gate-3f1089e/`. The verifier's table and frames of lane 18: `.wt/steady-boxes/.runs/verify-lane18/`. The builder's frames: `.wt/steady-boxes/.runs/frames-lane18/`.

Open for the owner: `main` (it waits for a word that names it), pruning the merged worktrees (`agents`, `glance`, `e2e-flake`, `inferred-graph`, `editor-panel`, `fold`, `nested-code`, `steady-checks`, `model-port`, `readable`, and now `agents-view`), and the calls below. Call 3 unblocks the most. Before `.wt/model-port` is pruned: it holds two spec files changed on 2026-11-29 and never committed (two intents moved to another concept). Nobody but the owner should keep or drop them.

## Waiting on the owner

Calls 1 and 2 are settled by lanes 12 and 13: the proposals fold into one row per concept, and an intent opens in place.

3. **ADR 0030, the anchor format.** Accept it? Until then anchors live only on fixtures, so every node of this repo shows pending, no wire runs from a spec node to code, and nesting has nothing real to show.
4. **Which words are target kinds?** `spec/intents/README.md` and all 12 intents of this repo use `module` and `api`. The code schema (`packages/shared/src/schemas/node.ts:31`) only knows node kinds such as `code_module`, and the new-intent form offers those nine. Recommended: the README's words.
5. **A real gap found by the drift check.** `intent-concurrent-agents-stay-consistent` promises a version on every node and edge, and the `edge` table has none (commit `b38e2cd`, still true). Park the intent with the rest of the May plan, or keep it as a debt?
6. **Three spec files still name Codex as a client** (`spec/intents/one-skill-three-clients.md` and two concepts). A spec changes only with a human yes.
7. **Public repo hygiene.** One small call, written up in the owner's private notes.
8. **Install the extension in the owner's editor?** It works in a separate window today (`open-in-vscode.cmd`). Installing it means packaging a `.vsix` first, which needs the server bundled (ADR 0032). Recommended: use the separate window for a few days, then decide.
9. **One "needs attention" number in the bar?** The verifier of lane 11 missed a single total. Recommended: yes, at the left of the bar, counting failing, drift, unclear, stale and problems, and a click walks through them. Open: whether what a model inferred counts too. On this repo that is 66 and would drown the rest.
10. **Does a click on a node only select it?** From the walk: with editing on, one click opens the form with Save and Cancel, and a first-time user expected a click to select and nothing more. Blueprint shows editable details on select, which is what the page does now. Recommended: keep it, and make the form look like details, not like an edit in progress.
11. **Delete in the right-click menu?** The walk missed it. A delete removes a spec file, so it waits for a yes. Recommended: yes, with undo, and only with editing on.
12. **A harness not tied to one provider.** The owner picked the road on 2026-11-29 ([[0033-a-harness-not-tied-to-one-provider]]), and step 1, the model port, is on `main`. Still open from [[2026-11-29 Harness - Approaches]]: the second provider to try, and whether IntentGraph starts agents itself or only shows them.
13. **Three layers and one text box.** The owner's thought of 2026-11-29: intent, how the code works, the code, and one text box as the way in. Research: [[2026-11-29 Layers and Prompt Box - Others]]. Recommended: the box writes a proposed intent you confirm, a Run sends it through the harness, and the middle layer is built per intent (not one map of the whole repo), proposed and then checked. Needs call 3 first. Thought, not a go.
14. **Intents go stale against each other.** The owner's thought of 2026-11-29: projects change all the time, so intents grow stale when they contradict each other or a newer direction, and catching that is part of why this tool exists. Today only a drift verdict can be stale (its code changed after the report). Kinds seen on this repo already: contradicted (call 6), superseded by a decision (the intents ADR 0029 parked), a promise the code never kept (call 5). Ideas, in order: suspect links without a model (a change upstream marks what is wired to it "to review" until a person confirms, the way requirements tools such as DOORS do it), retire with `supersedes` instead of delete so an intent's history stays on the graph, then a contradiction check between neighbouring intents through the model port, proposed and settled by a person. Needs research, an approaches note and a new ADR for the spec format. Thought, not a go.
15. **Workflow preferences a person can set.** The owner's thought of 2026-11-29: a few high-level settings for how the workflow runs, a preferences kind of thing. The numbers exist today, but only as tuning data in code (`DRIFT_TUNING`, `INFER_TUNING`, `FIT_TUNING` and the rest). Candidates: the model provider and model, spending caps, when the drift check runs, how strict a verdict must be to mark drift, whether agents may propose spec changes, edit on or off by default. Open: where they live (a file in the repo beside `/spec`, per user, or both, the way VS Code has workspace and user settings), and the hard rule that JSON is for export only, so a settings file would be YAML or markdown with frontmatter. Needs research and an approaches note. Thought, not a go.
16. **After an accept, what is selected?** Today the new intent is selected, its form opens and the view goes to it. The next proposal is left behind and needs a scroll and a click (the lane 18 verifier saw the fold row move 423 px on the first of five accepts). Recommended: select the next proposal of the same concept and leave the view alone, the way a triage list works. The toast with Undo stays, and Add intent keeps selecting what it made.
17. **A details panel that is always there?** Blueprint's Details panel is docked: a click selects, the panel shows it, the graph never moves. Here the panel floats over the canvas and the view pans to clear it. Recommended: dock it at the right in a wide window, keep the sheet at the foot for a narrow one. It would settle call 10 too.
18. **"pending" on every node.** While nothing is linked to a check, all 22 nodes of this repo carry the same mark, and the bar already says "no checks linked yet". Recommended: a node shows a mark only when it says something (verified, failing, drift), until call 3 gives the marks a meaning.

## Next, not started (each needs a go)

1. Proposed anchors on the graph: a lane proposes which code and tests each intent maps to, shows them dashed, and the owner confirms each one on the canvas (needs call 4).
2. One pin per relation kind, and levels of detail when zoomed out (ADR 0031, steps 5 and 7).
3. Run the drift check from the page, with a spending cap, instead of from the command line.
4. Package as a Claude Code plugin: a skill, hooks and a small MCP server for graph queries.
5. Capture intent from agent chats as proposed nodes, confirmed by a human.
6. Decide what happens to the parked scaffolds in `packages/skill/src` (orchestrator, agent-runner, retrieval).
7. React Flow 13 migration. Only if the v12 pin starts to hurt.
