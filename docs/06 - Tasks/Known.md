---
updated: 2026-12-06
---
# Known

Faults and limits that are known and still open. Moved out of the [[Board]] on 2026-12-06 to keep it short. Open this note when a task touches the page, the scripts or the server. Delete a line in the same turn it is fixed.

## The spec and the data

- A spec file can hold one relation today, `parent`. Connecting, disconnecting and moving a node all write that one field. Other relations (constrains, supersedes, depends on) would need a change to the spec format first.
- A spec file with no `parent` key at all is not a node (ADR 0009 requires the key), so it cannot be given a parent from the canvas.
- The new-intent form lists nine raw kind names. See call 4 on the [[Board]].
- Anchors are parsed twice: `packages/skill/src/parser/spec-md/anchors.ts` and inside `packages/skill/src/drift/`. One of them should go.
- The settled list under `.runs/infer` keeps its "accepted" entries after an undo. Harmless: an accepted proposal is hidden only while its intent file exists.
- `claudemap/` is an empty link to the fork source. Nothing can be lifted until it is restored.
- The ESLint guard and the two edit hooks still enforce the AgentRunner rule from the May plan. Harmless, but tied to parked code.

## The drift check and the model port

- The drift judge answers "unclear" on about a third of real commits, mostly when a large diff is cut at 12k characters.
- The drift report is found by a 400 ms poll, not by a file watcher.
- A model provider that never answers costs the full timeout on every call: 120 s each, 873 s for the 7 seeded calls. A run could stop after a few timeouts in a row.

## The live server

- The run log reader takes the last 1 MB of a log. One line longer than that makes a lane's role, model, effort and task fall back to none, and the branch name is shown.
- What a real git leaves behind when it is killed at the 3 second limit in the middle of a write is not tested. With a slow fake git: no process and no lock file left.
- The live server picks a new port each run, and the page remembers "legend closed" per address. So the legend very likely opens again on every start. Reasoned, not yet seen by running it twice. A stable address per workspace would fix it.

## Agents on the page

- On a server just started the bar reads "nobody at work" until the first read of the worktrees lands: 7 to 8 s on a pegged CPU, seen by the lane 14 verifier. The data cannot say "not read yet", so the page cannot either. One more field would fix it.
- The server cuts a task at 200 characters, so the title of a long task never holds all of it. Lane 15 wants the task in full.
- The role and model of a lane come from its newest run log line, whatever wrote it. A merged lane can read "merge" where a person expects "builder".
- A picked lane and an open list are not kept over a reload.
- The agents group, list and mark were not tried inside the editor panel.

## The page

- Two constraint wires cross each other on this repo's first view. One pin per node gives the layout nothing to order them by.
- ELK layout runs on the main thread today (see [[Code Map]]).
- An inferred node shows no key hint until it is selected.
- The group names in the bar ("Spec", "Checks", "Drift") show only in a wide window.
- Unfolding the largest concept of this repo (16 proposals) takes about 0.8 s and opening an intent about 0.9 s, click to settled, at the lane 18 gate on 2026-12-06. The layout is about 15 ms of that, the rest is drawing every node again.
- An unfolded concept is one column and does not grow sideways. After `concept-plugin-first` unfolds, two constraints stand 42 px from it where 64 was promised: the concept grew down beside them and they were not pushed. In a 700 px window at zoom 0.7 the column of the largest concept is cut by 34 px at the right edge at the start view (254 px at 480), and a pan shows it. Measured by the verifier of the polish round of lane 18.
- Tab through an unfolded column reaches every proposal, drawn or not (lane 19: all 16 of this repo's largest concept, and Shift+Tab from the first lands on its own row). On the way the view moved 542 px once, at the sixth stop, and 0 px at the others. Not looked at.
- After an accept the new intent is selected and the view pans to clear the panel, by up to 423 px, so the next proposal is left behind. Lane 19 changes this.
- Fold a concept by Space while the view stands far down its open column: the column folds, the view stays, and the row moves up to the concept's foot, out of the window. The keyboard focus then falls to the page. Found by the probe of the `e2e-fold` flake on 2026-12-08, not fixed. A fold by key should keep its row in view, the way a click keeps it under the mouse.
- Dragging an intent into another concept while a third concept is unfolded was not checked by the lane 18 verifier.
- The first view starts readable at zoom 0.7 and shows part of this repo's graph. The code files lie outside it at every width, and F shows all at a zoom too small to read in a narrow panel. Levels of detail (ADR 0031, step 7) or a layout that stacks would help.
- The minimap is off by a switch (`OVERVIEW_TUNING`). On this repo it showed a near empty box, because the code block is about 9 times wider than the spec block. It can come back once the code block has its own layout.
- The code block lies below the spec block and outside the first view, on the example too. A row of an open intent leads there, nothing else on the first view says it exists. Seen by the walk and by the lane 13 verifier.
- Proposals do not open to show the code they cite. Lane 15 is where that belongs.
- In a browser tab a click on a code row selects the code node, and the side panel of the intent closes without a word.
- `Enter` on a code row once failed to select its code. `e2e-nested` now waits for the focus first. A one-frame selection flicker in the page is suspected, not proven.

## The editor panel

- While the page has the focus, VS Code's own shortcuts (Ctrl+P, Ctrl+Shift+P, Ctrl+B) do not fire, and Esc does not give the focus back. A click on the code, a tab or the explorer does. The page's own keys work. Seen by the lane 16 verifier.
- The page stays dark when the editor is light. The theme is not passed in yet.
- The panel's messages for a missing `node` and for a server that exits early are proven by unit tests only. The missing page case is proven end to end.
- The two launcher files were tested through their script with no browser window.

## The checks

- On the calculator example the wires script draws 0 of 8 wires, because all of them run between the spec block and the code block. Its crossing check proves nothing there.
- The third block of `e2e-wires` (40 proposals in one concept) has no wire coming into that concept, so its "0 crossings" proves little. The repo block with the real report is the real proof.
- `e2e-fold`'s repo block opens the legend with the "?" before its F, to keep the geometry it had when the legend opened by itself. Whether that step can go now that lane 18 is merged was not checked.
- `packages/skill/tests/live-activity.test.ts` times out at 5 s in the full suite on a busy machine. On 2026-11-29, with the CPU at 100 percent from programs outside the project, it failed 4 of 6 full runs. Its slowest case took 6.8 to 7.3 s. The reader tests now have a 30 s budget (`8875c7a`), and that case passed at 6.3 s since.
- The 1500 ms bounds of `e2e-fold` (an unfold) and `e2e-nested` (click to settled) are far too loose since lane 22: they measure about 120 and 184 ms on this repo's copy. Before that lane they failed about every second run on a busy machine. Not tightened yet: `tools/e2e-speed.mjs --budget` holds the render counts, which do not depend on the load.
- The check "the accepted intent is selected" of `e2e-readable` is gone: lane 19 changed the rule it checked. Before that it failed 1 run in 26 on the polish branch of lane 18 and once more on 2026-12-08 on the same code, both times on the fourth accept. That is the accept on which the example's concept changes shape (see the line on places that jump), a hint and not a proven cause. The steps that took its place write a dump and a frame when they fail.
- With `STEADY_TUNING.on` false an unfolded concept is no longer laid out as before lane 18: the card sizes and the single column do not follow the switch (938 by 1450 against 1378 by 1730 for the largest). The home layout is equal.
- `e2e-live` failed once on 2026-12-07 with "test processes left after 5 s" while the CPU stood at 43 to 88 percent. The next run passed. Its stop limit is a wall-clock limit.
- `e2e-extension` cannot start while VS Code has an update waiting: the second window exits with "Code is currently being updated". Restart VS Code, then run it. Not run on 2026-12-06 and 2026-12-07.
- A run that dies with "out of memory" or "no space left on device" is the dev machine, not the code. Both happened on the evening of 2026-11-27 while other programs were open.
- A node with no check linked draws no mark since lane 21, and its title takes the room. The layout still keeps room for the mark (`layout/title-room.ts`), so 5 of this repo's 22 spec boxes sit in a slot 11 to 25 px taller than they are drawn. Nothing overlaps and the wires end on their pins.
- After an accept the places stay since lane 23 (2026-12-08): a concept keeps one column, its place and its width, and what it would cover gives way down or right. A reload does not keep them. A fresh load packs the top level again by the size of each concept, so after accepts a reload moved 53 of 68 boxes by up to 1058 px on a copy of this repo, and a new concept file moves about 50. Call 27 of the [[Board]].
- A new declared intent lands in its concept's column by the size of its box, smallest first, not at the foot. The layout engine orders it that way. A longer title can move an intent down the column.
- One column makes a concept with many intents tall: 8 intents and 4 proposals no longer fit a 900 px window at the fitted zoom.
- The first start of the server still walks all the code, 8 to 13 s on this repo. After that a change costs about 100 ms (lane 22).
- The server keeps the parsed code in memory since lane 22: 163 MB at the start and 245 MB after 50 changes on a copy of this repo. How it grows over a long day is not measured.
- The quiet window after a save is 100 ms since lane 22 (it was 300). Two saves 150 ms apart give two updates where there was one.
- Wires have ids made from their kind and ends since lane 22 (they were new on every build). Whether a selected wire now stays selected through a live update is not checked.
- While the server is down the page logs a refused connection every few seconds until it is back. After a restart the page fetches the graph again by itself (lane 22).
- In the code block some symbol boxes lie over file boxes: 150 pairs on a copy of this repo with a concept unfolded, before and after lane 22.
- A select still renders a node twice now and then (2 to 4 node renders per select). Not looked into.
- React Flow 13 (since 2026-12-08): the background dot grid sits 1 px off against 12, the built page's main script is 70 KB larger (3.6 percent), a real two-finger pinch was not tried, and `autoPanOnSelection` is switched off so a Shift box select near the edge does not pan the view, as on 12. A checkout that was on 12 needs `pnpm install` after it takes the merge.
- The VS Code panel has not been run since updates travel by id (lane 22): `e2e-extension` waits for a restart of the owner's editor.
- Lane 19, not proven by its verifier: that the view does not go to a new intent that lands outside the window, and that an intent added by hand outside the window comes into view (the wheel zooms in the script's setup, so the view could not be moved away), keyboard only from start to end with the focus read after each step, three accepts with an intent open and a second concept unfolded, and that an accept in one concept never selects in another.
- An undo after a settle takes the newest settled proposal off the page's list also when the undone write was another one. That proposal never comes back, and the wait for it is dropped after 3 s. From the builder's notes of lane 19, not seen in a run.
- The narrow sheet of a proposal after its fix (`602f4d0`) is checked by the script only: the three buttons 0 px apart across 8 proposals and 5 of 5 clicks at one spot. Nobody has looked at a frame of it.
- A live update that changes a node may still draw it off its place for one frame of 8 to 10 ms. The fix of 2026-12-08 covers the update that changes nothing, which was the one seen. Not measured.
