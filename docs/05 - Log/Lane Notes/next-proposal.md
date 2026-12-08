---
lane: next-proposal
branch: next-proposal
worktree: .wt/next-proposal
status: on day-2 since 2026-12-08 (merge d0c76ce), not on main
go: owner, 2026-12-07 (call 16 of the Board)
---
# Lane 19: next after accept

## The ask

The owner picked the recommended side of call 16: after an accept, the next proposal of the same concept is selected and the view stays where it is, the way a triage list works. Today the new intent is selected, its form opens, the view goes to it and the rest of the queue is left behind. The verifier of lane 18 saw the fold row move 423 px on the first of five accepts.

What a person should be able to do after this lane: unfold a concept, select its first proposal, and settle the queue with one key per proposal, or with clicks at one spot, without the graph moving.

## What exists (read these, not the whole tree)

Read on 2026-12-07 at `cafb1bb`. `W/` is `packages/webview/src/`. Read the builder notes of [[steady-boxes]] first.

- **A proposal is an ordinary node** with `data.inferred`. Its buttons are in the panel, not on the node: `InferredPanel` in `W/app/EditPanel.tsx` (about line 502) with Accept (`data-inferred-accept`, line 571), Edit title and Dismiss.
- **Four ways to accept**: the Enter key (`useDirectEditKeys` in `W/app/App.tsx:166-172`, the key map is `inferredKey` in `W/app/inferred-model.ts:45`), the panel button, the right-click menu (`W/graph/ContextMenu.tsx:111`), and Enter in the title field after "Edit title" (`finishInferred` in `W/graph/nodes/shared/RenameField.tsx:107-123`). All end in `acceptProposal` (`W/app/inferred-actions.ts:29-42`).
- **After an accept** `acceptProposal` sets `pendingSelect` to the new intent's id from the server's answer. An effect in `App.tsx:281-289` waits for the reloaded graph to hold that id, selects it with `selectOnly` and calls `pickInView`, which pans it clear of the panel (`KeepPickInView` in `W/graph/GraphCanvas.tsx`). The wait has no time limit.
- **After a dismiss** nothing is selected (`dismissProposal`, `inferred-actions.ts:44-52`). **After an undo** nothing is selected either (`undoLast`, `W/app/wire-edit-actions.ts:50-59`). Nothing sets the keyboard focus after an accept.
- **Keys on a selected proposal**: Enter accepts, Delete or Backspace dismisses, F2 renames. Held keys repeat.
- **Order**: `nextInferred` (`inferred-model.ts:89`) walks all proposals of the graph sorted by folder, label and id, and wraps. Nothing knows "the next one in this concept". The drawn order inside a concept is the one `firstShownProposal` uses (`W/graph/fold-model.ts:38-43`): by x, then y. Members of one fold share `foldKeyOf` (`fold-model.ts:32`).
- **Add intent by hand** (`CreateForm`, `EditPanel.tsx:404-440`) uses the same `pendingSelect` and the same effect.
- **The toast** is `W/app/Notice.tsx`, raised by `showNotice`, with Undo.
- **A selection survives a live update** today (`tools/e2e-live.mjs:184-187` checks it).
- `PANEL_TUNING.doubleClickMs` (250) exists in `W/graph/view-tuning.ts`.

## Scope

The rule:

1. A pure function gives the next proposal of a concept: the proposals of the same fold in drawn order, the one after the given one, or the one before when it was the last, or none. Unit tests for the first, a middle, the last, the only one, two columns, and a proposal of another concept in between by id.
2. Accept, by any of the four ways: the next proposal is selected and gets the keyboard focus at once, before the server answers. The new intent is not selected and the view does not go to it.
3. Dismiss follows the same rule.
4. When none is left in the concept, nothing is selected, the panel closes and the keyboard focus goes to the concept.
5. The accepted or dismissed node dims at once (an opacity from tuning) until the update takes it away, so the press is seen to land.
6. A failed accept or dismiss puts the selection back on that proposal and says so in the toast.
7. Undo of an accept or a dismiss selects the proposal that came back, once it is there.
8. Accept after "Edit title" follows rule 2. Add intent by hand keeps selecting what it made and bringing it into view.

No accidents:

9. Requests go to the server one at a time, in the order pressed.
10. A held key does nothing after its first press (`event.repeat`).
11. A click on the panel's Accept or Dismiss within `doubleClickMs` of the last one is ignored, so a double click settles one proposal, not two.
12. The wait for a node that is to be selected gets a time limit from tuning (3 s). After it the wait is dropped, so a later update cannot select something by surprise.

One spot:

13. Accept, Edit title and Dismiss sit at a fixed place in the panel whatever the length of the title and the body. Measured: the screen box of each button is equal within 1 px across 5 proposals with different text lengths, at 1440 and at 480 px wide.
14. Five clicks at one screen spot, 1.5 s apart, accept five proposals. Five presses of Enter do the same.

The view:

15. Zoom and view translate are equal before and after an accept, a dismiss and an undo (0 px), while at least half of the newly selected proposal is inside the window and clear of the panel. When it is not, the rules that exist today bring it in. Print for 5 accepts in a row how far the newly selected node stands from where the accepted one stood on screen.
16. Print the time from the press to the next proposal drawn as selected, 5 times, median and worst, with the CPU load. Target 100 ms: print "met" or "not met". Print the time to the accepted node gone as a measurement only.

Checks:

17. `tools/e2e-readable.mjs`: the accept steps (`acceptTimed` at 179-190 and the assert at 529) check the new rule instead of "the accepted intent is selected". `tools/e2e-fold.mjs` (462-496) and `tools/e2e-inferred.mjs` (315-331 and 372-385) get asserts for what is selected after an accept, a dismiss and an undo, and for the view not moving.
18. Every assert on a selection after an accept prints a dump when it fails: is the node in the page, the view, the node's place, the selected ids in the store, and a frame saved beside the run. A "not selected" then explains itself. This check failed once in 26 runs on the polish branch and nobody found out why.
19. Frames under `.runs/frames-lane19/`: before the first accept, after the first, after the third, and after the last one of a concept, same view, at 1440 by 900.

Left over from the polish round of lane 18, found by its verifier:

20. Tab from an open fold row reaches its first proposal also when that proposal is below the window and not drawn yet. Today it goes to the first node of the page. Shift+Tab from the first proposal goes back to its own row, today it lands on another fold row. Tab on through a column reaches every proposal, not only the drawn ones. The fold row's key handling is `FoldButton` in `W/graph/nodes/FoldRow.tsx:44-55`.

## Seams

- "Which one is next" is one pure function. A later rule (go on to the next concept, or by confidence) replaces that function only.
- The guards and the dim are numbers in one tuning object. `selectNext: false` there gives back today's behaviour.
- The actions row of the proposal panel is one component, so the docked panel of lane 20 takes it as it is.

## Files the builder may touch

- `packages/webview/src/app/inferred-model.ts`, `inferred-actions.ts`, `App.tsx`, `EditPanel.tsx`, `wire-edit-actions.ts`, `Notice.tsx`
- `packages/webview/src/graph/ContextMenu.tsx`, `graph/nodes/shared/RenameField.tsx`, `graph/nodes/FoldRow.tsx`, `graph/view-tuning.ts`, and the node style that dims
- `packages/webview/src/store/ui-slice.ts`
- `packages/webview/tests/**`
- `tools/e2e-readable.mjs`, `tools/e2e-fold.mjs`, `tools/e2e-inferred.mjs`
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `packages/webview/src/graph/layout/**`, `graph/fold-model.ts` beyond reading it, `packages/skill/**`, `packages/extension/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. `tools/e2e-readable.mjs`, `e2e-fold.mjs` and `e2e-inferred.mjs` pass five times in a row each.
3. Every other end-to-end script passes once.
4. No new dependency. An assert is removed only where this note changes the rule it checked, and a new one stands in its place.
5. The numbers of steps 13, 15 and 16 are in the builder notes. The frames of step 19 exist.

## Not in this lane

- The docked panel (lane 20).
- Taking the accepted node off the graph before the server answers. The dim is enough for now.
- Going on to another concept when one runs empty.
- Drawing only what changed (the 0.8 s from a click to a settled graph).

## Stop clause

Stop and report after 75 minutes, or if the gate cannot be made green in two tries. Stop and say so if rule 2 cannot hold through a live update (the selection is lost when the graph reloads), or if step 14 needs a change to the layout. A stop with numbers is a good result.

## Reuse record

Looked at before the start, the builder adds what it finds:

- Auto-advance in mail and issue triage (after an action the next item takes the selection and the list stays put): borrow the rule. No code to take.
- `nextInferred` and `selectNextProposal` in `inferred-model.ts` and `inferred-actions.ts`: borrow the shape, they walk the whole graph and wrap.
- `firstShownProposal` in `fold-model.ts`: adopt its order for "drawn order".
- `focusNode` in `W/app/direct-edit-actions.ts`: adopt for the keyboard focus.
- Builder: `pageWrites` in `W/transport/write-queue.ts` already sends every write one at a time in the order called. Adopted for step 9, nothing new written: the press calls the write before it moves the selection.
- Builder: `ApplyViewFocus` (`focusView`) in `GraphCanvas.tsx`: adopted to bring an undrawn proposal into view on Tab.
- Builder: `firstShownProposal`'s order is taken as is, but in a new file (`W/app/next-proposal-model.ts`), because `fold-model.ts` imports `inferred-model.ts` and the other way round would be a cycle.

## Builder notes

- The rule is `nextInConcept` in `W/app/next-proposal-model.ts`: the shown proposals of the same fold by x, then y, the one after the pressed one, else the one before, else none. Proposals already pressed and still drawn are passed over. `settleStep` adds where the focus goes: the next one, or the concept (the root box for proposals with no concept). Unit tests in `tests/next-proposal.test.ts` (12).
- All four ways end in `acceptProposal` or `dismissProposal` (`inferred-actions.ts`). At the press they queue the write, then `moveOn`: the pressed id goes in `settling`, the next one is selected and focused, all before the answer. A refusal (`goBack`) selects the pressed one again, undims it and says so in the toast (`settleFailedNotice`). The new intent is never selected while the switch is on.
- `NEXT_TUNING` in `view-tuning.ts`: `selectNext` (off gives back the old rule, the RenameField path too), `settlingOpacity` 0.35, `pendingWaitMs` 3000, `panelRepeatMs` (the 250 of `doubleClickMs`), `focusFrames` 90.
- The dim: `nodeChrome.tsx` multiplies the body's opacity while the id is in `settling`, and marks the body `data-settling`. App prunes ids the graph no longer has.
- Undo: `undoLast` pops the newest settled proposal off `settledStack` and sets it as `pendingSelect`. The undo answer does not say what it undid, so an undo of some other write made after a settle pops the proposal too. Then it never comes back and the 3 s limit drops the wait.
- Held keys: `inferredKey` gives `ignore` for a repeating Enter, Delete, Backspace or F2, and App swallows it. Before, the repeat would have fallen through to `directKey` and opened the details.
- Double click: `panelPress` keeps the time of the last panel click module wide, because the panel of the next proposal is a new component and the second click lands on it.
- Not guessable 1: the live update that takes the pressed node away draws the nodes again and the focus falls to the page body (seen: focus on the next node 60 ms after the press, on BODY after the update). `keepFocusThroughUpdate` puts it back after each update while the page's pick is still the selection.
- Not guessable 2: `useSettledId` holds a new selection back 250 ms so a double click lands twice. A pick by the page is no click, so `pagePick` lets its panel open at once. Without it the panel blinked off for 250 ms on every press.
- Step 13: the actions row is one component, `InferredActions` in `EditPanel.tsx`, right under the header. The side panel is anchored at the top, so that holds by itself. The sheet under 600 px is anchored at the foot and grew with the text, so the proposal panel's sheet now keeps its whole height (`FIXED_SHEET`, the old max height).
- Step 20: a capture Tab handler in App (`useProposalTab`) with the pure `proposalTab`. Tab goes to the next proposal of the column, Shift+Tab to the one before and from the first to its fold row, Tab from the last is left to the page. An undrawn target is brought into view with `focusView` first and focused once drawn. `FoldButton` does the same for the first proposal. On the way the node left behind leaves the page, so the focus passes the body for a moment.
- The page mirrors the store's selection as `data-selected` on the html element, so a script can read a selection whose node is not in the page.
- Script changes. `e2e-readable`: `acceptTimed` and "the accepted intent is selected" (the assert at 529) no longer stand for the gate. In their place: Enter settles the five `inf-a` proposals in drawn order and each time the store holds exactly the expected next one (or none, the focus on the concept), the pressed one dims, the focus is on the next one, the toast names the file with Undo, and the view may only move when the next one did not stand clear at the old view. The old click-to-drawn bound of 2000 ms now bounds the press to the accepted node gone. Then a second report of five `inf-b` with titles and bodies of different lengths: buttons measured at 480 (sheet) and 1440, five clicks at one spot 1.5 s apart. `acceptTimed` stays for `--timings`, which is not a gate. `e2e-fold`: after Enter another proposal of the concept is selected and focused, the view stays, the undo selects the proposal back. Tab walks all 40 proposals of the fixture's column and Shift+Tab walks back to the row. `e2e-inferred`: selection after the accept (the other proposal), the undo (the one back), the renamed accept, the dismiss and its undo, the view after the accept, the dismiss and the undo. No assert removed there.
- Every selection assert fails with a dump (`tools/e2e-select-probe.mjs`): in the page or not, drawn selected, the store's ids, the focus, the view, the node's box, as json and a frame beside the run.
- Files outside the list: `W/app/next-proposal-model.ts` (new, the rule), `W/app/use-settled-id.ts` (one line, `pagePick`), `tools/e2e-select-probe.mjs` (new, the shared probe and dump). `nodeChrome.tsx` is the node style that dims.

### Numbers

- Step 13: Accept, Edit title and Dismiss stood within 0 px across 5 proposals at 1440 by 900 and across 6 in the sheet at 480 by 800.
- Step 13, all 5 gate runs of e2e-readable: 0 px both ways every time. Five clicks at one spot (1063, 99) 1.5 s apart accepted all 5 every time.
- Step 15: the view moved 0 px on 5 accepts in a row (e2e-readable), the accept in e2e-fold, and the accept, the dismiss and the undo in e2e-inferred. The newly selected stood 64 to 66, 64 to 66, 64 to 66 and 191 to 198 px from where the accepted one stood on screen (accepts 1 to 4 over 6 runs, the fifth leaves none). About 65 is the accepted intent taking its place above the fold row. 198 on the fourth, cause not traced. After the last accept the concept's intents stand in two columns (last frame), so the layout of the concept changes shape as the queue empties, which is the layout's, not this lane's.
- Step 16, press to the next one drawn as selected, 5 presses per run, timed in the page from the key event to the first frame that drew it. Medians of the 5 gate runs 15, 14, 14, 18, 13 ms, worst 16, 21, 19, 19, 18 ms, CPU 5 to 96 percent. Target 100 ms met in every run. Press to the accepted node gone 351 to 478 ms, measured only.
- `e2e-fold` failed once on the lane 18 unfold bound (median 1790 ms, limit 1500) at 30 percent CPU, then passed twice at 7 and 33 percent with 959 ms.
- A focus wait still running from an earlier Tab could take the focus back later. Every wait now has a number and a newer one (or a focus moved by anything else) ends it. Found when `e2e-fold` failed once with "Space on the row did not fold" right after the Tab walk.
- Sheet fix (verifier's second report): at 480 the buttons moved 31.7 to 40.8 px on the real page, and 2 of 5 clicks at one spot accepted on a fixture of 8 proposals with titles of 29 to 87 and bodies of 38 to 380 characters. The cause was not the text. The notice strip after an accept sits under the canvas (50, 69 and 87 px high) and shrinks the canvas area, and the sheet was anchored at its foot with half the area as height, so its top moved by the strip plus half of it again. The earlier check used no clicks that raised the strip between presses.
- Fix, sheet only: the top comes from `sheetTopPx` (area plus strip, times the unshared half) in `next-proposal-model.ts`, set by a resize observer in `EditPanel.tsx`. The foot gives way to the strip, and everything under the actions row scrolls in `data-inferred-scroll`, a `display: contents` wrapper on the wide panel so it does not change.
- Proof: new step 14 in `e2e-readable` (480 by 800, 8 proposals above) read 0 px across 8 and accepted 5 of 5 by clicks at (27, 481). It failed with 2 of 5 before the fix. Gate runs: e2e-readable 5 of 5, e2e-inferred and e2e-edit once, `verify all` 741 tests.
- View move probe (8 proposals, 5 accepts by Enter, 1440 by 2200 and 900, a temporary stack log at every set of the viewport, removed). The view moved on accepts 2 and 4 only, by (+528, -34) and (-528, -84) at 2200 and (+428, -33) and (-428, -68) at 900. Each time `PanelClear` in `GraphCanvas.tsx` set it, nothing else did, and no focus call panned.
- Nodes moved in graph space on all 5 accepts (10, 13, 6, 14, 11 boxes). The concept goes 498 to 938 px wide on accept 2 (declared intents in one column, then two, x 470 to 30) and back to x 470 on accept 4 with the declared intents swapping columns. The same shapes stand after a plain reload with the same intents (0 boxes differ), so it is the layout, not the live update. Not traced: which ELK step makes the second column (alone, 4 to 8 boxes of that size stay in one column).
- The next proposal at the old view, once the update landed: 0.50 and 0.49 inside the free area at 2200, 0.74 and 0.73 at 900. So at 900 the view moved with the next one at least half clear. `viewToClearPanel` (`keep-in-view.ts`) asks for the whole box inside the free area, not half, so a box a little out is centred. That is the lane's rule, not a half rule.
- Smallest change not made: for a page pick, `PanelClear` skips the pan while at least half the box is in the free area (`GraphCanvas.tsx`, `keep-in-view.ts`, a number in `PANEL_TUNING`). The places would still jump in graph space.

## Results

- Gate at the last code commit: `PASS all`, 740 tests (base 728).
- `e2e-readable` 5 of 5, `e2e-inferred` 5 of 5, both before the focus-wait fix. `e2e-fold` before it 3 of 5 (one unfold time bound at 47 percent CPU, one "Space on the row did not fold"), after it 4 of 5: the one fail is the lane 18 unfold bound again, median 2279 ms at 45 percent CPU at the start, the other four passed at 16 to 82 percent. Not 5 in a row.
- Once each, all pass: nested, wires, glance, live, edit, drift-marks, agents, agents-view.
- Frames in `.runs/frames-lane19/` (not in git): before the first accept, after the first, after the third, after the last, 1440 by 900, same view.

## Orchestrator's check

Gates, each on a committed head, the CPU load written beside every run:

| Head | Runs | Result |
|---|---|---|
| `aba6732`, the build | verify, fold 5, nested 2, readable 5, inferred 5, seven other scripts once | 24 of 25, 740 tests. The fail: `e2e-nested`, "the title moved 482 px on open" |
| the same head and its base | `e2e-nested` 10 times each | 9 of 10 on both, the same line. Not the lane's fault, fixed apart: the last section of [[steady-boxes]] |
| `602f4d0`, the sheet fix | verify, fold 2, nested 1, readable 3, five other scripts once | 12 of 12, 741 tests |
| `d0c76ce`, merged into `day-2` with the jump fix | verify, fold 2, nested 3, readable 5, inferred 2, seven other scripts once | 20 of 20 runs, 742 tests |

A fresh verifier ran 21 held-back checks on the real page at `aba6732`, on a copy of the example with 8 proposals whose titles run from 29 to 87 characters: 10 pass, 3 fail, 4 measured, 4 not proven.

| Check | Verdict | Numbers |
|---|---|---|
| Five by key | pass | each time exactly one node is selected, the one that stood under the accepted one. 5 files on disk |
| Five clicks at one spot | fail at 480 px, fixed in `602f4d0` | 1440 px: 5 of 5, the button moved 0 px. 480 px: 3 of 5, the button moved 32 to 41 px between presses. Cause: the notice after an accept is 50 to 87 px high and shrank the area the sheet hung in. Now 0 px and 5 of 5, held by a step of `e2e-readable` |
| The view stays | fail, open | zoom never changed. The view moved 528 px sideways on accepts 2 and 4, and 476 px on the first press |
| The last in the list, then to empty | pass | the one above is selected. At the end nothing is selected, the focus is on the concept and the fold row is gone |
| Dismiss three times | pass | each selects the next, no file written |
| Undo by click and by key | pass | the proposal is back at its place in the order and selected, the file is gone |
| Edit title, then Enter | measured | the next proposal is selected, as rule 8 says |
| Add by hand | pass inside the window | outside the window not proven |
| Two clicks 120 ms apart | pass | 1 accepted |
| Enter 5 times, 150 ms apart | measured | 5 accepted, each on a card drawn as selected at the press, no console error, no overlap |
| An accept the server refuses | pass | the proposal is still there and selected again, the toast says nothing was saved, no file, the dim is gone |
| Press to the next one drawn as selected | met | medians 15.9 and 15.3 ms, worst 22 ms, CPU 14 to 25 percent. Press to the accepted one gone: 336 to 358 ms |
| Read only | pass | the three buttons are disabled, keys and forced clicks do nothing |
| Scope and removed asserts | pass | four files outside the list, all named above. No dependency, nothing under `spec/`. Each removed assert has one for the new rule in its place |
| Tab when not drawn | pass | on this repo all 16 proposals of the largest concept are reached and Shift+Tab from the first lands on its own row. One view move of 542 px at the sixth stop |
| No pan to a new intent outside the window, keyboard only from start to end, an open intent beside, other concepts | not proven | the wheel zooms in the script's setup, and time |

Why the view moved, from a probe at `602f4d0` that logged every call that sets the view: it is not the lane's selection code. The first layout is worked out again after each accept and gives the concept another shape at some counts (498 to 938 px wide on the second accept, back on the fourth), and `PanelClear` then pans to get the whole box clear, where rule 15 says half. The numbers are in the builder notes above and in [[Known]]. It is call 26 of the [[Board]].

Frames, kept with the run records of 2026-12-08 and not in git. Seen by the orchestrator:

- After the first accept, 1440 by 900: **works**. The second proposal has the ring, the panel shows it with Accept where it was, the toast names the file with Undo, nothing else moved.
- After the last accept of the concept: the selection **works** (the concept has the ring, the panel is closed). **Not yet** for places: the eight intents now stand in two columns and the box is about twice as wide as before.
- The verifier's frame after the first accept, long titles, 1440 by 1500: **works**, the next card is selected and its text fills the panel.
- Not seen: the narrow sheet after its fix.

Merged into `day-2` as `d0c76ce` on 2026-12-08. Not on `main`.
