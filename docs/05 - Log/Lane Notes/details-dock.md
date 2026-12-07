---
lane: details-dock
branch: details-dock
worktree: .wt/details-dock
status: go, starts after lanes 19 and 21. Lane 15 builds into the panel and comes after this one
go: owner, 2026-12-07 (call 17 of the Board, which settles call 10 too)
---
# Lane 20: docked details

## The ask

The owner picked the recommended side of call 17: a details panel that is always there, the way Blueprint docks its Details panel. A click selects, the panel shows it, and the graph never moves. Today the panel floats over the right of the canvas, covers what is under it, and the view pans to clear it after a click.

Call 10 is settled with it: a click only selects and shows details. The panel is to read as details, not as an edit in progress.

## What exists (read these, not the whole tree)

Read on 2026-12-07 at `cafb1bb`. `W/` is `packages/webview/src/`. Read the builder notes of [[readable]], [[steady-boxes]] and [[next-proposal]] first.

- **The panel** is `EditPanel` (`W/app/EditPanel.tsx:592`), mounted at `W/app/App.tsx:322` inside the canvas area, after `GraphCanvas`. It picks `CreateForm` (404), `InferredPanel` (502) or `NodeEditor` (178, with Save and Cancel at 303-308).
- **Its place** is an inline style, `PANEL` (lines 24-43): `position: absolute`, 12 px from the top, right and foot, 380 px wide, over the canvas. Under 600 px of window width (`PANEL_TUNING.sheetBelowPx`, `W/graph/view-tuning.ts:223`) it is a sheet at the foot (`SHEET`, lines 46-52), at most half the height. No media query, the width is read on resize in `usePanelStyle`.
- **When it shows**: one selected spec node (`pickEditNode`, `W/app/edit-model.ts:9`) or a proposal. A code node or no selection gives no panel at all.
- **What moves the view because of it**: `KeepInView` (`W/graph/GraphCanvas.tsx:99`) pans a selected node clear of the panel after `settleMs`. `KeepPickInView` (137) does it for a node the page picked. The pure rule is `W/graph/keep-in-view.ts`. `PageFitter` and `ApplyPickFit` (`W/graph/PickFit.tsx`) keep room at the right for the open legend through `legendCover` (`GraphCanvas.tsx:168`), which reads the window's width against `GLANCE_TUNING.narrowPx` (700).
- **Closing**: Escape clears the selection and reverts a changed draft first (`EditPanel.tsx:126`), an X button, and a click on the empty canvas.
- **Remembered state**: `localStorage` only, for example `intentgraph.legend.opened` (`W/store/ui-slice.ts:97-110`).
- **Checks that depend on the panel's place**: `tools/e2e-edit.mjs` (629, 689, 721, 918), `tools/e2e-inferred.mjs` (242-256, 306, 416, 420, 437), `tools/e2e-glance.mjs` (417-458, 469-473), `tools/e2e-readable.mjs` (540-567, the sheet at 480 px), `tools/e2e-live.mjs:185`, `tools/e2e-fold.mjs:519-524`.

## Scope

The dock:

1. From 900 px of window width up, the page has two parts side by side under the bar: the canvas and a dock at the right, 380 px wide. The canvas ends where the dock begins. Nothing of the graph is under the dock.
2. The dock is always there at that width, also with nothing selected. Selecting and deselecting never change the canvas's size.
3. Under 900 px the panel is the sheet at the foot that exists today, opened by a selection. This moves the 600 to 900 px range from a panel over the right half to the sheet. In a 700 px editor panel the right-hand panel covered more than half of the graph.
4. The dock can be folded to a rail of 28 px by a button on it and by one key, and opened the same way. The state is remembered the way the legend's is. While folded, a selection does not open it. What needs the panel opens it: Add intent, Edit title from the menu, and the button on the rail.
5. Folding and opening the dock change the canvas's width and nothing else: the view's zoom and translate stay, so every node keeps its place on screen and only the right edge shows more or less.

What it shows:

6. Nothing selected: a short empty state. One line that a click on a node shows its details here, and the three keys a new person needs.
7. A code node: its name, its kind and its path, read only. Several nodes: how many are selected.
8. A spec node: the same fields as today, drawn as details. Title and body read as text until they are hovered or focused. Save and Cancel show only when the draft differs from what is saved. With writes off the read-only line stays.
9. A proposal: `InferredPanel` as lane 19 left it, with its actions at the fixed place.
10. In the dock the X is gone, the fold button stands in its place. Escape still clears the selection and reverts a changed draft first. In the sheet nothing changes.

The view:

11. In dock mode a click on a node never moves the view. Measured: click 10 different nodes one after the other, at 1440 and at 900 px. Zoom and translate are equal before and after each, 0 px.
12. A node the page picks from outside the canvas (a count in the bar, Add intent, the address with `?focus=`) still comes into view when it is outside the window. In dock mode no room is kept for a panel.
13. Rules that read the window's width to know how wide the canvas is (the legend's cover, the narrow rules of the bar and the fit) read the canvas's own width where the dock takes room. At 900 px with the legend open the start view still shows the graph: say what a person sees.
14. The first fit and F fit the graph into the canvas beside the dock, with the same pads as today.

Checks:

15. Every end-to-end script passes at its own window size. Where a step parked a node under the panel or asserted "clear of the panel", it now asserts the dock rule at dock widths (the node is inside the canvas, the view did not move) and keeps the old assert at sheet widths. Name each changed step.
16. New steps in `tools/e2e-readable.mjs` or a new `tools/e2e-dock.mjs`: steps 2, 5, 6, 8, 11 and 12 at 1440 and 900, the sheet at 700 and 480, the fold button and its key, the remembered state after a reload, keyboard only from the canvas into the dock and back, and read only.
17. Frames under `.runs/frames-lane20/`: nothing selected, an intent selected, a draft being changed, a proposal selected, a code node selected, the dock folded, each at 1440 by 900. Then an intent selected at 900, 700 and 480 px. Then the same click at `day-2` and at this lane's head side by side, to show the graph standing still.

## Seams

- `DOCK_TUNING` holds the numbers: from which width, how wide, the rail, and `on`. With `on` false the floating panel of today comes back.
- The dock is a frame around the same panel content. What lane 15 adds goes into the content and does not know about the dock.
- The empty state and the code node view are one small component each.
- A dock the person can drag wider would change one number into a remembered one.

## Files the builder may touch

- `packages/webview/src/app/**`
- `packages/webview/src/graph/GraphCanvas.tsx`, `graph/keep-in-view.ts`, `graph/PickFit.tsx`, `graph/view-tuning.ts`
- `packages/webview/src/store/ui-slice.ts`, `src/styles/**`
- `packages/webview/tests/**`
- `tools/e2e-edit.mjs`, `e2e-inferred.mjs`, `e2e-glance.mjs`, `e2e-readable.mjs`, `e2e-live.mjs`, `e2e-fold.mjs`, and `tools/e2e-dock.mjs` (new)
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `packages/webview/src/graph/layout/**`, `graph/nodes/**`, `packages/skill/**`, `packages/extension/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. The new dock steps pass five times in a row. `e2e-edit`, `e2e-inferred`, `e2e-glance` and `e2e-readable` pass three times each. Every other end-to-end script passes once.
3. No new dependency. An assert is removed only where this note changes the rule it checked, and a new one stands in its place.
4. The numbers of step 11 are in the builder notes. The frames of step 17 exist.
5. With `DOCK_TUNING.on` false the page behaves as on the lane's base: `e2e-edit` and `e2e-inferred` of the base pass against it. Say how this was shown.

## Not in this lane

- A second view in the editor's side bar. The extension is parked.
- Dragging the dock wider, or moving it to the left.
- More about a code node than its name, kind and path.
- What the AI was shown and why (lane 15).
- Moving the legend into the dock.

## Stop clause

Stop and report after 120 minutes, or if the gate cannot be made green in two tries. If time runs short, finish and commit in this order: the dock and the view rule (steps 1 to 5 and 11 to 14), the checks, then what it shows (6 to 10). Stop and say so if the canvas cannot change its width without the view moving, or if more than 3 end-to-end scripts need more than their panel asserts changed.

## Reuse record

Looked at before the start, the builder adds what it finds:

- Blueprint's Details panel and the inspector of design tools (docked, always there, an empty state, fields that read as text until touched): borrow the rules.
- A resizable-panels library: skip for now, one fixed width and a fold button need a flex row and no dependency.
- `usePanelStyle` and the sheet in `EditPanel.tsx`: adopt for the narrow range.
- The legend's remembered state in `ui-slice.ts`: adopt its pattern for the fold state.

## Builder notes

## Results

## Orchestrator's check
