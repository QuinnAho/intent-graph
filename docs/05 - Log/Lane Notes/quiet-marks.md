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

## Builder notes

## Results

## Orchestrator's check
