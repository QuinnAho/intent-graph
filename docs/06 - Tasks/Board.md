---
updated: 2026-11-29
---
# Board

Open work only. A finished lane moves to the [[Devlog]] in the same turn. Rules: [[How We Work]].

`main` holds lanes 7 to 13, 16, the first half of 14, steady checks and the CI fix since 2026-11-29 (`1bb7d14`, GitHub CI green for the first time since April). `day-2` also holds harness step 1, the model port, verified on 2026-11-29 (see the [[Devlog]]), and waits for the owner's word to move `main`. New lanes branch from `day-2`. Green and verified lanes merge into `day-2` and then into `main`: the owner gave a standing OK for that late on 2026-11-27. Frames of anything visual still go to the owner, in the same report.

## Lanes with a go

The owner on 2026-11-27, paraphrased: editing on the graph has to be easy and intuitive, and every lane ends with polish.

The owner on 2026-11-27, in the evening, paraphrased: this should be a tool for every day. It should show the state of the project at all times, the high-level implementation behind each intent, the status of the spec, and more of what the AI is thinking. What a model inferred carries a robot icon, and the graph shows which agent is working on what. Today it is hard to tell at first sight what is what.

| Lane | What | Status |
|---|---|---|
| 17 a first view you can read | A floor under the page's own fit so text stays 9 px or more, plain words in the bar, bigger pin areas, a sheet in a narrow window. The minimap is off behind a switch and the legend no longer opens by itself (the owner, 2026-11-29) | gated, verified (20 of 25), fixed at `202d3fb`. Waits for the owner's look at its frames, see [[readable]] |
| 18 steady boxes | Opening a fold or an intent moves only what it must. Keep every other box where it was and push apart what overlaps, from the research of 2026-11-28 | after 17, see [[steady-boxes]] (held-back checks in `.runs/night-2/held-out/steady-boxes.md`) |
| 14 agents on the graph | Which lane or agent is changing which code, and which intents that touches. First read from git worktrees and the run log, with no install. Live detail from editor hooks later, and a hook needs the owner's yes | the first half (the data) is on `main`, see the [[Devlog]]. The second half, drawing it, comes after lane 17, see [[agents-view]] (held-back checks in `.runs/night-2/held-out/agents-draw.md`). The data holds the time of a lane's newest change only, so "since when" needs one more field |
| 15 what the AI is thinking | For a proposal: what the model was shown and why it said so. For drift: the judge's reasons. For an agent at work: its task | after 14 |

### Handoff (2026-11-29, about 8 AM)

Done since 4 AM, see the [[Devlog]]:

- The model port is verified (14 of 15, the fail fixed) and on `day-2` at `fd2bf5b`, pushed. A live default run passed for $0.0033.
- The slow git-backed tests in `live-activity.test.ts` got a 30 s budget (`8875c7a`). They had failed 4 of 6 full gate runs that morning.
- Lane 17 merged `day-2`, passed its full gate, a verifier (20 of 25), a fix round on the owner's two calls (`c29cea5`), and a sheet fix (`202d3fb`): `PASS all`, 688 tests.
- The end-of-day page the owner asked for is published (private, link in the owner's notes).

Nothing is running. Waiting in the worktrees:

- Lane 17, `readable` (`.wt/readable`) at `202d3fb`, pushed. Not merged: it waits for the owner's look at its frames (call A on the page). `e2e-readable` ran once after the last commit, 5 of 5 before it.

Next, in order:

1. On the owner's yes to lane 17: `e2e-readable` five times on `202d3fb`, merge `readable` into `day-2`, then the full gate on `day-2` (verify, the 10 scripts and `e2e-readable`).
2. On the owner's word naming `main`: move `main` to `day-2` and push. Auto mode blocks that push otherwise.
3. Then lane 18 ([[steady-boxes]]) and the second half of lane 14 ([[agents-view]]) side by side, then lane 15. Frames of lane 13's merged state are still to take (`node tools/e2e-nested.mjs --frames`). Extension leftovers: a status bar item, the editor's theme, a stable address per workspace, the line above a bound function (needs call 3).

Open for the owner: lane 17's look, moving `main`, pruning the merged worktrees (`agents`, `glance`, `e2e-flake`, `inferred-graph`, `editor-panel`, `fold`, `nested-code`, `steady-checks`, `model-port`), and calls 3, 4 and 8 to 13 below. Call 3 unblocks the most.

The run log of the day is `.runs/day-3/log.jsonl`.

Lane 11 (at a glance: the state bar, the legend, the robot, key hints) is on `main` since late 2026-11-27. See the [[Devlog]]. Frames with a verdict each: `docs/05 - Log/Frames/2026-11-27 Day 2/README.md`, frames `11a` to `11h`. What it left open is under Known and in call 9.

Lane 16 (the graph in a panel of VS Code, a launcher, nothing installed) and lane 12 (the proposals fold, the graph fits again on a change of size, problems have one place) are on `main` since 2026-11-28. See the [[Devlog]]. Frames with a verdict each: `docs/05 - Log/Frames/2026-11-28/README.md`.

Lane 7 (direct editing: rename in place, a right-click menu, a plus in the concept header) and lane 8 (editing by wire: connect, disconnect, move, undo) are on `main`. See the [[Devlog]]. Frames with a verdict each: `docs/05 - Log/Frames/2026-11-27 Day 2/README.md`.

## An experiment, kept or dropped after a look

Declared and inferred intent: the owner said go on 2026-11-27. Options and the recommendation: [[2026-11-27 Layers - Approaches]].

Lane 9 (the inference script, `node tools/infer.mjs`) and lane 10 (the proposals on the graph, with accept, edit first, dismiss and undo) are on `main`. See the [[Devlog]]. Frames with a verdict each: `docs/05 - Log/Frames/2026-11-27 Day 2/README.md`, frames `10a` to `10h`.

## Waiting on the owner

1. Settled by lane 12: the proposals fold into one row per concept.
2. **How an intent opens.** Recommended: in place. The node grows into a box that holds its code, the way a concept holds intents. The other way: step inside on a double-click, with a way back.
3. **ADR 0030, the anchor format.** Accept it? Until then anchors live only on fixtures, so every node of this repo shows pending, no wire runs from a spec node to code, and nesting has nothing real to show.
4. **Which words are target kinds?** `spec/intents/README.md` and all 12 intents of this repo use `module` and `api`. The code schema (`packages/shared/src/schemas/node.ts:31`) only knows node kinds such as `code_module`, and the new-intent form offers those nine. Recommended: the README's words.
5. **A real gap found by the drift check.** `intent-concurrent-agents-stay-consistent` promises a version on every node and edge, and the `edge` table has none (commit `b38e2cd`, still true). Park the intent with the rest of the May plan, or keep it as a debt?
6. **Three spec files still name Codex as a client** (`spec/intents/one-skill-three-clients.md` and two concepts). A spec changes only with a human yes.
7. **Public repo hygiene.** One small call, written up in the owner's private notes.
8. **Install the extension in the owner's editor?** It works in a separate window today (`open-in-vscode.cmd`). Installing it means packaging a `.vsix` first, which needs the server bundled (ADR 0032). Recommended: use the separate window for a few days, then decide.
9. **One "needs attention" number in the bar?** The verifier of lane 11 missed a single total. Recommended: yes, at the left of the bar, counting failing, drift, unclear, stale and problems, and a click walks through them. Open: whether what a model inferred counts too. On this repo that is 66 and would drown the rest.

10. **Does a click on a node only select it?** From the walk: with editing on, one click opens the form with Save and Cancel, and a first-time user expected a click to select and nothing more. Blueprint shows editable details on select, which is what the page does now. Recommended: keep it, and make the form look like details, not like an edit in progress.
11. **Delete in the right-click menu?** The walk missed it. A delete removes a spec file, so it waits for a yes. Recommended: yes, with undo, and only with editing on.
12. **A harness not tied to one provider.** Three picks in [[2026-11-29 Harness - Approaches]]: the road (recommended: two small seams, Claude stays the default), the second provider to try, and whether IntentGraph starts agents itself or only shows them. A yes needs a new ADR over point 8 of ADR 0029. The owner picked the road on 2026-11-29 ([[0033-a-harness-not-tied-to-one-provider]]), step 1 is lane `model-port`. Still open: the second provider, and whether IntentGraph starts agents itself.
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

## Known

- A spec file can hold one relation today, `parent`. Connecting, disconnecting and moving a node all write that one field. Other relations (constrains, supersedes, depends on) would need a change to the spec format first.
- A spec file with no `parent` key at all is not a node (ADR 0009 requires the key), so it cannot be given a parent from the canvas.
- Two constraint wires cross each other on this repo's first view. One pin per node gives the layout nothing to order them by.
- The new-intent form lists nine raw kind names. See call 4.
- Anchors are parsed twice: `packages/skill/src/parser/spec-md/anchors.ts` and inside `packages/skill/src/drift/`. One of them should go.
- The drift judge answers "unclear" on about a third of real commits, mostly when a large diff is cut at 12k characters.
- The drift report is found by a 400 ms poll, not by a file watcher.
- ELK layout runs on the main thread today (see [[Code Map]]).
- The ESLint guard and the two edit hooks still enforce the AgentRunner rule from the May plan. Harmless, but tied to parked code.
- `claudemap/` is an empty link to the fork source. Nothing can be lifted until it is restored.
- The two launcher files were tested through their script with no browser window.
- On the calculator example the wires script draws 0 of 8 wires, because all of them run between the spec block and the code block. Its crossing check proves nothing there.
- The settled list under `.runs/infer` keeps its "accepted" entries after an undo. Harmless: an accepted proposal is hidden only while its intent file exists.
- An inferred node shows no key hint until it is selected.
- A run that dies with "out of memory" or "no space left on device" is the dev machine, not the code. Both happened on the evening of 2026-11-27 while other programs were open.
- The run log reader takes the last 1 MB of a log. One line longer than that makes a lane's role, model, effort and task fall back to none, and the branch name is shown.
- What a real git leaves behind when it is killed at the 3 second limit in the middle of a write is not tested. With a slow fake git: no process and no lock file left.
- The group names in the bar ("Spec", "Checks", "Drift") show only in a wide window.
- 6 of 16 pin handles have no title, on code file and inferred nodes. Seen by the lane 11 verifier, not checked on the commit before that lane.

- In the editor panel, while the page has the focus, VS Code's own shortcuts (Ctrl+P, Ctrl+Shift+P, Ctrl+B) do not fire, and Esc does not give the focus back. A click on the code, a tab or the explorer does. The page's own keys work. Seen by the lane 16 verifier.
- In the editor panel the page stays dark when the editor is light. The theme is not passed in yet.
- Nothing on the page names the open folder or says that it is live.
- The live server picks a new port each run, and the page remembers "legend closed" per address. So the legend very likely opens again on every start. Reasoned, not yet seen by running it twice. A stable address per workspace would fix it.
- The panel's messages for a missing `node` and for a server that exits early are proven by unit tests only. The missing page case is proven end to end.
- Unfolding one concept lays out the whole graph again, so the other concepts move and part of the graph leaves the view. The unfolded concept's header stays put. F fits again.
- Unfolding the largest concept of this repo (16 proposals) takes 1.0 to 1.2 s: about 0.5 s of layout, the rest is drawing. A layout cache was tried and did not help.
- At 480 px wide this repo's graph fits but its text is too small to read, and the code files lie outside the first view. A narrow panel needs levels of detail (ADR 0031, step 7) or a layout that stacks.
- On a first visit in a wide window the legend lies over the right edge of the graph until it is closed.
- The third block of `e2e-wires` (40 proposals in one concept) has no wire coming into that concept, so its "0 crossings" proves little. The repo block with the real report is the real proof.
- The code block lies below the spec block and outside the first view, on the example too. A row of an open intent leads there, nothing else on the first view says it exists. Seen by the walk and by the lane 13 verifier.
- Proposals do not open to show the code they cite. Lane 15 is where that belongs.
- In a browser tab a click on a code row selects the code node, and the side panel of the intent closes without a word.
- The frames in the lane 13 folder were taken before its fix round. Frames of the merged state are still to take.
- `packages/skill/tests/live-activity.test.ts` times out at 5 s in the full suite on a busy machine. On 2026-11-29, with the CPU at 100 percent from programs outside the project, it failed 4 of 6 full runs. Its slowest case took 6.8 to 7.3 s. The reader tests now have a 30 s budget (`8875c7a`), and that case passed at 6.3 s since.
- `e2e-nested` times "click to settled" on a copy of this repo against 1500 ms. On a pegged CPU on 2026-11-29 it measured 1236 to 1390 ms without lane 17 and 1376 to 1474 with it, alternating runs. Quiet it was about 830. Lane 17 costs about 120 ms, and the bound fails now and then on a busy machine.
- `e2e-fold`'s repo block opens the legend with the "?" before its F, to keep the geometry it had when the legend opened by itself. Without it, an unfold pushes part of the graph out of view, which is lane 18's work.
- A model provider that never answers costs the full timeout on every call: 120 s each, 873 s for the 7 seeded calls. A run could stop after a few timeouts in a row.
- `Enter` on a code row once failed to select its code. `e2e-nested` now waits for the focus first. A one-frame selection flicker in the page is suspected, not proven.

