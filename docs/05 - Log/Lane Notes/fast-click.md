---
lane: fast-click
branch: fast-click
worktree: .wt/fast-click
status: on day-2 since 2026-12-08, not on main. parts A, B and D with merge f9df833, part C with merge 1a61b90
go: owner, 2026-12-07 (call 22 of the Board)
---
# Lane 22: the fast click

## The ask

The owner on 2026-12-07, paraphrased: this grows into an IDE and it has to be fast. Call 22, the recommended side: a click answers in 100 ms and the page settles in well under a second. Today unfolding the largest concept takes about 0.8 s and opening an intent about 0.9 s, click to settled ([[Known]]). The layout is about 15 ms of that. The rest is drawing every node again.

The lane has four parts, one fresh builder each, in this order. Each part ends green, pushed and measured with the same script, so every step shows what it bought.

## What exists (read these, not the whole tree)

Read on 2026-12-08 at `435a0db`. `W/` is `packages/webview/src/`. Research with sources: the speed section of [[2026-12-07 Next IDE - Approaches]].

- **Versions** (`packages/webview/package.json`): `@xyflow/react` ^12.10.0, `react` ^18.3.1, `zustand` ^5.0.2, `elkjs` ^0.9.3, `vite` ^6.0.3.
- **One canvas**: `<ReactFlow` is mounted once, at `W/graph/GraphCanvas.tsx:689`, with `onlyRenderVisibleElements` set (726).
- **A click today**: React Flow sends select changes to `handleNodesChange` (`GraphCanvas.tsx`, about 484), which hands them to `onSelectionChange` (`W/app/App.tsx:129-133`). That calls `setGraph(applyNodeChanges(select, [...s.nodes]), s.edges)`, so the store gets a new node array.
- **Who draws again**: everything that reads `s.nodes`. App (`useGraphNodes`, `App.tsx:267`), `AgentsPanel` (135), `Legend` (115), `ProblemsPanel` (92), `StateBar` (176), `InferredCount` (15), `EditPanel` (633 and 410), `App.tsx:276`, and `PageFitter` through `useStore(s => s.nodes)` (`GraphCanvas.tsx:181`).
- **Every node becomes a new object on every click**: the memo chain in `GraphCanvas.tsx` (`shownNodes`, `ends`, `plan`, `stacked`, about 474-494) runs again, `stacked` spreads every node (`{...n, zIndex}`) and `wires` spreads every wire. React Flow keeps a node's inner state only while the object it is handed stays the same.
- **Nothing is memoized**: no `memo` anywhere in `W/`. No node or wire component is wrapped.
- **A live update is the whole graph**: the `graph` event carries only a version (`App.tsx:104`, `useLiveUpdates`), the page then fetches the whole `graph.json` (`fetchGraphJson`, `W/graph/graph-json-loader.ts:229`) and runs `envelopeToReactFlow` (249), `mergeGraphUpdate` (`W/transport/graph-merge.ts:20`), `applyFold` and `applyNest`, then `applyLayout` (326) or `parentsFirst(keepBoxPlace(...))`, then `setGraph`. `mergeGraphUpdate` and `applyLayout` make a new object for every node. The server side is `startLiveServer` in `packages/skill/src/live/server.ts` (111, the rebuild at about 150-167).
- **Layout**: ELK runs on the main thread through `runLayout` (`W/graph/layout/index.ts:51`). It runs on load, on a live update when `needsLayout` or `rowsMoved`, and on an unfold (`refold`). With `STEADY_TUNING.on` a fold and an open in place skip the engine. A selection change runs no layout.
- **React Flow calls that version 13 changes**: `useStore` at 8 places (`GraphCanvas.tsx:101, 102, 140, 141, 178-181`, `W/graph/edges/WireEdge.tsx:21`), `applyNodeChanges` once (`App.tsx:132`), `onNodesChange`, and the parents-first sort `parentsFirst` (`W/graph/layout/nested.ts:151`). Not used: `getHandleConnections`, `useNodes`, `useEdges`, `useNodesState`.
- **Time bounds in the gate today**: `e2e-fold.mjs:47-48` (unfold, target 1000, limit 1500, median of 5), `e2e-nested.mjs:43-46` (open in place, limit 1500, target 800), `e2e-edit.mjs:1031-1047` (click to the panel, 400), `e2e-readable.mjs:39` (press to the accepted node gone, 2000). The select clock is `tools/e2e-select-probe.mjs:68-111`. `e2e-agents-view.mjs:69` prints the CPU load beside a time.
- **Nothing measures renders.** No `performance.mark`, no profiler, no budget in `W/` or `tools/`.

## Scope

### Part A: the measure

1. A new script `tools/e2e-speed.mjs`, on a copy of this repo with its proposals report and on the example. Times come from the page's clock (`performance.now`, frames by `requestAnimationFrame`), the way `e2e-select-probe.mjs` does it. Rows:
   - a. Select: pointer down on a node to the first frame that draws it selected. 10 different nodes, median and worst.
   - b. Settle after a select: the same click to the page quiet (no DOM change for 150 ms, the 150 taken off).
   - c. Unfold the largest concept, and fold it again: click to settled, 5 times each.
   - d. Open an intent in place, and close it: click to settled, 5 times each.
   - e. A live update: one label changed on disk, from the `graph` event arriving in the page to the label drawn, 5 times. Split out the fetch and the parse, and print the bytes fetched.
   - f. A pan: drag the canvas 600 px in 1 s. Frames over 50 ms, and the longest frame.
   - g. For a to e: how many node and wire components rendered (step 2), beside how many are drawn.
   - Each row with the CPU load before and after.
2. A render counter: one small module with one function, called in the body of every node and wire component, that counts by kind and id on `window` only while the script has set a flag. Off, it is one boolean check. Counts do not depend on how busy the machine is, so the gate can bound them.
3. Run it 3 times on the lane's base and put the table in the builder notes as "before".
4. `--budget` is the mode the gate runs. It prints one PASS or FAIL line. It fails on a count over its limit, and on a time only when the time is over 3 times its target with the CPU load under 50 percent. Every time prints "met" or "not met" against its target. The limits are rows of data at the top of the script. In part A the limits are the "before" numbers, so it passes.

### Part B: the same objects

5. A selection change gives a new object only to the nodes whose selection changed. Whatever spreads every node (`stacked`, the wires) keeps the old object when its inputs are the same.
6. Every node and wire component is wrapped in `memo` and gets stable props. No component reads the whole node array to learn one thing: the bar, the legend and the panels read what they show through selectors that give an equal value when nothing they show changed.
7. The wire plan is not worked out again when only the selection changed.
8. A live update keeps the old object for every node and wire whose data is equal by value, so an update that changes one label gives one new object. An update that keeps every place keeps the objects.
9. Nothing shows stale. For each kind of change a check proves it still shows after a live update with no reload: a label, a status mark, a drift mark, the robot, a fold count, an agent at work, a problem, a wire added and a wire taken away. Name the script and step that proves each. Add a step where none exists.
10. The limits of `--budget` become: a select renders the node selected, the node deselected and their wires, at most 6 node components. A one-label update renders at most 3. An unfold and an open in place render at most the nodes whose place or data changed, plus 10 percent. If a limit cannot be met, say which component still renders and why.
11. The table again, 3 runs, as "after B".

### Part C: React Flow 13

12. Read the official release note and migration guide first and write the recipe in the builder notes: each breaking change that touches a file of ours, with the file.
13. Upgrade `@xyflow/react` to the newest 13.0.x in one commit that holds the upgrade and nothing else, so it can be taken back alone.
14. Every gate script green. The table again, 3 runs, as "after C".
15. If any row is more than 20 percent slower than "after B", or the gate cannot go green in two tries, take the upgrade commit back, stay on 12 and write the numbers. That is a good result.

16. 13 pans the view by itself when a Shift box select nears the edge, 12 did not. The prop is `autoPanOnSelection` (default `true` in 13, next to `autoPanOnNodeDrag` and `autoPanOnConnect`), set to `false` in `GraphCanvas.tsx`. Read at https://reactflow.dev/api-reference/react-flow and in `packages/react/src/types/component-props.ts` of the xyflow repo at the tag `@xyflow/react@13.0.3`. `tools/e2e-edit.mjs` has a step: a box select 15 px from the edge moves the view 0 px, a node drag there still pans.

### Part D: changes by id on the wire

16. Only if row e of "after B" shows the fetch and the parse of the whole graph taking more than 50 ms. If not, write the number down and stop here: the page already applies an update by id (step 8).
17. The `graph` event carries what changed: nodes and wires to put in by id, ids to take out, and the version. The server works it out against the last graph it sent, by id and by value. The page applies it by id and falls back to the whole fetch when it missed a version or on the first load.
18. The table again as "after D", with the bytes per update.

## Targets

These are the owner's numbers, not measured yet. Print "met" or "not met", never assert them.

- Select, row a: 100 ms median.
- Unfold and open in place, rows c and d: 400 ms median, click to settled.
- A one-label live update, row e: 200 ms from the event to the label drawn.
- A pan, row f: no frame over 50 ms.

## Seams

- The counter is one module. The budgets are rows of data in one script.
- The upgrade is one commit.
- What the server sends is one message shape with a fallback, so another shell (the editor panel) keeps working on the whole fetch.

## Files the builder may touch

- Part A: `tools/e2e-speed.mjs` (new), `tools/e2e-select-probe.mjs` and `tools/e2e-wait.mjs` (add only), `tools/README.md`, one new module under `packages/webview/src/` for the counter, and one line per node and wire component to call it.
- Part B: `packages/webview/src/**`, `packages/webview/tests/**`, `tools/e2e-speed.mjs`. Another end-to-end script only to add a step for 9.
- Part C: `packages/webview/package.json`, `pnpm-lock.yaml`, `packages/webview/src/**`, `packages/webview/tests/**`. An end-to-end script only where a selector of React Flow's own changed, each named.
- Part D: `packages/skill/src/live/**`, `packages/skill/tests/**`, `packages/webview/src/transport/**`, `packages/webview/src/graph/graph-json-loader.ts`, `packages/webview/src/app/App.tsx`, `packages/webview/tests/**`.
- This note: the reuse record and the builder notes, every part.

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `tools/verify.mjs`, `packages/extension/**`, anything under `spec/`, or the time bounds of the other end-to-end scripts.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the part's base.
2. `node tools/e2e-speed.mjs --budget` passes 5 times in a row.
3. `e2e-fold`, `e2e-nested` and `e2e-readable` pass 3 times each. Every other end-to-end script passes once.
4. The table of the part is in the builder notes, with the CPU load, beside the table before it.
5. No new dependency but the upgrade of part C, with its licence named. No test deleted or weakened.

## Not in this lane

- A cheap far-zoom view of the code nodes, or drawing on a canvas.
- ELK in a worker. The layout is 15 ms.
- The React Compiler for our own code.
- Anything the page shows or does differently. This lane changes how fast, not what.

## Stop clause

Part A: 60 minutes. Part B: 120 minutes. Part C: 90 minutes. Part D: 60 minutes. Stop and report when the time is up, or if the gate cannot be made green in two tries. In part B stop and say so if a select still renders more than 20 node components after steps 5 to 7, with the names of what renders. A stop with numbers is a good result.

## Reuse record

Looked at before the start, the builder adds what it finds:

- React Flow's own performance page (memo for custom nodes and wires, stable props, never read the whole array in a component, derived data in a store of our own): adopt the rules.
- `applyNodeChanges` of React Flow: adopt. It is said to keep the object of every node it does not change. Confirm in its source before leaning on it.
- `useShallow` of zustand: adopt for selectors that give arrays or objects.
- React's `Profiler`: skip in the built page, it needs the profiling build of React. A counter is cheaper. Use it instead if it gives the same counts with less code.
- `tools/e2e-select-probe.mjs` and the CPU load line of `tools/e2e-agents-view.mjs`: adopt for the clock and the load.
- React Flow 13: depend on, in part C.
- Part A: React's `Profiler` skipped (needs the profiling build), a ten-line counter used instead. The settle clock is a `MutationObserver`, the fetch and bytes come from the browser's resource timing, the parse from a wrapped `Response.json`, the graph event from a wrapped `EventSource`, all set up by the script before the page loads, so the page's own code is untouched. Adopted from the repo: `armSelectTimer` and `cpuLoad` of `e2e-select-probe.mjs`, the repo copy and the server of `e2e-fold.mjs`, the accept of `e2e-nested.mjs`.

## Builder notes

### Part A

What was built:
- `packages/webview/src/graph/render-count.ts`: `countRender(kind, id)`, one line at the top of each of the 10 node components and `WireEdge`. Off it is one boolean read. Unit test in `packages/webview/tests/render-count.test.ts` (4 tests).
- `tools/e2e-speed.mjs`: rows a to g on the example (the live-workspace fixture with 40 canned proposals) and on this repo as it was at `REPO_AT` (5e236d4, by `git archive`) with the main checkout's proposals report. `--budget` reads `TARGETS` and `LIMITS` at the top of the script. A count is the most renders in one action of the row. The limits are the numbers below.
- The repo graph is pinned to a commit on purpose. A copy of the checkout grows with every change: adding one function to the script itself added one code node and one render to every count. Pinned, parts B to D measure the same graph as part A. Move `REPO_AT` only together with the limits.
- On the repo no declared intent lists code, so row d accepts the proposal that cites the most code first, as `e2e-nested` does, and opens that intent. The repo server runs with `--write` for it.
- On the example only 4 nodes can be selected, so row a goes round the list again until it has 10 clicks.

The counter is honest, and it found the cause. On the repo a select draws 23 node elements at the end, yet 2838 ids render. The settle clock also records every node element added during the click: 2815 node elements are added and taken away again within the click, so every one of the 2838 rendered ids was drawn at some point and none was drawn without rendering. The whole code block (about 2815 code nodes, out of view) is mounted for a moment on every select, unfold, open and live update, then dropped again. The example shows the same thing at small size: 6 drawn, 6 code nodes that come and go, 18 renders over 12 ids (the drawn ones twice, the code ones once). Likely why, not proven: every node is a new object without its measured size, and React Flow draws a node it has not measured whatever the view, to measure it. Part B should look at this first, it is most of the 0.7 s.

A count wobbled once, and that is fixed. In one run the second select on the example rendered 36, not 18. The server log showed why: at start the server runs the tests of linked files and sends a new version when they finish, 3 s after start on a quiet run and 8 s on a busy one. On the busy run that version landed inside the second click. Every row now first waits until the page holds the server's latest version and no `graph.json` pull is running, and every click records the graph events inside its window. `--budget` fails when one landed there, so a polluted count cannot pass as a click's.

"Before", on the base 5e236d4 plus the counter, 3 runs (the first 3 of the 5 budget runs). Times are medians in ms, cpu is the load before and after the row in percent. The machine was busy from outside the project.

Repo at 5e236d4 (66 proposals, 2838 nodes):

| row | run 1 | run 2 | run 3 | node renders | wire renders | drawn nodes / wires |
| --- | --- | --- | --- | --- | --- | --- |
| a select (target 100) | 653 (cpu 57/57) | 719 (87/100) | 702 (83/91) | 2861 | 8 | 23 / 4 |
| b settle after select | 1329 | 1454 | 1454 | | | |
| c unfold spec-driven-loop, 16 (target 400) | 1283 (69/100) | 1449 (100/85) | 1417 (82/79) | 2879 | 8 | 25 / 4 |
| c fold | 1293 | 1309 | 1351 | 2861 | 4 | 23 / 4 |
| d open in place (target 400) | 1482 (63/55) | 1456 (84/100) | 1453 (76/100) | 2863 | 12 | 24 / 4 |
| d close | 1316 | 1332 | 1462 | 2863 | 12 | 24 / 4 |
| e one-title update (target 200) | 1722 (85/100) | 1512 (97/100) | 1655 (99/100) | 2863 | 4 | 24 / 4 |
| f pan, longest frame (target 50) | 17, none over 50 (71/62) | 17 (100/100) | 17 (71/71) | | | |

Row e on the repo: the fetch of `graph.json` takes 695 to 827 ms for 1,988,096 bytes, the parse 24 to 34 ms. Part D's condition (fetch and parse over 50 ms) holds already before part B.

Example (calculator, 40 proposals), 3 runs: select 10 to 12 ms, settle 12 to 14, unfold 47 to 54, fold 14 to 15, open 13 to 16, close 12 to 15, update 9 to 12 (fetch 1 to 2, parse 1, 29,283 bytes), pan longest 17. Renders: 18 per select, fold, open, close and update, 61 per unfold, no wire drawn. Every target met on the example.

What moved between runs and what did not: every count of every click was the same in all 5 budget runs. Times moved by up to about 15 percent with the load, and every repo time missed its target by 3 to 9 times. The pan never had a frame over 50 ms. Within a row the wire renders differ between clicks (4 or 8 on an unfold, 8 or 12 on an open), the same way in every run, so the limit is the most in one click.

### Part B

The cause, confirmed in React Flow's own source (`@xyflow/system` 0.0.76 under `@xyflow/react` 12.10.2, `adoptUserNodes` in `packages/system/src/utils/store.ts` and `getNodesInside` in `packages/system/src/utils/graph.ts`, read on the xyflow repo, the local copy under `node_modules` was not readable from the builder's shell):
- `adoptUserNodes` keeps the internal node only when `checkEquality` is on (the store's `setNodes` turns it on) and the node handed in is the same object as last time (`userNode === internalNode.internals.userNode`). Otherwise it builds a new internal node: `measured` comes only from the object handed in, and the pin boxes (`handleBounds`) are carried over only when that object has `measured` itself. The page's nodes never carry `measured`, so a new object loses both.
- The visible-node filter (`useVisibleNodeIds`, `getNodesInside(nodeLookup, view, transform, true)`) sets `forceInitialRender = !node.internals.handleBounds` and keeps such a node whatever the view, so it can be measured.
- So every node handed in as a new object is mounted, measured and dropped again, on or off screen. The guess of part A holds: the page gave every node a new object on every click (`stacked` spreads every node), and that is the 2815 code nodes that come and go.
- `applyNodeChanges` keeps the object of every node it does not change (checked in `packages/webview/tests/same-objects.test.ts`), so the click itself was not the problem, the canvas was.

What was built (`W/` is `packages/webview/src/`):
- `W/graph/same-objects.ts`: `keepShallow` (the old object where the new one is built from the same parts), `keepEqual` (the old object where the new one is equal by value, the old list when nothing changed), `onlySelectionDiffers`. Unit tests in `packages/webview/tests/same-objects.test.ts` (10, run 5 times).
- Step 5: `stacked` and `wires` in `W/graph/GraphCanvas.tsx` go through `keepShallow`, so a click hands React Flow two new node objects, not 2838.
- Step 7: the canvas keeps a `base` node list that ignores selection. The wire plan, the drop rules (`ends`) and the box set are worked out from it, so a click works none of them out again and the pin table (a context every node reads) stays the same object.
- Step 6: every node type and the wire are wrapped in `memo` in the type maps. The hover is a small holder (`hoverHolder` in `W/graph/edges/wire-context.ts`) a wire subscribes to with a boolean, so a hover no longer draws every wire. The bar, the legend, the problems and the agents panels read `useGraphNodesBesidesSelection` (`W/store/selectors.ts`), which gives back the list they had on a click.
- Step 8 and step 4 in one place: `setGraph` in `W/store/graph-slice.ts` runs `keepEqual` on the nodes and the wires. Every new graph goes through it (a click, a fold, an open, a live update, the first load), so nothing in the loader or the layout changed.
- Reuse: React Flow's own rules (memo, same objects) adopted, `applyNodeChanges` adopted as it was. `useShallow` of zustand skipped: the panels need "equal but for the selection", not shallow equal, and a shallow compare of 2838 items is what `onlySelectionDiffers` does anyway. `fast-deep-equal` and the like skipped: no new dependency in this part, and `deepEqual` here is 20 lines that treat a Set or a Map as changed, so a change inside one is never missed.

What each step bought, the repo graph, select row (node renders per select, median ms on a busy machine):

| step | node renders | wire renders | select median | settle |
| --- | --- | --- | --- | --- |
| base | 2861 | 8 | 743 | 1512 |
| 5 same objects in the canvas | 2-4 | 5-10 | 29 | |
| 7 the plan not worked out again | 2-4 | 5-10 | 19 | |
| 6 memo, hover holder, panel selector | 2-4 | 0-5 | 17 | |
| 8 the store keeps equal objects | 2-4 | 0-5 | 18 | 21 |

A select renders 2 to 4 node components: the node selected and the one deselected, in some clicks twice (why twice was not looked into). The wire renders are 0 to 5 of the 4 drawn wires (which ones was not looked into).

The live update after step 8: 2 node renders (the label's node, twice), was 2863, and 713 ms from the event to the label, of which the fetch is 624 (part D's condition holds). Unfold, fold, open and close still render about 2820 on the repo. Every code node there gets a new object by value: the code block moves when the spec block changes size (`e2e-fold` prints it, "code block: 2790 drawn nodes dropped 1962 px" on the unfold of concept-spec-driven-loop), so React Flow mounts them all to measure them. That fits the rule of step 10 (the nodes whose place changed), but it is most of the time left. Two ways on, neither done here: hand React Flow the size it measured (`measured`) with a node whose size did not change, so a moved node off screen stays unmounted, or have the layout keep the code block in place. The second is the layout lane's ground.

"After B", on the lane head, 3 runs (the first 3 of 5 budget runs, all 5 passed with the same counts), the machine busy from outside the project as before. Repo at 5e236d4, times are medians in ms, cpu the load before and after:

| row | run 1 | run 2 | run 3 | node renders (before) | wire renders (before) | drawn nodes / wires |
| --- | --- | --- | --- | --- | --- | --- |
| a select (target 100) | 16 (93/93) | 18 (100/65) | 17 (66/79) | 2-4 (2861) | 0-5 (8) | 23 / 4 |
| b settle after select | 20 | 22 | 21 | | | |
| c unfold (target 400) | 1465 (88/99) | 1410 (100/82) | 1443 (68/99) | 2834 (2879) | 0 (8) | 25 / 4 |
| c fold | 1430 | 1450 | 1425 | 2816 (2861) | 0 (4) | 23 / 4 |
| d open in place (target 400) | 1541 (91/87) | 1564 (100/100) | 1394 (100/96) | 2822 (2863) | 1 (12) | 24 / 4 |
| d close | 1508 | 1457 | 1286 | 2822 (2863) | 1 (12) | 24 / 4 |
| e one-title update (target 200) | 924 (100/93) | 937 (74/100) | 643 (47/60) | 2 (2863) | 4 (4) | 24 / 4 |
| f pan, longest frame (target 50) | 17 | 17 | 17 | | | |

Row e: the fetch is 567 to 833 ms of it, the parse 24 to 47, so the update is now almost all fetch, which is part D. Example, run 3 (the counts the same in every run): select 6 ms, settle 7, unfold 53, fold 12, open and close 13, update 11. Renders: 2-4 per select (was 18), 52 per unfold (61), 9 per fold (18), 17 per open and close (18), 2 per update (18).

Nothing shows stale (step 9). Each kind of change after a live update with no reload, and the step that proves it:
- a label: `e2e-live`, "ok label". A status mark: `e2e-live`, "ok flip", and `e2e-glance`, "ok follows".
- a drift mark: `e2e-drift-marks`, "ok changed report", "ok stale" and "ok removed".
- the robot: `e2e-glance`, "ok robot follows", new in this part (the robot check again after the accept's update).
- a fold count: `e2e-fold`, "ok live update", and `e2e-inferred`, "ok count in view".
- an agent at work: `e2e-agents-view`, "ok one lane", "ok idle" and "ok removal".
- a problem: `e2e-live`, "ok broken spec".
- a wire added and taken away: `e2e-edit`, "ok wires" (the wire drawn after the connect's update, gone after the undo's).

Every end-to-end script but `e2e-extension` passed once on the lane head (4423082): live, edit, inferred, glance, wires, drift-marks, agents, agents-view, fold, nested, readable. They ran beside the budget runs on a busy machine. `e2e-fold` printed an unfold median of 1423 ms and `e2e-nested` a click to settled of 1485 ms, both under their 1500 limit but without room: those two still render the code block, see above.

### Part B, round 2

The guess held: a node handed in with `measured` keeps its pin boxes, and an off-screen node with pin boxes stays unmounted. No `width`, `height` or `initialWidth` was needed. One change, one run of the repo rows (cpu 100 percent the whole run): unfold 2834 node renders to 19 and 1508 ms to 73, fold 2816 to 1, open and close 2822 to 5, select and update as before.

Why it is enough, from the source (`@xyflow/system` 0.0.76): `adoptUserNodes` builds a new internal node for a new object, takes `measured` from that object, and keeps the old `handleBounds` when the object has `measured`. `getNodesInside` forces a node into the drawn set only when it has no `handleBounds`. `updateNodeInternals` measures a mounted node again when its size differs from `measured` or it has no pin boxes, so a node in the window is always put right by react flow's own observer.

What was built:
- `keepMoved` in `W/graph/same-objects.ts`, in place of `keepShallow` for the canvas's nodes. A node built from the same parts keeps its old object, as before (a size it carries is not counted as a difference). A node equal by value on every field but `position` gets a new object with the size react flow measured. Anything else (title, size, parent, look, a new node, a node not measured yet) gets no size, so react flow measures it again. Unit tests in `packages/webview/tests/same-objects.test.ts` (5 new, 15 in the file, run 5 times).
- The size comes from react flow's own store, `getInternalNode(id).measured` through the instance the canvas already holds. The store's node objects stay as they are. Reuse: react flow's own `measured` contract adopted. The `dimensions` changes through `onNodesChange` skipped: a node whose size did not change sends none, so a map fed by them would miss sizes react flow already has.
- The stale case, row s of `tools/e2e-speed.mjs` (repo graph): a spec node with a drawn wire is panned outside the window, its title changed on disk to one that wraps, and after the update it is brought back. Its box must have grown and each wire end must sit against its pin as before, within 1.5 flow units.
- Found on the way: a spec node inside a concept keeps the height the layout gave it on a live update of the same shape (`mergeGraphUpdate`), so a title one line longer does not grow the box until the next layout. Row s therefore uses a title long enough to need the room, and failed loudly ("the new title did not grow the box") until it did. A title with ": " in it breaks the spec's frontmatter, so the probe title has none.
- Why a moved node with a wrong size could not stay wrong in the window: react flow observes every mounted node and measures it on mount, so a stale size could only live on a node outside the window (its wire ends, the minimap). `keepMoved` hands a size only where nothing but the place changed.

Row s on the repo, all 5 budget runs: constraint-event-log-projection-is-deterministic, height 62 to 116, its wire end 0 flow units off where it was against the pin.

"After B, round 2", on the lane head, 3 runs (the first 3 of 5 budget runs, all 5 passed with the same counts). The end-to-end scripts ran beside them, so the machine was busier than for "after B". Repo at 5e236d4, medians in ms, cpu the load before and after:

| row | run 1 | run 2 | run 3 | after B (median of 3) | node renders (after B) | wire renders | drawn nodes / wires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| a select (target 100) | 18 (100/91) | 17 (68/63) | 19 (90/87) | 17 | 2-4 (2-4) | 0-5 | 23 / 4 |
| c unfold (target 400) | 72 (66/96) | 71 (76/79) | 76 (100/94) | 1443 | 19 (2834) | 0 | 25 / 4 |
| c fold | 51 | 47 | 50 | 1430 | 1 (2816) | 0 | 23 / 4 |
| d open in place (target 400) | 64 (94/82) | 62 (40/87) | 68 (83/91) | 1541 | 5 (2822) | 1 | 24 / 4 |
| d close | 67 | 58 | 59 | 1457 | 5 (2822) | 1 | 24 / 4 |
| e one-title update (target 200) | 738 (88/70) | 694 (55/76) | 813 (73/96) | 924 | 2 (2) | 4 | 24 / 4 |
| f pan, longest frame (target 50) | 17 | 17 | 17 | 17 | | | |

Every target but row e is met on the repo now. Row e is the fetch of `graph.json` (594 to 720 ms of it), part D. Example, the same in all runs: unfold 43 to 50 ms and 45 renders (was 52), fold 2 (9), open and close 13 ms and 7 renders (17). The limits in `tools/e2e-speed.mjs` for unfold, fold, open and close are these counts plus 10 percent, rounded up: repo 21, 2, 6, 6, example 50, 3, 8, 8.

`e2e-fold` prints an unfold median of 116 and 120 ms (was 1423), `e2e-nested` a click to settled median of 184 ms (was 1485), both against their limit of 1500.

### Part C

The version: `@xyflow/react` 13.0.3, the newest stable on npm on 2026-12-08 (`latest` tag, a `next` tag stays on 13.0.0-next.4). Licence MIT, the same as 12. It brings `@xyflow/system` 1.0.1 (MIT), `react-compiler-runtime` 1.0.0 (the package is built with the React Compiler) and its own zustand 5.1.0 in place of 4.5.7. It wants React 18 or newer and node 20 or newer: the repo has React 18.3.1 and node 22. The page's own zustand stays 5.0.12. pnpm also pointed vitest's mocker at the `@types/node` 22 copy of vite in the lockfile, no version moved.

Read first: the migration guide (reactflow.dev, learn, troubleshooting, migrate to v13), the react package changelog and the releases on the xyflow repo. Where they are silent, the 13.0.3 and system 1.0.1 packages from npm, read side by side with 12.10.2 and system 0.0.76.

The recipe, each breaking change of 13 that touches a file of ours (`W/` is `packages/webview/src/`):
1. `useStore` is gone, split into `useNodesStore`, `useEdgesStore`, `useViewportStore`, `useOptionsStore`, `useConnectionStore` and `useSelectionStore`. Ours: `W/graph/GraphCanvas.tsx` (`KeepInView`, `KeepPickInView` and `PageFitter` read width and height from the viewport store, `panZoom` from the options store, `nodeLookup` and `nodes` from the nodes store) and `W/graph/edges/WireEdge.tsx` (`nodeLookup` from the nodes store). Every selector here gives a number or a boolean, so the dropped equality function is not missed.
2. `onNodesChange` gets a `NodeChangeset`, not an array, and `applyNodeChanges` is no longer exported. The changeset is iterable and has `toArray`, `getByType` and `applyTo`. Ours: `handleNodesChange` in `W/graph/GraphCanvas.tsx` (passes the changes that are not a position on as a new changeset), `onSelectionChange` in `W/app/App.tsx` (`getByType('select')`, then `new NodeChangeset(select).applyTo(nodes)`), and the select test in `packages/webview/tests/same-objects.test.ts` (the same asserts on `applyTo`). `applyTo` keeps the object of every node it does not change, read in system 1.0.1 (`applyChanges`), so part B's click still hands over two new objects.
3. The change types are renamed (`NodeSelectionChange` is `SelectionChange`). Ours: `W/app/App.tsx`, the import only.
4. A bare number in `fitViewOptions.padding` is now px, it was a ratio. Ours: the context menu's fit (`FIT_VIEW_OPTIONS` in `W/graph/GraphCanvas.tsx`, used by `W/graph/ContextMenu.tsx`), 0.2 would have become 0 px. `rfPadding` in `W/graph/fit-model.ts` turns the ratio in `FIT_TUNING` into the percent that gives 12's px, tested on every side up to 8000 px in `packages/webview/tests/readable.test.ts`. The first view and F do not use react flow's fit (`pageFit` has its own rounding), so they are untouched.
5. `onNodeDragStop` hands the DOM `MouseEvent | TouchEvent`, not React's mouse event. Ours: `handleDragStop` in `W/graph/GraphCanvas.tsx` reads the point from `changedTouches` on a touch, the way `handleConnectEnd` already did.
6. The `colorMode` prop is gone, the default follows the system, and the styles use `light-dark()`. 12's default was light. Ours: `forceColorMode="light"` on the canvas in `W/graph/GraphCanvas.tsx`, so a machine in dark mode draws what it drew on 12.
7. `elevateEdgesOnSelect` defaults to true now, it was false. Ours: set to false on the canvas in `W/graph/GraphCanvas.tsx`, so a selected wire keeps its place in the draw order.
8. `paneClickDistance` is replaced by `paneDragThreshold`, default 1, and a press on the pane now starts a move (`onMoveStart`) only once the pointer has moved past it. 12 called `onMoveStart` on the press. Not in the migration guide as a change of `onMoveStart`, found by `e2e-fold` and `e2e-nested`: after an accept the view jumped to the readable fit (zoom 1.0 to 0.7), because `handleMoveStart` had not marked the view as moved by the person, so the next change of canvas size fitted again. Ours: `paneDragThreshold={0}` on the canvas in `W/graph/GraphCanvas.tsx`, which in system 1.0.1 starts the move on the press as 12 did. A separate commit (5d689b4), the jump was found after the upgrade commit (0d44153) was pushed, so taking 13 back is a revert of both.

Breaking changes that do not touch us: the styles move into `@layer xyflow`, so every rule of ours outside a layer (tailwind's base included) now wins over react flow's whatever its specificity (not checked rule by rule, the boxes and the frames below show no change), `@xyflow/react/style.css` as a new path (the old `dist/style.css` still works), `paneClickDistance` and `nodeClickDistance` (not set), `onConnectEnd`'s `to` in flow units (not read), `useHandleConnections` and `getHandleConnections` (not used), the `Handle` type renamed (we use the component), animated viewport calls that resolve `false` when cut short (no caller waits on the answer), the pane cursor on `::before` (not styled), and the removed UMD build. No class name of react flow changed, so no end-to-end selector changed.

What part B leans on, read in system 1.0.1 against 0.0.76: `adoptUserNodes` still keeps the internal node when the same object comes back (`userNode === internalNode.internals.userNode`), `parseHandles` still keeps the old pin boxes when the new object carries `measured`, `getNodesInside` still forces a node into the drawn set only when it has no pin boxes, and `getInternalNode` is still on the instance. So the three things hold, and `--budget` counts say the same.

Home boxes, every drawn node's screen box at the first view at 1440 by 900, on 12 (7aad3c8) and on 13 (0d44153): the example 5 nodes, the repo at `REPO_AT` 22 nodes and 4 wires, and the repo with concept-spec-driven-loop unfolded and intent-agent-runs-are-traceable selected, 8 nodes and 2 wires. 0 boxes differ by more than 1 px, the viewport is the same, and two runs on 12 gave the same boxes, so the measure repeats. The frame pairs look the same by eye: the same nodes, colours, pins, wires, panel and hint, the only difference the name of the temporary folder in the bar. Frames and the scripts that took them are kept outside the repo with the run logs.

"Before C" (7aad3c8) and "after C" (0d44153), 3 runs each of `tools/e2e-speed.mjs`, run back to back about 10 minutes apart, the machine busy from outside the project. Repo at `REPO_AT`, median ms of each run, node renders, cpu the range of the load before and after the rows over the 3 runs:

| row | before C | after C | median of 3, before / after | node renders before / after | cpu before / after |
| --- | --- | --- | --- | --- | --- |
| a select | 19, 16, 18 | 15, 13, 19 | 18 / 15 | 2-4 / 2-4 | 53-88 / 48-100 |
| b settle after select | 23, 20, 22 | 20, 16, 23 | 22 / 20 | | |
| c unfold | 72, 62, 68 | 68, 69, 72 | 68 / 69 | 19 / 19 | 37-85 / 39-100 |
| c fold | 43, 39, 53 | 43, 39, 46 | 43 / 43 | 1 / 1 | |
| d open | 57, 53, 50 | 48, 38, 53 | 53 / 48 | 5 / 5 | 54-70 / 43-100 |
| d close | 54, 41, 49 | 39, 40, 48 | 49 / 40 | 5 / 5 | |
| e one-title update | 42, 45, 41 | 40, 31, 39 | 42 / 39 | 2 / 2 | 52-76 / 56-100 |
| f pan, longest frame | 17, 17, 17 | 17, 17, 50 | 17 / 17 | | 39-83 / 31-100 |

Example, median of 3 before / after: select 6 / 5, unfold 44 / 42, fold 6 / 5, open 14 / 15, close 14 / 15, update 9 / 9, pan 17 / 17, the counts the same (2-4, 45, 2, 7, 7, 2). No row is more than 20 percent slower. The one long pan frame (50 ms, 1 of 205 frames) came in the third run after C with the load at 100 percent the whole run. The 10 pans of the 5 budget runs after C, load 57 to 100 percent, had no frame over 50 ms. The `--budget` counts on 0d44153 equal 12's line for line in all 5 runs.

Checks on 5d689b4: `node tools/verify.mjs all` PASS with 793 tests (792 before, the new one is the padding test). `--budget` 5 of 5 passed, the counts equal 12's in all 5, no pan frame over 50 ms. `e2e-fold`, `e2e-nested`, `e2e-wires` and `e2e-edit` 2 of 2 each, `e2e-readable`, `e2e-live`, `e2e-inferred`, `e2e-glance`, `e2e-drift-marks`, `e2e-agents` and `e2e-agents-view` 1 of 1 each, cpu 48 to 100 percent at their start. On 0d44153 `e2e-fold` and `e2e-nested` had failed on the jump of item 8, `e2e-wires` and `e2e-edit` had passed. `e2e-extension` not run.

Step 9: no helper of part B gets needless. `keepShallow`, `keepEqual` and `keepMoved` lean on the same-object and `measured` contract, which 13 keeps as it was. One helper of ours does: 13 no longer needs a parent before its children in the node array, so `parentsFirst` in `W/graph/layout/nested.ts` (its comment says "react flow wants a parent before its children") could go. Not removed in this part.

### Part D

Measured first, the whole way from a change on disk to the page. The server prints a timing line per phase when started with `INTENTGRAPH_TIMING=1` (`packages/skill/src/live/timing.ts`, off by default, `build()` reports its phases through an optional `onPhase`). The page marks its phases in `window.__igLive` while `window.__igTiming` is set (`packages/webview/src/transport/live-timing.ts`, off it is one boolean check). The measure ran on this repo at `REPO_AT` copied the way `e2e-speed` copies it, 2838 nodes, 5 one-title changes on disk and 5 proposals accepted through the page's own api call. The machine was at 84 to 100 percent cpu from programs outside the project for every run.

"Before D", median ms (range) of 5 runs each:

| phase | one title on disk | one accept |
| --- | --- | --- |
| file write (or accept request) to watcher | 4 (3-5) | 16 (14-25) |
| quiet window of the batcher (`quietMs`) | 309 (302-311) | 312 (310-324) |
| read the spec | 48 (25-182) | 37 (29-141) |
| list the code files | 966 (534-1198) | 626 (295-816) |
| walk the code (read, tree-sitter, symbols) | 12321 (11281-13298) | 9337 (8073-10107) |
| read the anchors | 84 (39-127) | 48 (20-90) |
| compose the live graph | 135 (107-146) | 110 (104-131) |
| turn it into text | 18 (17-23) | 19 (17-22) |
| flush to the event sent, all of the above | 13209 (12051-14780) | 10059 (8701-11123) |
| event to the page | 2 (1-3) | 2 (1-13) |
| page asks for graph.json to the headers | 901 (755-1092) | 918 (562-1217) |
| of that, the server answering once the request arrived | 16 (15-31) | 16 |
| parse 1,986,048 bytes | 25 (22-147) | 32 (21-105) |
| convert, merge and fold | 16 | 11 |
| place | 3 (kept) | 126 (laid out) |
| store, then to the label drawn | 9 + 61 | 7 + 45 |
| event to drawn | 1136 (864-1185) | 1510 (782-2162) |
| file write to drawn | 14699 (13225-16093) | 11558 (10845-13613) |

What it says:
- The guess holds and is larger than thought: every change walks all the code again, 8 to 13 s on a loaded machine, for a change that touched one spec file. That is the 15 to 17 s accept a verifier saw.
- The 0.9 s "fetch" is not the server answering (16 ms) and not the bytes: the request reaches the server's handler about 0.9 s after the page sends it. The server's event loop is busy right after the rebuild. Not proven what with, a garbage collection after the walk is the likely one. It goes or stays with the walk, the next measure tells.
- The page's own part after the bytes is about 110 ms on a title (parse, convert, merge, store, draw) and about 230 ms on an accept (the layout runs).

What was cut, largest first, each measured again before the next:
1. The walk. `packages/skill/src/live/graph-source.ts` keeps the spec side and the code side of the build apart: a spec change reads the spec and its anchors again and keeps the code, a code change keeps the spec and parses only the files whose bytes changed (a cache by path and content hash). `build()` in `packages/skill/src/build-graph.ts` is now three parts, `buildSpecPart`, `buildCodePart` (an optional cache) and `joinParts`, and gives what it gave before to every other caller. Proof: `packages/skill/tests/live-graph-source.test.ts`, fast-check, 25 runs of up to 5 batches of title, body, new, broken and deleted spec files and changed, new and deleted code files, each batch equal to `build()` from scratch node for node and edge for edge. A mutation (a code change not rebuilding the code) fails it. With the walk gone, the 0.9 s before the page's request reached the server went too: write to drawn 14699 ms became 546, event to drawn 1136 became 101.
2. The fetch. The `graph` event carries what changed since the version before (`packages/skill/src/live/graph-patch.ts`): nodes and wires to put by id (a new one says which id it follows), ids to drop, the top-level fields that changed, and the base version. The server works it out against the last graph it sent, by id and by its text. The page (`packages/webview/src/transport/graph-patch.ts`, the live hook in `App.tsx`) applies it onto the graph it applied last and goes on through `applyGraphUpdate` as before. It fetches the whole `graph.json` on the first load, on a missed version, when its patch does not fit, and when the event has no patch: the server sends none when the items both graphs hold change order or more than `patchMaxItems` (500, `live/tuning.ts`) changed. `graph.json` is still served whole, made only when asked for. Wires now have ids from their kind and ends (`exportShape` in `compose.ts`), the builder's ulids were new on every parse and would have looked like every wire changed. Proof: `packages/skill/tests/live-graph-patch.test.ts`, fast-check, 25 runs of up to 5 batches of the changes above plus a wire added and taken away, a proposal coming and one accepted: after each batch the graph the page holds by patches equals the live graph composed fresh from a whole build, and more than 20 steps must go by patch. A mutation (a changed node not put in place) fails it. On the page `e2e-speed` row e reloads after its 5 updates by id and compares every node drawn before and after: text, data, aria-label and title attributes.
3. Compose built the graph as text and parsed it back (`JSON.parse(toGraphJson(...))`). It builds the same objects straight now: 135 ms became about 45. A test holds it to what the round trip gave, edge ids aside.
4. The quiet window of the batcher, `quietMs` in `live/tuning.ts`, 300 to 100. Once the rebuild got cheap it was the largest piece left, 309 of 546 ms from the write to the label drawn. A save's events come within a few ms of each other, the content hash gate still skips a save that ends with the same bytes, and a second rebuild now costs about 100 ms. Back to 300 is one edit.

"After D", the same measure, 3 runs each, cpu 46 to 79 percent. Median ms (range):

| phase | title before | title after | accept before | accept after |
| --- | --- | --- | --- | --- |
| write (or accept request) to watcher | 4 | 3 (2-5) | 16 | 20 (12-26) |
| quiet window | 309 | 113 (101-115) | 312 | 113 (109-122) |
| read the spec, the anchors | 48, 84 | 29, 18 | 37, 48 | 21, 19 |
| list and walk the code | 966 + 12321 | not run | 626 + 9337 | not run |
| compose | 135 | 42 (38-43) | 110 | 51 (45-55) |
| diff (was: text) | 18 | 17 (14-20) | 19 | 18 (18-19) |
| fetch and parse on the page (now: apply the patch) | 901 + 25 | 1 (1-2) | 918 + 32 | 2 |
| convert, merge, place, store | 28 | 20 | 125 | 98 (the layout 86) |
| store to drawn | 61 | 27 (14-43) | 45 | 28 (26-690) |
| event to drawn | 1136 | 47 (35-63) | 1510 | 148 (124-788) |
| write to drawn | 14699 | 272 (257-283) | 11558 | 431 (374-1018) |
| bytes per update | 1,986,048 | 2,022 | 1,989,016 | 4,790 |

Targets on this repo's graph, a one-title change: within 200 ms of the event, met (47). Within 500 ms of the file write, met (272). An accept also lands within both, but for one run in three where the page took 690 ms to draw after the store (the accept lays the graph out again, the code block moves and React Flow mounts it, see part B).

Left over 50 ms: the quiet window (100, a wait on purpose), the layout of an accept on the page (86, ELK is not this lane's) and compose on an accept (51 at most). Not cut: the spec is read twice (the parse and the anchors, about 20 ms each), and the diff turns every node into text (17 ms).

`tools/e2e-speed.mjs` row e now prints the write to the event (the server's side) and the write to the label beside the event to the label, the bytes per update (the event and any fetch), and checks the reload. `--budget` bounds the bytes of a one-title update at 3051 on the repo and 932 on the example (measured 2034 and 621, plus 50 percent), and prints the 500 ms write-to-label target. Three budget runs on the part's head, all passed: repo event to label 38 to 39 ms, write to event 238 to 260, write to label 279 to 296, 2034 bytes, 2 node and 1 wire renders per update (was 4 wires: the wire ids no longer change), 5 of 5 updates by patch, the reload drew the same 24 nodes the same way. Example: 8 to 15 ms, write to label 131 to 139, 621 bytes.

Reuse: JSON Patch (RFC 6902, `fast-json-patch`) skipped, its operations go by array index and the page holds nodes by id, and it would be a new dependency. A list of puts and drops by id is 30 lines on each side. The parse cache of the builder (`parser/cache.ts`) was looked at and kept as it is, the cache here is one level up (what a file gave, not its tree).

Fault found by the verifier: a restarted server counts its versions from 1 again, so the page skipped the hello event when its version equalled the last one seen, never fetched the new graph, and the next patch (base 2) landed on the old graph, which left a wrong title until a reload.
Fix: the server makes a start id once per start, carried by every graph event and by the whole graph as `_live_boot`. The page keeps it with the graph it holds, skips an event only when start id and version both repeat, and fetches the whole graph when an event's start id differs. `e2e-live` has a restart step for it.

## Results

Parts A, B and D are on `day-2` since 2026-12-08 (merge `f9df833`). Part C followed the same day as a merge of its own (`1a61b90`), so it can be taken back alone: see "Part C: results" at the end.

This repo's own graph, 2838 nodes, medians of `tools/e2e-speed.mjs`, before the lane and after parts A, B and D. The counts are the same on a busy and a quiet machine, the times are not.

| What | Before | After | Target |
|---|---|---|---|
| A select, press to drawn | 702 ms, 2861 node renders | 17 ms, 2 to 4 | 100 ms, met |
| An unfold | 1417 ms, 2879 | 72 ms, 19 | 400 ms, met |
| A fold | 1309 ms, 2861 | 50 ms, 1 | |
| An open in place | 1456 ms, 2863 | 64 ms, 5 | 400 ms, met |
| A close | 1332 ms, 2863 | 59 ms, 5 | |
| One title changed on disk, the event to the label drawn | 1655 ms, 2863 | 47 ms, 2 | 200 ms, met |
| The same, the file write to the label drawn | 14 699 ms | 272 ms | 500 ms, met |
| Bytes the page gets per update | 1 986 048 | 2 034 | |
| A pan, longest frame | 17 ms | 17 ms | 50 ms, met before and after |

Three causes, one per part:

- A node handed to React Flow as a new object lost its measured pin boxes, and a node without them is mounted whatever the view. Every click made 2861 new objects. Now a node that did not change is the same object.
- An unfold moves the code block, so every code node did change: its place. A node that only moved now carries the size React Flow measured, and stays unmounted outside the window.
- The server walked all the code again on every change (8 to 13 s on this repo) and the page fetched the whole graph (2 MB). Now a spec change keeps the code, a code change parses only the changed files, and the event carries what changed by id.

## Orchestrator's check

Gates, each on a committed head in a checkout of its own, the CPU load beside every run:

| Head | Runs | Result |
|---|---|---|
| Part A, `7cc4344` | verify, the speed budget 3 times, readable, live, edit | 7 of 7, 754 tests |
| Part B with its second round, `2de4911` | verify, budget 3, fold 2, nested 2, readable 2, eight other scripts | 18 of 18, 785 tests |
| Parts A, B and D, `7aad3c8` | verify, budget 3, fold 2, nested 2, readable 2, live 2, edit 2, six other scripts | 20 of 20, 792 tests |
| With the restart fix, `d3c7d36` | verify, budget 2, live 3, eleven other scripts | 16 of 16, 801 tests |
| Merged into `day-2`, `f9df833` | verify, budget, live, fold, nested. Its code equals `d3c7d36` line for line | 5 of 5, 801 tests |

`e2e-fold` and `e2e-nested` failed their 1500 ms bounds about every second run earlier that night on a busy machine. Since part B's second round they measure about 120 and 184 ms and passed every run.

Fresh verifiers who did not build it ran held-back checks on the real page, base and head side by side. The first two stopped early, so the page checks took three passes.

| Check | Verdict | Numbers |
|---|---|---|
| A select on 9 nodes, the verifier's own clock | measured | to the ring 26 ms median and 50 worst, base 741 and 1097. Settled 30 ms, base 1221. Node elements touched 1 to 2, base 12 to 265 |
| Unfold, fold, open, close | measured | 60 to 90, 40 to 60, 45 to 55, 35 to 50 ms. Base 1.2 to 1.5 s each |
| Pan and wheel | measured | 0 frames over 50 ms on both |
| Plain live updates with no reload: title, body, new file, deleted file, accept, undo | pass | all show, on both |
| One ring at a time on 5 nodes, Ctrl-click two, empty click, Escape, a ring through a live update | pass | |
| A node outside the window gets a 3 line title, then a short one | pass | the box has the fresh height, wire ends at most 2.2 px off its pins. The base still showed the old box after 4 s |
| Unfold, fold, unfold again, pan to the code block | pass | the third state equals the first in all 2855 nodes, head equals base in every place and size, 20 drawn code nodes sit where their data says |
| Drag an intent into another concept | measured | 0 of 122 frames over 50 ms, base 24 of 217 with one of 1683 ms. The same parent on disk |
| A wire dragged and undone, hover, focus, rename by double click, resize to 700 wide and back | pass | |
| Marks from a test, a drift report and an agent lane | pass | equal to a fresh page |
| Ten clicks 50 ms apart, then unfold, fold, unfold, select, Escape, F | pass | equals a fresh page in 2868 nodes, 0 console errors |
| The budget guards: every node made a new object again on purpose | pass | the budget run fails with exit 1 and names the counts (a select 16 over 6) |
| Scope, asserts, the counter writes nothing when off, memory after 30 selects | pass | |

Part D, the server's side, each step compared with a fresh page and no reload:

| Check | Verdict | Numbers |
|---|---|---|
| 6 code changes: a function added, renamed, deleted, a file added, renamed, deleted | pass | patches of 3 to 10 items |
| 6 spec changes, a broken file and its fix, a half-saved file | pass | the problems text equals a fresh page |
| A missed event, two pages on one server | pass | |
| 800 files deleted at once, 30 files written in one burst | pass | a whole fetch, and one patch of 80 items |
| 3 accepts, 1 dismiss, 2 undos | pass | through the api, patches of 365 to 4907 bytes |
| A title, the file write to drawn | measured | 297 to 365 ms, base 12 998 to 14 771 |
| The first view | pass | places of 3045 nodes, 0 differ. `graph.json` equal by nodes and by wire kind and ends |
| **A server restart** | **fail, then fixed** | the new server reached the version the page saw last, the page skipped its first event and kept the old graph, and the next patch landed on it. Every event and the graph now carry a start id. The verifier's script against the fix: new titles on the page 3.4 s after the restart, equal to a fresh page, and after one more change too |

Frames, kept with the run records and not in git. Seen by the orchestrator:

- The first view on base and head: **the same picture**.
- A node retitled with three lines while outside the window, then brought into view: **works**, the box is taller and the wire ends on its pin.
- The code block after unfold, fold, unfold, zoomed until the titles read: **works**, wires end on pins. One symbol box lies over a file box, on the base too (see [[Known]]).

Not verified: `e2e-extension` and the panel in VS Code with updates by id, a selected wire through a live update, touch, the growth of the server's memory over a long day.

## Part C: results

React Flow 13.0.3 (MIT) is in, on `day-2` since 2026-12-08 (merge `1a61b90`). It measures the same as 12: no gain, no loss.

| What, on this repo's graph | 12 | 13 |
|---|---|---|
| A select | 18 ms, 2 to 4 node renders | 15 ms, 2 to 4 |
| An unfold | 68 ms, 19 | 69 ms, 19 |
| A fold | 43 ms, 1 | 43 ms, 1 |
| An open in place | 53 ms, 5 | 48 ms, 5 |
| One title changed on disk, the event to the label | 42 ms, 2 | 39 ms, 2 |
| Home boxes that moved | | 0 |
| The built page's main script | 1 946 773 bytes | 2 016 838 (3.6 percent more) |

Gates: the branch head with the lane's code `d40cded` 21 of 21, 802 tests. With the box select fix `e27774e` 13 of 13. Merged into `day-2`, `1a61b90`, 6 of 6, 802 tests, its code equal to `e27774e` line for line.

A fresh verifier ran 18 held-back checks with 13 and 12 side by side, 60 minutes by the clock:

| Check | Verdict |
|---|---|
| A 300 px drag of the canvas, a click on it, wobbles of 1 to 6 px | the same |
| 10 wheel steps, the zoom after each and the point under the mouse, the zoom limits | the same |
| The first view and F at 1440, 700 and 480 on two graphs | 60 values, 0 differ |
| Select by click and with Ctrl, a node drag, a drop into another concept, a wire drag and its line mid-drag | the same |
| The three right-click menus, the arrows, Delete and Backspace on a declared node (nothing written), Tab over 8 stops | the same |
| What is drawn over what, a selected wire, colour preference dark and light | the same |
| 5 accepts by Enter, the view | 0 px on both |
| The console | 0 warnings on both |
| Touch: a finger drag, a tap | the same. A real pinch not proven |
| **A Shift box select near the canvas edge** | **differed, fixed**: 13 pans the view by itself within about 40 px of the edge (165 px at 30 px from it), 12 did not. `autoPanOnSelection` is off now, and `e2e-edit` holds it: a box select at 15 px moves the view 0 px, a node drag there still pans |
| Pixels, 11 pairs | the background dot grid sits 1 px off on 13, 0.10 to 0.13 percent of pixels, not visible by eye. Nothing else |
| The minimap | not proven: it is switched off in tuning on both |

Frames seen by the orchestrator: this repo with a concept unfolded and an intent selected, on 12 and on 13: **the same picture**.

Taking it back: revert the merge `1a61b90`, then `pnpm install`.
