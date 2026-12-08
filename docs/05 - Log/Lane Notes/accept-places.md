---
lane: accept-places
branch: accept-places
worktree: .wt/accept-places
status: on day-2 since 2026-12-08 (merge b360c5e), not on main
go: owner, 2026-12-08 (call 26 of the Board, under a yes to everything open that night, to be confirmed)
---
# Lane 23: places that stay put through an accept

## The ask

Call 26 of the Board, the recommended side. Lane 19 keeps the view still after an accept, but the boxes themselves jump: the first layout is worked out again after every accept and at some counts gives the concept another shape. With 8 proposals the concept went from 498 to 938 px wide on the second accept and back on the fourth, the intents changed columns, 10 boxes moved on every accept, and a pan rule then moved the view 528 px. Lane 18 made an unfold move only what it must. An accept needs the same.

What a person should see after this lane: accept eight proposals one after the other, and each time the new intent takes its place, what stands under it moves down by one box, and nothing else moves.

## What exists (read these, not the whole tree)

Read on 2026-12-08 at `435a0db`. `W/` is `packages/webview/src/`. Read the builder notes of [[steady-boxes]] and the last twelve lines of the builder notes of [[next-proposal]] first.

- **Keep or work out again** is one line: `applyGraphUpdate` in `W/transport/graph-json-loader.ts:181`, line 194: `merged.needsLayout || rowsMoved ? applyLayout(...) : parentsFirst(keepBoxPlace(...))`.
- **`needsLayout`** is `!sameShape` (`W/transport/graph-merge.ts:14-20` and 42): the node count, the edge count, the set of node ids, and the edges by source, target and kind. An accept swaps a proposal's id for an intent's id, so the shape differs and the whole `applyLayout` runs.
- **The first layout**: `applyLayout` (`graph-json-loader.ts:326`) calls `splitHome` (416) and `layoutBlock` (403) per block, which calls `layoutNested` (`W/graph/layout/nested.ts:43`) when the cache has nothing. ELK is called in `runLayout` (`W/graph/layout/index.ts:75`) with the options at lines 31-37, numbers from `LAYOUT_TUNING` (`W/graph/view-tuning.ts:179`): layered, direction RIGHT, 64 between nodes, 120 between layers, padding 30. No aspect ratio, wrapping or packing option is set by us.
- **Where a new intent lands**: it is declared, so it is in band 0 (`bandOf`, `graph-json-loader.ts:337`). ELK places that band (`nested.ts:93-109`), above the fold row and the proposals. Its row and column are whatever ELK gives. No code of ours fixes them.
- **Wires into the layout**: `hoistEdges` (`nested.ts:123`) hands wires to the level they order.
- **The steady rule of lane 18**: `steadyLayout` (`W/graph/layout/steady.ts:55`) and `pushApart` (`W/graph/layout/push-apart.ts:36`), numbers in `STEADY_TUNING` (`view-tuning.ts:43-57`: gap 64, 24 rows a column, 64 between columns, 32 between rows). Home is the layout with every fold and intent closed, the only ELK run, cached. A box is never smaller than at home. Boxes that overlap give way down or right, never up or left. Proposals stand under the declared children. It covers a fold and an open, not a change of which nodes exist. `columnsOf` (`steady.ts:49`) packs unfolded proposals into columns by arithmetic.
- **The pan**: `KeepInView` (`W/graph/GraphCanvas.tsx:98`) for a person's click, `KeepPickInView` (134) for a node the page picked. Both use `viewToClearPanel` (`W/graph/keep-in-view.ts:30`), which asks for the whole box inside `freeArea` (17) and centres it when it is not. Numbers in `PANEL_TUNING` (`view-tuning.ts:206`). A page pick is `viewPick`, set by `pickInView` (`W/store/ui-slice.ts:181`).
- **Checks today**: `packages/webview/tests/keep-in-view.test.ts` (12-35 the rule, 39-58 pin the fourth accept to y -102), `steady-layout.test.ts`, `push-apart.test.ts`, `graph-json-loader.test.ts` (about 187). `viewProblem` (`tools/e2e-select-probe.mjs:86`) lets the view move only when the node did not stand clear, used in `e2e-readable.mjs:595`, `e2e-fold.mjs:513` and `e2e-inferred.mjs:341, 399, 413`. Node places across an accept are printed at `e2e-readable.mjs:608` and not bounded. No unit test covers places across an accept.

## Scope

Find the cause first:

1. A probe on a copy of the example with 8 proposals in one concept, titles of 29 to 87 characters. For each of 5 accepts, log what ELK was handed at the concept's level (children, sizes, wires) and what it gave back, and the concept's box. Say which step makes the second column. The orchestrator's guess, to prove or refute with numbers before any change: children that no wire joins are separate components for ELK, and it packs separate components into rows and columns by an aspect ratio, so the shape flips as the count or the heights change. Write the finding in the builder notes. If the guess is wrong, say what it is.

The rule:

2. Adding one declared intent to a concept, or taking one away, moves only what must move. Its column keeps its x. The boxes under it in that column move by its height plus the gap. The concept grows or shrinks by that, and neighbours give way by the steady rule. No other box changes its column. The concept's width changes only when the new box is wider than its column.
3. Live and fresh agree. After any number of accepts a reload gives the same places: 0 boxes differ by more than 1 px.
4. An undo of an accept puts every box back where it stood before the accept, 0 px.
5. The same holds for a dismiss (no declared box moves), an intent added by hand, and a spec file deleted on disk.
6. Take the smallest change that gives 2 to 5. In order of preference: an ELK option at the concept's level, arithmetic of our own for the declared band in the shape of `columnsOf`, the layout's interactive mode fed with the places before. The last one cannot give step 3 by itself, so say so if it is all that works.

The pan:

7. A node the page picked pans the view only when less than half of its box shows in the free area. The share is a number in `PANEL_TUNING` (0.5). A person's own click keeps today's rule, the whole box.

The first view:

8. Print every home box of this repo and of the example (id, x, y, width, height) before and after, with no accept at all. If the fix moves home boxes, that is a change the owner has to see: say how many moved, the size of the largest concept before and after, and whether all 22 declared nodes of this repo still stand in the first view at 1440 by 900. Take frames before and after at the readable start and after F, at 1440 by 900 and 700 by 900.

Checks:

9. Unit tests for the rule: the second to the ninth child added one by one keep their columns, one taken away, an undo.
10. A step in `tools/e2e-readable.mjs` with 8 proposals: 5 accepts by Enter. On each: the view 0 px, the zoom equal, 0 boxes change column, the concept's width equal, and every box that moved is one the rule lets move. Then a reload: 0 boxes differ. Write it as a function of its own near the end of the script.
11. One switch in tuning gives back today's behaviour.
12. Frames under `.runs/frames-lane23/`: the 8 proposals before the first accept, after the second, after the fourth and after the last, same view, at 1440 by 900. Beside them the same four on the lane's base.

## Seams

- Where a new declared box goes is one function. A later rule (by wire order, by a remembered place) replaces that function only.
- The share of step 7 is one number. The docked panel of lane 20 takes the pan away at dock widths and leaves it for the sheet.

## Files the builder may touch

- `packages/webview/src/graph/layout/**`, `graph/keep-in-view.ts`, `graph/view-tuning.ts`, `graph/GraphCanvas.tsx` (`KeepPickInView` only)
- `packages/webview/src/transport/graph-json-loader.ts`, `transport/graph-merge.ts`
- `packages/webview/tests/**`
- `tools/e2e-readable.mjs` (the new step), `tools/e2e-select-probe.mjs` (add only)
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Lane 21 is being built at the same time and touches `graph/nodes/shared/nodeChrome.tsx`, `app/glance-model.ts`, `app/EditPanel.tsx`, `app/Legend.tsx`, one new line in `OVERVIEW_TUNING` of `view-tuning.ts` and the asserts on the pending mark in `e2e-readable.mjs`, `e2e-live.mjs` and `e2e-glance.mjs`: stay out of those. Do not touch `packages/skill/**`, `packages/extension/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. `tools/e2e-readable.mjs`, `e2e-fold.mjs` and `e2e-nested.mjs` pass three times in a row each. Every other end-to-end script passes once.
3. The numbers of steps 1, 2, 3, 4 and 8 are in the builder notes. The frames of steps 8 and 12 exist.
4. No new dependency. An assert is removed only where this note changes the rule it checked, and a new one stands in its place.

## Not in this lane

- Remembering where a person dragged a box.
- The docked panel (lane 20) and anything about speed (lane 22).
- A new look for the first view. If the fix changes it, the frames go to the owner and the lane waits on its branch.

## Stop clause

Stop and report after 90 minutes, or if the gate cannot be made green in two tries. Stop and say so after step 1 if the cause is not in the layout of the concept's level. Stop with the numbers and frames of step 8 if more than 5 home boxes of this repo move with no accept, or if a declared node leaves the first view: the owner picks. A stop with numbers is a good result.

## Reuse record

Looked at before the start, the builder adds what it finds:

- ELK's own options for separate components, model order and the interactive strategies (the layered reference on eclipse.dev): look these up first. An option is cheaper than code.
- `columnsOf` and `pushApart` of lane 18: adopt for arithmetic of our own.
- Blueprint and other node editors keep a node where it was put and never lay the graph out again by themselves: borrow the rule that an edit moves only what it must.

## Builder notes

- Base: `verify all` PASS, 742 tests, at `5e236d4`.
- Step 1, the probe. The example with the sheet's eight proposals (titles 29 to 87), five accepts through the server's api, the graph saved after each and loaded through the real loader in a unit-test probe with `runLayout` wrapped to log what ELK was handed and gave back. Each layout makes one ELK call at the concept's level: band 0 only, the declared children, 4 to 9 boxes of 420 px wide and 94 to 148 high, and 0 wires between them (every wire of the example leaves the concept or ends in the code block).
- What ELK gave, the concept's box after each: 498 by 608, 498 by 722, 498 by 890 (one column, x 30), then on accept 3 two columns at x 30 and 470, 938 by 662, and 938 by 662, 938 by 812 on accepts 4 and 5. Children swap columns between accepts (sheet-2 from x 30 to 470 on accept 4, back on 5). The page itself, driven the same way, gave the same widths on the same accepts: 498, 498, 938, 938, 938.
- The guess holds. No wire joins the children, so each is a component of its own (`elk.separateConnectedComponents`, on by default). ELK lays out each one alone and packs them in rows, smallest area first, with a row as wide as about the square root of the total area times `elk.aspectRatio` (default 1.6): 20 px between boxes (the component spacing), which is the 470 = 30 + 420 + 20. Numbers: total area 267 120 px² (6 children) gives a row of about 827 px, under the 860 two boxes need, so one column. 314 160 px² (7 children) gives about 897, so two. A change of count or of one height flips it.
- Refuted alternatives, same inputs: `elk.aspectRatio` 0.1 gives one column at every count, 4 to 9 children, with the same 20 px between boxes, so a concept that was one column keeps its height to the pixel. `elk.separateConnectedComponents` off also gives one column, but puts the children in one layer with 64 px between them, so every concept grows (4 children 514 to 646 px) and home would move. `elk.aspectRatio` 100 gives one row.
- So the cause is the layout of the concept's level, the packing of separate components, and an option at that level is the smallest change (step 6, first preference). Every concept of this repo is one column at home today (6 concepts, all children at x 54), so a low aspect ratio inside a box should move no home box.
- The change, an ELK option and nothing else in the layout. `layoutNested` tells `run` whether a level is inside a box, and the loader passes `inBoxOptions` (`W/graph/layout/in-box.ts`, the one function that decides where a new declared box goes) for those levels only: `elk.aspectRatio` 0.01. The top level of each block, so the first view and the code block, gets the options it had. Numbers and the switch in `LAYOUT_TUNING`: `boxOneColumn: true`, `boxAspectRatio: 0.01`. A row is about the square root of the area times the ratio, two boxes need 860 px, so one column holds up to about 7 billion px² of children.
- ELK still orders the components by area, smallest first, ties in input order. So a new intent lands by its size, not at the foot: the boxes under it move down by its height plus 20 px, the ones above stay. A later rule that wants the newest at the foot replaces `inBoxOptions` (or puts arithmetic in its place).
- Step 2, unit test `accept-places.test.ts` with real ELK, the probe's heights 94 to 148: the second to the ninth child added one by one, each time one column at x 54, the concept 498 wide, the boxes under the new one down by its height plus 20 (114, 132, 150), the rest 0 px. One taken away (h 112): the 3 boxes under it up 132, the rest 0. Put back: every place 0 px. With the switch off the seventh child gives two columns and 938 px, the probe's number.
- Step 2 on the page (the sheet's eight, five accepts by Enter, 1440 by 900, after F). Base: boxes moved per accept 8, 6, 10, 7, 11, the concept 498, 498, 938, 938, 938 wide, code boxes moved on accepts 4 and 5. Lane: 8, 6, 7, 5, 7 moved, every one straight down from where the new intent landed or below it (declared 114 to 150 px, proposals 4 to 42 px), the concept 498 wide throughout, 0 code boxes moved, the view equal on all five.
- Step 3: a reload after the accepts gives the same places, 0 boxes differ by more than 1 px (base 0 too: ELK is deterministic on the same input). Step 4: an undo of the fifth accept puts every box back where it stood after the fourth, 0 px (checked in `e2e-readable`). Step 5 follows from the same rule: a dismiss changes no declared box, an intent added by hand or a file deleted is the same add or take-away as in the unit test. Not run on the page one by one.
- Step 7, the pan: `viewToShowPick` in `keep-in-view.ts` pans only when less than `PANEL_TUNING.pickShowShare` (0.5) of the box's area shows in the free area, else nothing, and under that the panel rule as before. Used by `KeepPickInView` and, outside the note's list, by `KeepInView` when the selected node is the page's pick (`pagePick`, lane 19): that is the pan lane 19 measured on accepts 2 and 4, the next proposal at 0.49 to 0.74 inside. A person's click keeps the whole-box rule. `pickShowShare: 1` gives the old pan.
- Step 8, home boxes (every placed node, id, parent, x, y, width, height), the base's and the lane's layout of the same graph: this repo 2846 boxes, 0 differ. The example 11 boxes, 0 differ. Largest concept 498 by 470 before and after. Declared nodes wholly in the first view at 1440 by 900: 17 of 22 before and after (the same 5 cut by the edge, as on the base), 22 of 22 after F. The start and F frames show the same layout (they differ only in the check marks that came in while the shot was taken, and the folder name).
- Step 11: `LAYOUT_TUNING.boxOneColumn: false` gives back ELK's packing (unit test), and `PANEL_TUNING.pickShowShare: 1` gives back the old pan. Two values, one per rule, because they live in two tuning groups.
- Asserts: none replaced. The pin of the fourth accept to y -102 (`keep-in-view.test.ts`) tests `viewToClearPanel` alone and still holds. The two-column case it came from no longer happens.
- Files outside the note's list: none. `GraphCanvas.tsx` outside `KeepPickInView`: `KeepInView` picks its rule by `pagePick`, two lines.

## Results

- Stopped at the time box with one open fault, below. The lane waits on its branch.
- `e2e-readable` 3 of 3 with the new places step (CPU 100 percent beside each, another builder at work): per accept 8, 6, 7, 5, 7 boxes moved, all straight down from the new intent, the view and the concept's width equal, the undo 13 of 13 boxes back at 0 px, a reload 13 of 13 at the same places. An earlier version of the step read the reload at the start view, where boxes below the window are not drawn, and opened the row by its drawn proposals: it now reads the row's `aria-expanded` and presses F first.
- Open fault, `e2e-nested` 0 of 1: "closing the foot cases left a node Infinity px off: intent-foot-long drawn only after". Its foot fixture puts 16 unwired intents in one concept. With ELK's packing they stood in several columns, now in one, so the concept is taller and the last intent stands below the window at the readable start, where the script records the closed places before it fits. Caused by this lane's change. The fix is the script's (fit before it records) or a cap on the one column, neither in this note's files or scope: the owner picks. This repo's own first view is unchanged (step 8).
- Fix for that fault: `e2e-nested` now fits the view (F) before it records the closed places of the foot fixture, so every node it compares is drawn at both reads. Every assert and limit is as before. The foot step passed in 4 of 4 runs (closed back within 0 px). Each full run then failed only on "click to settled" over 1500 ms with the CPU at 100 percent, a load fail.
- `e2e-fold` 1 of 3: twice "Space on the row did not fold" right after the Tab walk, CPU 73 and 97 percent, the third run passed. The same line was seen as a focus flake in lane 19. Not shown to be this lane's or not.
- Not run: `e2e-nested` runs 2 and 3, and `e2e-inferred`, `e2e-edit`, `e2e-wires`, `e2e-glance`, `e2e-live`, `e2e-drift-marks`, `e2e-agents`, `e2e-agents-view`. Not run either: the places step against the switch off, to see it fail.
- Frames (not in git): `.runs/frames-lane23/base/` and `.runs/frames-lane23/lane/`, the start and after F at 1440 and 700 for this repo and the example, and `accept-0-before`, `accept-2`, `accept-4`, `accept-5` for step 12. Home boxes in `home-boxes-repo.tsv` and `home-boxes-example.tsv` in `base/` and `lane-on-base-env/` (the lane's layout of the base's graph).

## Orchestrator's check

Round 1, at `090df7f`. A fresh verifier ran the held-back checks on the real page. It got through 9 of 14 before its script died.

| Check | Verdict | Numbers |
|---|---|---|
| The example, 8 proposals, 5 accepts, at 1440 by 2200 and 1440 by 900 | pass | the view 0 px and the zoom equal on all 5, the concept 498 wide throughout, 0 boxes change column. On the base the concept goes to 938 on the third accept and 3 boxes change column |
| A reload after each accept | pass | 0 boxes differ |
| Undo, 5 times | pass | 0 boxes differ each time |
| Home with no accept | pass | this repo 22 of 22 and the example 5 of 5 equal on base and head, at 1440 and at 700 |
| The switch off | pass | the base's shapes are back |
| Scope | pass | no dependency, nothing under `spec/`, no assert removed. `tools/e2e-nested.mjs` got 2 lines, see Results |
| This repo's own graph, a copy with its report | **fail** | the first accept in `concept-agent-orchestration` moved the concept, its intents and a constraint 1058 px to the left and the view 1230 px. Accepts 2 and 3 there moved other boxes only down, 95 to 150 px. The first accept in `concept-plugin-first` moved another concept and 3 intents 518 px to the left and one constraint 1389 px down. No base run beside it |
| Dismiss, add by hand, a wire, the half rule, fold after accepts | not done | the script died on the fifth accept |

Seen by the orchestrator: the builder's frames after the fourth accept on the example, base and lane. Base is two columns and 938 wide, the lane is one column and 498 wide. The column is tall: 8 intents and 4 proposals no longer fit a 900 px window at that zoom.

So round 1 fixes the inside of a concept and not the level the concepts stand on. That is round 2.

## Round 2: the top level

The fault: on this repo's own graph an accept still moves boxes that have nothing to do with it, sideways and by a thousand pixels. The numbers are in the table above.

A guess, not proven: the top level of the spec block is laid out by the same engine with the same packing. Concepts and constraints that no wire joins are separate components, ordered by area and packed in rows. A concept that grows by one intent changes its rank or the row's width, and the row is packed anew.

Scope:

13. A probe on a copy of this repo with its proposals report, on the lane's base and on its head: one accept in `concept-agent-orchestration`, then one in `concept-plugin-first`. Log what the engine was handed at the top level and what it gave back, before and after. Say which step moves the boxes, with numbers, and whether the base does the same. Write it in the builder notes before any change.
14. The rule: a change inside a concept (an accept, a dismiss, an undo, an intent added by hand, a spec file deleted) moves no box outside that concept to the left or up. The concept keeps its x, its y and its width. It grows or shrinks at its foot. A box the grown concept would cover gives way down or to the right by the steady rule of lane 18, and comes back when the concept shrinks.
15. The top level is worked out again only on a load, or when a box is added to or taken from the top level itself.
16. An undo of an accept puts every box of the graph back, 0 px.
17. Live and fresh may differ at the top level now, because a fresh load is free to pack. Measure it and print it, do not bound it: after 1, 3 and 5 accepts on the copy of this repo, how many boxes stand elsewhere after a reload and by how much. On the example the reload check of step 10 still holds.
18. Home with no accept does not move: 0 boxes of this repo and of the example differ from the lane's base.
19. One switch in `LAYOUT_TUNING` gives back round 1's behaviour.
20. Checks. Unit tests for the rule. A step on the copy of this repo, as a function of its own: 3 accepts by Enter in the largest concept and 2 in another. On each: 0 boxes outside the concept moved left or up, the concept's x, y and width equal, every box that moved is named with how far, the view 0 px unless the half rule lets it move. Then 5 undos: 0 px. Then the measurement of step 17.
21. Frames under `.runs/frames-lane23/round2/`: this repo's copy before the first accept, after the first and after the fifth, same view, on round 1's head and on round 2's.

Files, beside the list above: `tools/e2e-fold.mjs` or `tools/e2e-nested.mjs` for the new step only, whichever already has the copy of this repo with its report.

Stop after step 13 if the cause is not the layout of the top level. Stop if the rule needs more than the loader and the layout folder, or if home with no accept moves. 90 minutes.

## Round 2: builder notes

- Base: `verify all` PASS, 747 tests, at `fd3d640`.
- Step 13, the probe. A copy of this repo with its proposals report on a write server, five accepts through the api (orchestration, plugin-first, orchestration twice, plugin-first), the graph saved before and after each, each one loaded through the real loader in a unit-test probe with `runLayout` wrapped. Round 1's head (`boxOneColumn` on) and its base (off) give the same numbers to the pixel: every concept of this repo is one column at these counts, so the inside is not the cause here.
- What the top level of the spec block hands the engine: 10 boxes (6 concepts, 4 constraints), 4 wires, all from a constraint to the concept that holds its intent. So there are 6 separate components: orchestration with its 2 constraints, the loop with 1, the store with 1, and plugin-first, the example and faithfulness alone. The root fold box is band 1, a call of its own below.
- What it gives back. Before: orchestration at x 1628, 498 by 452, its constraints at x 1088. Accept 1 makes it 620 tall, area 1 536 468 to 1 620 132 px², and the engine packs again: orchestration to x 570 (1058 left, the verifier's number), its constraints to x 30, the loop from 570, 956 to 1628, 484 (up 472 and right), the shadow constraint from 30, 1117 to 1088, 645. Accept 2 makes plugin-first 416 to 584: it swaps places with faithfulness (faithfulness 1066 to 548, 518 left, the verifier's number), the store and the loop move down 150. Accept 5 (plugin-first 752) repacks again: the store to x 2124, the event-log constraint from 30, 777 to 1584, 173.
- The guess holds. The top level is packed as the inside was: each component laid out alone, ordered by size, packed in rows by `elk.aspectRatio` 1.6. One concept that grows by one intent changes its component's size and the rows are made again. The cause is the layout of the top level, on the base as on round 1's head.
- An option at that level does not help. Aspect ratio 0.01 puts the components in one column (the spec block 1098 by 2346 at home against today's), separate components off lays everything out in layers (1176 by 2570): both change home, and both still move boxes left or up on the next accept because the order of the components follows their size. So round 2 keeps the top level where it was and lets boxes give way, the rule of lane 18.
- The change (steps 14, 15, 19). `W/graph/layout/keep-top.ts`: `keepTop` places the top level from an anchor with `pushApart` (lane 18, adopted as is): every top-level box at its anchor place, a box that grew pushes what it now covers down or right, a shrink leaves the others where they stood. It returns null when a box came to the top level or left it. `TopAnchors` holds the anchor per block: the engine's places at the load, or at the last change of the top level's set of boxes. In the loader `keepTopLevel` runs on the home layout of each block before `steadyLayout`, so folds and opens place from it as before. `loadGraphFromJson` clears the anchors, so a load packs freely. The inside of a box is still the engine's (round 1). Switch `LAYOUT_TUNING.topStays` (on), off gives round 1. It works on the steady path, so `STEADY_TUNING.on` off ignores it.
- Step 14, unit test `keep-top.test.ts` with real ELK on the probe's 10 boxes and 4 wires plus the root fold box. Switch off: the accept in orchestration moves it -1058, 490 and 4 more boxes, the probe's numbers. On: that accept moves nothing (nothing stands under orchestration). Then plugin-first 416 to 584: the store and the loop under it down 168, worked out by hand from their home gaps (38 px each), nothing else. All five accepts: 0 moves left or up, the two concepts keep their places. A shrink moves nothing, a box added or taken gives the engine's places as the new anchor, blocks keep their own anchors. `graph-json-loader.test.ts` checks the glue with an engine that packs by height: the grown concept and its neighbour keep their places through the update, the undo gives them back, a fresh load packs again. That test fails with the switch off.
- Step 14 on the page, `e2e-nested` (the new step on the repo copy, both rows open, the view fitted, 1440 by 900): 3 accepts by Enter in `concept-spec-driven-loop` (16 proposals) and 2 in orchestration. Outside the concept moved per accept: 16 (the code block, 24 px down), 0, 0, 4 (the store and its 3 intents, 42 down), 4 (6 down). 0 left or up, both concepts kept x, y and width, the view did not move.
- Step 16: 5 undos by Ctrl+Z, every spec node back within 0 px. Unit: an undo gives every place back, 0 px.
- Step 17, live against a fresh page of the same graph with the same rows open, measured only: after 1 accept 42 of 67 drawn boxes stand elsewhere, at most 1962 px. After 3, 42 of 51, at most 1918 px. After 5, 42 of 51, at most 2438 px. A reload packs the grown concepts again, as the note foresaw. On the example the reload check of step 10 is in `e2e-readable` (see Results).
- Step 18, home with no accept, every box through the real loader, switch on against off (round 2's base): this repo's copy with its report 2854 boxes, 0 differ. The example 11 boxes, 0 differ. By construction too: a load clears the anchor and takes the engine's places.
- The same page step on round 1's head (the switch off, a copy of the script that logs instead of failing, not kept): accept 1 in the loop moved 6 boxes outside it left or up, up to 1936 px, and the loop itself 1058 left and 1962 down. Accept 4 in orchestration moved 80 boxes left or up. Round 2: 0 and 0.
- Reuse: `pushApart` of lane 18, adopted unchanged. ELK's aspect ratio and separate components off at the top level, measured and skipped (above). ELK's interactive strategies not tried: they cannot give a fresh load the same places either, and our own anchor is 50 lines.
- Files: `W/graph/layout/keep-top.ts` (new), `W/transport/graph-json-loader.ts` (the glue, about 20 lines), `W/graph/view-tuning.ts` (the switch), `packages/webview/tests/keep-top.test.ts` (new), `graph-json-loader.test.ts` (one test added), `tools/e2e-nested.mjs` (the step, a function of its own near the end, called before the time bounds). No assert changed. Nothing outside the note's list.

## Round 2: results

- Gate at `c54d74e`: `verify all` PASS, 758 tests (747 before, 11 new). The new test file ran 5 of 5.
- `e2e-nested` 3 runs: the new top-level step passed in 3 of 3, every other step ok in all 3. Each run then failed only on the repo copy's click to settled bound, medians 1598, 1639 and 1607 ms against 1500, CPU 94, 93 and 72 percent, the load fail known tonight.
- `e2e-readable` 2 of 2, with round 1's places step and its reload check on the example (0 boxes differ). `e2e-inferred`, `e2e-edit`, `e2e-wires` 1 of 1 each. `e2e-fold` failed only on the unfold bound, median 1546 ms against 1500 at CPU 54 percent, every other line ok, lane 18's checks 0 of 10 moved.
- Frames (not in git): `.runs/frames-lane23/round2/round2-head/` and `round1-head/`, `top-0-before`, `top-1`, `top-5`, this repo's copy with both rows open, the view fitted, 1440 by 900. Probe outputs and the envelopes beside them.
- Open: a reload after accepts packs again, 42 boxes elsewhere by up to 2438 px (step 17). Whether a fresh load should keep the places too is the owner's call: it would need the places stored somewhere, which this lane does not do.

## Round 2: orchestrator's check

Gate at `9d96edf`, the CPU load beside every run (44 to 100 percent, from programs outside the project):

| Runs | Result |
|---|---|
| verify, `e2e-readable` 3 times, inferred, edit, wires, glance, live, drift-marks, agents, agents-view | 12 of 12, 758 tests |
| `e2e-nested` and `e2e-fold`, base and lane in turn | both pass on both sides in the first round. The lane's `e2e-nested` takes 233 s where the base takes 85: its new step makes 5 accepts on this repo's copy, and one accept takes about 15 s to land on the busy machine |

A second fresh verifier ran the round 2 checks on a copy of this repo with its report, base and head side by side at 1440 by 900:

| Check | Verdict | Numbers |
|---|---|---|
| 3 accepts in one concept, 2 in another | pass | boxes outside the concept that moved left or up: 0 on each of the 5. Both concepts kept their x, y and width. The view 0 px. Only the code block went down, 24 to 42 px. On the base the third accept moved 20 boxes up and the fourth moved a concept 1058 px to the left and 64 boxes with it |
| Overlaps after the 5 accepts | pass | 0 among the 10 top-level boxes, as at home. No wire ends off its pin |
| 5 undos | pass | 0 boxes differ, the view 0 px |
| Fold, unfold, open in place, close, after the accepts | pass | back within 0 px. An open moved 16 boxes, none left or up |
| 3 dismisses | pass | 0 boxes outside the concept moved. The concept shrank by 126 px each time |
| An intent added by hand, then its file deleted | pass | the concept grew 114 px, 9 boxes under it went down 114, none left or up. After the delete 0 differ |
| A new concept file on disk | measured | shown, no overlap, no error. The top level is laid out again, as the rule says: 50 boxes moved |
| An accept, a reload, an accept | measured | the reload alone moved 53 of 68 boxes, up to 1058 px. The accept after it kept to the rule |
| The switch off | pass | the sideways moves are back |
| The example with 8 proposals again | pass | the view 0 px, the concept 498 wide, reloads and undos 0 differ |
| The half rule of the pan, the first press from a fresh load 5 times | not done | time |

Frames, kept with the run records of 2026-12-08 and not in git. Seen by the orchestrator:

- This repo's copy after the first accept on round 1's head: **not yet**. The concepts stand in other places than before the accept.
- The same after five accepts on round 2's head: **works**. Every concept stands where it stood, the two that got intents are longer, the one under them moved down.
- The verifier's frame after five accepts, fitted: **works**, nothing overlaps. The spec block is tall and narrow now, with empty room to its left.

Left open, as call 27 of the [[Board]]: a reload packs the top level again, so after accepts a fresh page shows the concepts in other places than the page that saw the accepts.
