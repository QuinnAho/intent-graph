---
lane: quiet-marks
branch: quiet-marks
worktree: .wt/quiet-marks
status: go, starts after lane 19
go: owner, 2026-12-07 (call 18 of the Board)
---
# Lane 21: quiet marks

## The ask

The owner picked the recommended side of call 18: a node shows a mark only when it says something. Today all 22 spec nodes of this repo carry the same "pending" mark, because nothing is linked to a check yet, and the bar already says "no checks linked yet". A mark that is on every node tells nodes apart from nothing.

## What exists (read these, not the whole tree)

Read on 2026-12-07 at `cafb1bb`. `W/` is `packages/webview/src/`.

- **The mark** is `StatusMark` in `W/graph/nodes/shared/nodeChrome.tsx:111`. The tables are `CHECK_MARK` (89-93) and `CHECK_MEANING` (105). It is drawn in the shared node header (`nodeChrome.tsx:477`) for intent, concept, constraint and decision nodes, and again in the panel (`W/app/EditPanel.tsx:333`), the legend (`W/app/Legend.tsx:166-168`) and the bar (`W/app/StateBar.tsx:26`).
- **Check statuses**: `verified`, `failed`, `pending` (`CheckStatus`, `nodeChrome.tsx:30`). Drift has its own mark (`DRIFT_MARK`, line 139): `aligned`, `drift`, `unclear`, and `stale`.
- **Two things are called pending.** A node with no check linked has `'no verified_by'` among its `statusReasons`. A node with a check linked and no result yet is pending too. `hasLinkedCheck` in `W/app/glance-model.ts:30` tells them apart, and `pendingTitle` (line 39) writes the hover text.
- **The bar** shows `NO_CHECKS_WORDS` ("no checks linked yet", `glance-model.ts:52`, drawn at `StateBar.tsx:189-192`) while no node has a linked check.
- **Checks that look for a pending mark**: `packages/webview/tests/glance.test.ts` and `readable.test.ts`, `tools/e2e-readable.mjs:423-431` (the mark's hover text) and 590-595, `tools/e2e-live.mjs:156` and 236 (`waitMark(..., 'pending')`), `tools/e2e-glance.mjs:155`, 159 and 361 (the legend's marks).
- A switch of this kind exists as `OVERVIEW_TUNING.minimapOn` in `W/graph/view-tuning.ts:100`.

## Scope

1. A node with no check linked draws no status mark in its header. A node with a check linked and no result yet keeps the pending mark: there it says something. Verified, failed and every drift mark stay exactly as they are.
2. The rule is one pure function (status and reasons in, mark or none out) with unit tests for each status, with and without a linked check.
3. The node keeps its status as data on its element (an attribute the end-to-end scripts can wait on), and its accessible name does not change for the worse: a node with no check linked is not read out as "pending".
4. The panel of a selected node with no check linked says so in words: "No check linked", with the reason the hover text gave before.
5. The legend gains one line: no mark means no check is linked. Its pending line stays and says "A check is linked, no result yet".
6. The bar is unchanged: same counts, same words, and a click on a count still walks to those nodes.
7. A node's size at home does not change by more than the room the mark took. Print the home boxes of this repo before and after. If any box changes, run `tools/e2e-wires.mjs` and say so in the notes.
8. One switch in tuning (`quietPending`, on) brings back a mark on every pending node when it is off.
9. The checks listed above follow the rule. An assert that looked for a pending mark on an unlinked node now looks for no mark there and for the words in the panel. `e2e-live` keeps waiting on the pending state through the attribute of step 3 if the node it watches has no linked check.
10. Frames under `.runs/frames-lane21/`: this repo at the readable start before and after, and the fixture with verified, failed and drift marks before and after.

## Seams

- Which statuses draw a mark is one function and one switch. When ADR 0030 is accepted and checks get linked, nothing here needs to change: the marks appear as the data arrives.

## Files the builder may touch

- `packages/webview/src/graph/nodes/shared/nodeChrome.tsx`, `graph/view-tuning.ts`
- `packages/webview/src/app/glance-model.ts`, `EditPanel.tsx` (the status line only), `Legend.tsx`
- `packages/webview/tests/**`
- `tools/e2e-readable.mjs`, `tools/e2e-live.mjs`, `tools/e2e-glance.mjs` (only the asserts on the pending mark)
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `StateBar.tsx`, the layout code, `packages/skill/**`, `packages/extension/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. `tools/e2e-readable.mjs`, `e2e-live.mjs` and `e2e-glance.mjs` pass three times in a row each. Every other end-to-end script passes once.
3. On this repo the page draws 0 pending marks on nodes. On the fixture every verified, failed and drift mark is where it was.
4. No new dependency. An assert is removed only where this note changes the rule it checked, and a new one stands in its place.

## Not in this lane

- New kinds of marks, or a "needs attention" number (call 9).
- Any change to the bar.
- Linking checks (call 3).

## Stop clause

Stop and report after 45 minutes, or if the gate cannot be made green in two tries. Stop and say so if taking the mark away changes the home layout by more than the mark's own room.

## Reuse record

Looked at before the start, the builder adds what it finds:

- Status by exception, as in build dashboards and editor gutters (a line with nothing to say carries no mark): borrow the rule.
- `hasLinkedCheck` in `glance-model.ts`: adopt, it already tells the two kinds of pending apart.
- Builder: nothing new from outside. The rule shares one private test for the server's "no verified_by" reason with `hasLinkedCheck`, so the bar and the mark cannot disagree. No new dependency.

## Builder notes

What changed (`W/` is `packages/webview/src/`):

- `W/app/glance-model.ts`: `nodeMark(status, reasons, quiet)` is the rule, status and reasons in, mark or null out. Pending with "no verified_by" among the reasons and quiet on gives null. Pending with no reasons at all keeps its mark, the same reading as `hasLinkedCheck` and the bar. `NO_CHECK_WORDS` ("No check linked") and `NO_CHECK_HOW` are the panel's words, and `pendingTitle` builds its unlinked text from `NO_CHECK_HOW`, so the panel says what the hover text said.
- `W/graph/view-tuning.ts`: `MARK_TUNING.quietPending`, on. Off brings the mark back on every pending node, the legend's old line back, and the panel's mark back.
- `W/graph/nodes/shared/nodeChrome.tsx`: the header draws `nodeMark(...)`. The node body carries `data-node-check-status` with the status whether a mark is drawn or not. Nodes have no aria-label, their name is their text, so an unlinked node is no longer read out as "pending".
- `W/app/EditPanel.tsx`, the status line only: no mark gives `[data-no-check]` with "No check linked." and what to do, its title is the old hover text. The reasons list under it is as it was.
- `W/app/Legend.tsx`: the pending line says "A check is linked, no result yet." and a new line, "no mark", says no check is linked.
- New test file `packages/webview/tests/quiet-marks.test.ts`, 8 tests: each status with and without a linked check, no reasons, no status, the switch both ways, the words. Ran 5 times, 8 of 8 each time.

Asserts replaced (none removed without one in its place):

- `tools/e2e-live.mjs` step 3: "unlinked node shows pending" became "unlinked node draws no mark" plus "its `data-node-check-status` is pending". Step 5b: `waitMark(..., 'pending')` became `waitStatus(..., 'pending')` on the attribute.
- `tools/e2e-readable.mjs` part b: "the pending mark's title says verified_by" became: no mark on `intent-has-no-checks`, status pending on the node, its panel says "No check linked" and verified_by, the words carry the old title, and the panel draws no status mark. New in the floor loop: this repo draws 0 pending marks on nodes at 1440, 900, 700 and 480.
- `tools/e2e-glance.mjs`: the legend's marks are still verified, failed, pending. Added: the legend has the "no mark" line, and the pending line says a check is linked.
- `glance.test.ts` and `readable.test.ts` check the bar's counts and `pendingTitle`, which do not change. No assert there changed.

Home boxes of this repo at the readable start, 1440 by 900 (files `.runs/frames-lane21/before|after/repo-home-boxes.json`, the probe is `.runs/frames-lane21/probe.mjs`, not in git):

- 22 nodes before and after. Every x and y is the same, every width is the same.
- 5 drawn heights got smaller: one constraint 98 to 62, four nodes 62 to 46. The title takes back the room the mark held and wraps on fewer lines. The layout still reserves the mark's room (`layout/title-room.ts`, not touched), so the places do not move and the drawn box sits inside its old slot. Nothing grew.
- Marks on nodes: 22 pending before, 0 after.
- Fixture (failing test and a canned drift report): verified, failed and every drift mark sit where they were, every box the same. `intent-has-no-checks` and the concept lost their pending mark. `constraint-bad-anchor` keeps its pending mark: its verified_by names a missing test, so a check is linked and the mark says something.
- A box changed, so `tools/e2e-wires.mjs` ran: PASS, fixture 0 crossing 0 loose, 40 folded 0 crossing, repo 0 crossing on 4 wires, 0 loose.

Runs on the lane head (`node tools/verify.mjs all`: PASS, 750 tests, base 742):

- e2e-readable 3 of 3, e2e-live 3 of 3, e2e-glance 3 of 3.
- e2e-inferred, e2e-edit, e2e-wires, e2e-drift-marks, e2e-agents, e2e-agents-view: 1 of 1 each.
- e2e-fold: 0 of 2 ("Space on the row did not fold", then "Tab reached 1 of 2 fold rows"). The base webview source fails it the same way ("Space on the row did not fold"), so it is not this lane.
- e2e-nested: 0 of 2, both on "click to settled" over its 1500 ms limit: medians 1612 and 1652 ms. The base source passed once beside it at 1477 ms (1334 to 1776). The machine ran near 88% CPU. Not settled whether the lane adds time: the drawn heights that shrank (above) are the one link to the layout this lane has. The next step is the gate-run script with the CPU load beside each run, five runs on each side.
- Not run: e2e-extension (skipped by the brief). The switch off was checked by the unit tests only, not on the page.
- Follow-up for the layout lane, not done here: `title-room.ts` could drop the mark's room for a node with no check linked, so the slot fits the drawn box again.

## Results

- Built in one round, 45 minute box, on `day-2` since 2026-12-08 (merge `f95142e`). Not on `main`.
- Gate at the lane's head: `PASS all`, 750 tests (base 742).
- This repo draws 0 pending marks, was 22. The status is still on every node as `data-node-check-status`.

## Orchestrator's check

Gate at `29cc6e1`, the CPU load beside every run. The machine stood at 52 to 100 percent all through, from programs outside the project.

| Runs | Result |
|---|---|
| verify, `e2e-readable` 3 times, live, glance, inferred, edit, wires, drift-marks, agents, agents-view | 12 of 12, 750 tests |
| `e2e-nested`, base and lane in turn, 3 each | base 2 of 3, lane 1 of 3. Every fail is the time bound alone (click to settled 1548 to 1635 ms, limit 1500), on both sides |
| `e2e-fold`, base and lane in turn, 3 each | base 2 of 3, lane 1 of 3. One fail each on the unfold bound (1639 and 1554 ms, limit 1500). The lane's other fail is "Space on the row did not fold", which the builder's run on the base's source showed too |
| verify on the merged head `f95142e` | `PASS all`, 750 tests. The merge added notes only to the lane's code |

So the two scripts with a time bound fail about every second run on this machine tonight, on the base as on the lane. They are not this lane's. The fold flake has a probe of its own.

A fresh verifier ran the 13 held-back checks on the real page: 10 pass, 1 measured, 1 fail, 1 left to the orchestrator.

| Check | Verdict | Numbers |
|---|---|---|
| This repo | pass | 22 nodes, 0 marks, was 22 pending. The bar says "no checks linked yet" |
| Verified, failed, drift, aligned, unclear, stale on the fixture | pass | text, colour, border, font and box equal to the base. Only the 2 pending marks of unlinked nodes are gone |
| Linked and unlinked side by side | pass | the unlinked carry no mark. The bar still counts both kinds as pending |
| The bar | pass | equal to the base in every state. Three clicks on pending walked to three nodes, each selected |
| The panel | pass | "No check linked. Add a test to verified_by in its file to get verified or failing." and no mark |
| The legend | pass | a "no mark" line, and pending says a check is linked |
| Screen readers | measured | nodes have no label of their own on base or head. An unlinked node now says nothing about its status on the node. The panel's words are readable |
| Node size | fail as written, accepted | 5 of 22 boxes are shorter (68.6 to 43.4, four from 43.4 to 32.2) because the title takes the mark's room and wraps on fewer lines. No x, y or width changed, no new overlap, `e2e-wires` passes. The layout still keeps the old room, so those five sit in a slot 11 to 25 px too tall |
| The switch off | pass | 22 pending marks back, boxes and marks equal to the base, 0 differences |
| A check linked while the page is open | pass | the mark appears with no reload, the other 4 nodes do not move |
| Scope | pass | 10 files, all in the list. No dependency, nothing under `spec/` |
| Changed asserts | pass | each one replaced, none dropped |

Frames, kept with the run records of 2026-12-08 and not in git. Seen by the orchestrator:

- This repo at the start, before and after: **works**. Every "pending" is gone, the titles use the room, nothing moved.
- The fixture with a failing test and a stale drift verdict: **works**. Failed, verified, drift, aligned and unclear stand where they were. The intent with no check has no mark, the constraint whose check is missing keeps "pending".
- The legend: **works**. "no mark: No check is linked. The bar and the panel say it in words."

Left over, in [[Known]]: the slot of a node with no mark is still as tall as with one.
