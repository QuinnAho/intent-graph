---
lane: fast-click
branch: fast-click
worktree: .wt/fast-click
status: go, starts after lanes 21 and 23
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

## Results

## Orchestrator's check
