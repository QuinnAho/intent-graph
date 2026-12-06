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
| 18 steady boxes | Opening a fold or an intent moves only what it must. Every other box stays where it was, and what overlaps is pushed apart | **parked for the owner** on 2026-12-06 after two failed gates. Built on branch `steady-boxes` at `f6e9bd2`, pushed, in `.wt/steady-boxes`. What works: the unfold of the largest concept moves 0 of 10 other boxes (was 7), and since the fix round the fold row stays where it was clicked. What fails: `e2e-readable`, 2 of 2. See the handoff below and [[steady-boxes]] (held-back checks in `.runs/night-2/held-out/steady-boxes.md`). Not verified |
| 15 what the AI is thinking | For a proposal: what the model was shown and why it said so. For drift: the judge's reasons. For an agent at work: its task | after 14 and 18. The note is drafted, see [[thinking]] (held-back checks in `.runs/day-4/held-out/thinking.md`). Its part D asks the model for a short "why" per proposal and waits for the owner's yes |

### Handoff (2026-12-06, about 7:15 AM)

Done today, see the [[Devlog]]:

- The second half of lane 14 (who is at work, on the page) is on `day-2` since `6650d2b`, gated and verified. `day-2` is pushed at its newest commit. `main` is still `011f074` and does not have it.
- `e2e-fold` and `e2e-nested` run their block on this repo in the main checkout too (`2721464`).
- Lane 15 has a draft note, [[thinking]].

Parked, waits for the owner's word: lane 18.

- First gate: `e2e-fold` failed 3 of 9 runs with "the header moved 516 px on fold", only on a fast machine. Measured cause: the unfolded concept was so tall that the fold row sat 4037 px down in a 900 px window, the script's click scrolled the pane by 514 px, and the page put it back 10 ms later.
- Fix round (`e333467` to `f6e9bd2`): the fold row keeps its place and the proposals stand below it. 0 of 11 header fails, 706 tests.
- Second gate: `e2e-readable` fails 2 of 2 at `f6e9bd2` with "the accepted intent intent-readable-proposal-4-for-the-calculator is not selected". It passes at `8265d10`, so the held row brought it. Cause not found yet.
- Recommended: a third round by a fresh builder on that one failure, then the gate on a quiet machine (`e2e-fold` 10 times, `e2e-nested` and `e2e-readable` 5 times each), then a verifier with the held-back checks plus two more: the fold row moves 40 px or less, and the switch `STEADY_TUNING.on` set to false gives the old layout back.

Nothing is running. No lane is in work.

Next, in order:

1. Lane 18's third round, on the owner's word.
2. Lane 15 once 18 is in: parts A to C and E. Part D on the owner's yes.
3. `main` to `day-2` on a word that names it. Run `e2e-extension` first, it was not run today.

Also open:

- Speed: a toggle's layout fell from about 200 ms to about 15 ms, but click to settled is still about 0.9 to 1.1 s on a quiet machine, because every node is drawn again. A lane that draws only what changed would be the next polish. It needs a go. The scripts print the lane's two targets (1000 and 800 ms) as met or not met and fail at 1500 ms.
- Timings on 2026-12-06 were taken while programs outside the project used the CPU. Take them again on a quiet machine before reading much into them.
- Extension leftovers with no lane yet: a status bar item, the editor's theme, a stable address per workspace, the line above a bound function (needs call 3).
- The run log of the day is `.runs/day-4/log.jsonl`. Frames of lane 14: `.runs/day-4/frames-lane14/`. Frames of lane 18: `.wt/steady-boxes/.runs/frames-lane18/`, taken before the last fix commit.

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

## Next, not started (each needs a go)

1. Proposed anchors on the graph: a lane proposes which code and tests each intent maps to, shows them dashed, and the owner confirms each one on the canvas (needs call 4).
2. One pin per relation kind, and levels of detail when zoomed out (ADR 0031, steps 5 and 7).
3. Run the drift check from the page, with a spending cap, instead of from the command line.
4. Package as a Claude Code plugin: a skill, hooks and a small MCP server for graph queries.
5. Capture intent from agent chats as proposed nodes, confirmed by a human.
6. Decide what happens to the parked scaffolds in `packages/skill/src` (orchestrator, agent-runner, retrieval).
7. React Flow 13 migration. Only if the v12 pin starts to hurt.
