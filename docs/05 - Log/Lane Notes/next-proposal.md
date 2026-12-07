---
lane: next-proposal
branch: next-proposal
worktree: .wt/next-proposal
status: go, starts when the polish round of lane 18 is on day-2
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

## Builder notes

## Results

## Orchestrator's check
