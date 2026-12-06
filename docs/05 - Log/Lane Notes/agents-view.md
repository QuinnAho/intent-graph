---
lane: agents-view
branch: agents-view
worktree: .wt/agents-view
status: merged into day-2 on 2026-12-06
go: owner, 2026-11-27
---
# Lane 14, second half: who is working on what, on the page

## The ask

The owner, paraphrased: the graph should show which agent is working on what, and the state of the project should be visible at all times.

The first half put the data in `/graph.json` ([[agents]]). This half draws it.

## What exists (read these, not the whole tree)

Paths under `W/` are `packages/webview/src/`. Names are given, not line numbers: lanes 13 and 17 moved the lines. Read the builder notes of [[agents]], [[nested-code]] and [[readable]] first.

- **The data.** `/graph.json` has a list `agents` at the top: for each lane its branch, its worktree as a path from the root (or none for the served checkout), active or idle, the time of its newest change, how many files changed, how many of them are not committed, and the role, model, effort and task from the run log when known. Shape: `LiveActivitySchema` in `packages/shared/src/schemas/activity.ts`. A lane is active when its newest change is younger than 10 minutes.
- **On nodes.** A list `activity` with the lane, its state and how the node is touched: `changed` on a file node or a spec node whose own file a lane changed, `code_changed` on a spec node whose code or test file a lane changed.
- **The page ignores both today.** The loader is `W/transport/graph-json-loader.ts`, live updates go through `W/transport/live-source.ts` and `W/transport/graph-merge.ts`.
- **The bar and a list under it.** `W/app/StateBar.tsx` with its model in `W/app/glance-model.ts`. The problems list opens under the bar (`W/app/ProblemsPanel.tsx`, state in `useProblemsStore`). That is the pattern for a second list.
- **The robot** (`RobotIcon`) means "a model inferred this". It must not be used for an agent at work.
- **Marks on a node** are drawn in `W/graph/nodes/shared/nodeChrome.tsx`. Code rows of an open intent: `W/graph/nodes/CodeRows.tsx`.
- **Picking nodes out**: `data.isDimmed` and `data.highlight` exist on nodes, and `selectOnly()` and `focusNode()` are used by the bar's counts.
- **A real case to look at.** This repo has worktrees under `.wt/` and a run log under `.runs/`, so its own live graph lists real lanes. Most of them are merged and have no changes.
- **The end-to-end script of the first half**, `tools/e2e-agents.mjs`, makes a temp git copy of the example with a worktree and edits a file in it while the server runs.

## Scope

Part A, the data reaches the page:

1. The loader copies `activity` into each node's data and `agents` into the store. A live update that changes only these draws again with no new layout and no move of the view.
2. A mark never changes a node's size.

Part B, the bar:

3. A group "Agents" in the bar. With lanes at work it reads like "2 at work". With only idle lanes that hold changes it reads like "1 idle". With neither it reads "nobody at work", dimmed. It is always there, so the answer is visible at all times.
4. A lane counts as "at work" when it is active. A lane with no changed file and no recent change counts for nothing.

Part C, the list:

5. A click on the group, or Enter on it, opens a list under the bar, in the place the problems list uses. Only one of the two lists is open at a time. Esc or a second click closes it and the focus goes back to the count.
6. One row per lane that is active or holds changes, active ones first, then by newest change. A row shows: the task when the run log gives one, else the branch. Small beside it: the branch, the role and the model when known. A state mark. How long since the newest change, in words such as "3 min ago", kept current without a reload. The files: "5 files, 2 not committed".
7. A long task is cut to one line with the full text in the title. The list is never wider than the window.
8. Lanes with no changed file and no recent change fold into one last line, such as "6 worktrees with no changes". A click unfolds their branch names.
9. A row also says how much of the graph the lane touches: "3 files, 1 intent".

Part D, on the graph:

10. A node touched by a lane carries an "at work" mark. Its shape differs from the robot and from every status mark. Active and idle differ by shape or fill, not by colour alone. With two lanes on one node the mark shows a 2.
11. The mark's title says it in words: who (task or branch, role), what ("is changing this file" or "is changing code this intent is bound to"), and how long ago.
12. A code row of an open intent carries the mark when a lane changed that row's file.
13. A click on a row of the list picks that lane: the nodes it touches are highlighted, the rest dimmed, and the view fits them. Hidden nodes stay hidden, and a concept with a touched, folded node is not unfolded. A second click, Esc, or picking another row clears it. A live update keeps the pick while the lane exists and clears it when the lane is gone.
14. When the lane touches no node of the graph, the row says so and a click does nothing.

Part E, polish:

15. Keyboard: Tab reaches the group, Enter opens the list, Tab or arrow keys move through rows, Enter picks, Esc closes.
16. Everything holds at 900 and 480 px and inside the editor panel. At 480 px the bar still takes two lines at most.
17. The legend gets a row for the mark, active and idle, and the words of the bar's group.
18. A lane with 300 changed files: the page stays usable and an update settles in under 1.5 s.
19. Read only: everything here works on a server without `--write` and sends no request other than GET.
20. A new `tools/e2e-agents-view.mjs` in the style of `e2e-agents.mjs` and `e2e-fold.mjs`: no lane, one active lane with a file an intent is bound to, the marks on the file node, the intent and the code row, the list's numbers against `/graph.json`, pick and clear, two lanes on one file, active to idle, commit, removal, six empty worktrees folded, a long task, read only.
21. Frames under `.runs/frames-lane14/`: the example with one lane at work, the list open, a lane picked, two lanes on one node up close, an open intent with a marked row, this repo read-only at 1440 by 900 with the list open, and the list at 480 px.

## Seams

- A lane is a row of `agents` in `/graph.json`. The page keeps nothing about a lane but which one is picked.
- The counts and the rows come from one pure model file beside `glance-model.ts`. The list is one component and the mark is one component. Taking out the group, the list and the mark takes the feature out.
- Its numbers (how often "3 min ago" is refreshed, where a task is cut) are one block of tuning data in a file of its own.
- Editor hooks later would change where `agents` comes from, not what is drawn. Lane 15 adds to a row, it does not replace the list.

## Files the builder may touch

Lane 18 changes the layout at the same time. Leave these to it: `src/graph/layout/**`, `src/graph/fold-model.ts`, `src/graph/nest-model.ts`, `src/graph/view-tuning.ts`, and in `graph-json-loader.ts` the functions `applyLayout()`, `refold()` and what they call. New tuning data goes in a new file.

- `packages/webview/src/app/**`, `src/graph/**`, `src/store/**`, `src/styles/**`
- `packages/webview/src/transport/graph-json-loader.ts`, `graph-merge.ts`, `live-source.ts`
- `packages/webview/tests/**`
- `tools/e2e-agents-view.mjs` (new)
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. No server change: stop and say so if the data is not enough. Do not touch `packages/extension/**`, `packages/skill/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. `node tools/e2e-agents-view.mjs` passes five times in a row. It is a new file.
3. Every other end-to-end script still passes.
4. No new dependency. No existing assertion removed or loosened.
5. The frames of step 21 exist.

## Not in this lane

- Live detail from editor hooks: every edit as it happens, the step an agent is on. A hook is an install and needs the owner's yes.
- What an agent is thinking (lane 15). Starting, stopping or steering an agent from the page.
- "Since when" a lane has been at work: the data holds its newest change only.
- Pruning merged worktrees. That is the owner's call.

## Stop clause

Stop and report after 90 minutes, or if the gate cannot be made green in two tries. If time runs short, finish and commit whole parts in the order A, B, C, D, E and list what is left undone. Stop and say so if the data in `/graph.json` is not enough for a step.

## Reuse record

Looked at before the start, the builder adds what it finds:

- The problems list under the bar: borrow the place, the open and close, the focus rules.
- The bar's counts and `selectOnly()`, `focusNode()`: adopt.
- `Intl.RelativeTimeFormat` for "3 min ago": adopt, it is in every browser.
- VS Code's source control view and GitLens put the count in a bar and the detail in a list. Borrow the idea.

The builder's record:

- Problems list: borrowed as planned. Same room under the bar, same list look, one open at a time.
- `selectOnly()` and `focusNode()`: skipped. A pick must not select a node, or the edit panel opens. The pick dims and lights through its own look, and the fit reuses `pageFit()` from `fit-model.ts` (adopt).
- `Intl.RelativeTimeFormat`: adopted, `numeric: 'always'`, long style, so "3 minutes ago". Under a minute reads "just now".
- `useNodesData()` from React Flow: adopted, so a node and a code row read their own lanes without a walk of the store.
- lucide `PenLine` for the mark: adopted, it is in the icon set already. No new dependency.

## Builder notes

- Data: `readAgents()` and `readActivity()` in `W/app/agents-model.ts`. The loader puts `activity` in node data and the lanes in `useAgentsStore` (`W/store/agents.ts`) on load and on every live update, after the nodes. No layout code changed: an update that only moves the marks keeps every place, the unit test counts the layout calls.
- Model: `W/app/agents-model.ts`, pure, tests in `tests/agents-view.test.ts` (17 cases). The list is `AgentsPanel.tsx`, the group `AgentsGroup.tsx`, the mark `W/graph/nodes/shared/AtWorkMark.tsx`, the glue `agents-actions.ts`, the fit `W/graph/PickFit.tsx`. Numbers in `agents-tuning.ts`: the clock 15 s, the task cut 120 characters, the list 40% of the window high, the fit 250 ms, the mark's sizes and its four colours.
- The mark sits on the node's top border, centred, outside the box, so no node changes size (the script compares all 11 boxes). Active is a filled teal tag, idle a hollow dashed one, so fill and line tell them apart. Two lanes read "2 at work", "2 idle", or "2 lanes" when one is at work and one idle.
- A pick is the only lane state the page keeps. Lit nodes get the `lead` highlight, the rest the dimmed opacity, the concepts that hold a lit node stay as they are. A folded node is not unfolded, its concept stands in for it in the fit. A live update keeps the pick while the lane exists and touches a node.
- Keys: Enter on the group opens the list with the focus on the first row, arrows and Tab move, Enter picks, Esc clears a pick first and then closes, the focus goes back to the group. Esc in a field, a menu or the legend stays theirs.
- The group has no "Agents" word in front. With it, "nobody at work" pushed the "?" to a second line at 1440 on a first visit to a read-only page. The pen and "at work" say it, the group's title and the legend say the rest. Under 600 px it shows the pen and the number only.
- `tools/e2e-agents-view.mjs`: a temp git copy of the example, served read-only. F fits only the spec block, so the script zooms out with the wheel until the file node is drawn. Idle is made by setting a file's time 30 minutes back. `--frames` also serves this repo's main checkout read-only for one frame, the server's linked test runs may leave vitest's cache in its `.vite`.
- The 300 file lane: the page showed it within a few ms of the script seeing it in graph.json. That measures the page's lag after the server, not the server's own 5 s poll.
- Words on screen the owner may want to reword: "2 at work", "1 idle", "nobody at work" (group), "at work", "idle", "2 lanes" (mark), "is changing this file", "is changing code this intent is bound to", "is changing this intent's file" (mark title), "5 files, 2 not committed", "all committed", "touches nothing on the graph", "6 worktrees with no changes", "show", "hide", "just now", "no change yet", and the five legend rows under "Agents at work".
- Outside the list of files: none.

## Results

Merged into `day-2` on 2026-12-06 as `6650d2b`. Builder head `8559cb1`, 19 files, all inside the list.

- Gate on `8559cb1` in the lane checkout: `PASS all (77.5s) - 4 steps, 705 tests`, `PASS e2e-agents-view (69s)`.
- Verifier (did not build it, 19 held-back checks, own scripts against the running app, CPU at 96 to 100 percent): 17 pass, 0 fail, 2 not proven.
- Not proven: inside the editor panel (not run). And on a server just started the bar read "nobody at work" for 7.1 and 8.0 s before the first read of the worktrees landed, on a pegged CPU.
- Gate on `day-2` after the merge: `PASS all (159.2s) - 4 steps, 705 tests`, and `e2e-agents-view`, `e2e-agents`, `e2e-glance`, `e2e-live`, `e2e-edit`, `e2e-wires`, `e2e-drift-marks`, `e2e-inferred`, `e2e-fold`, `e2e-readable` PASS. `e2e-nested` failed its 1500 ms limit once at 100 percent CPU (1684 ms) and passed alone at 10 percent (median 1143 ms, the base measured 1149 that morning).
- Not run: `e2e-extension`, it opens a window.

## Orchestrator's check

Seen by the orchestrator: the builder's frames of the list, a picked lane, two lanes on one node and this repo, and the verifier's frames at 480 px and of an open intent with a marked row. On this repo the bar read "2 at work" and the list named the two lanes that were being built at that moment. It also showed an old worktree with two changes nobody had committed, which is what the list is for.

Left open, now under [[Known]]: the first seconds after a start, the task cut at 200 characters by the server, the role taken from the newest log line whatever its kind, and the editor panel.

