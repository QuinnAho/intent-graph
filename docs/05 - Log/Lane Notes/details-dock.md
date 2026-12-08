---
lane: details-dock
branch: details-dock
worktree: .wt/details-dock
status: go, in work since 2026-12-08. Lane 15 builds into the panel and comes after this one
go: owner, 2026-12-07 (call 17 of the Board, which settles call 10 too)
---
# Lane 20: docked details

## The ask

The owner picked the recommended side of call 17: a details panel that is always there, the way Blueprint docks its Details panel. A click selects, the panel shows it, and the graph never moves. Today the panel floats over the right of the canvas, covers what is under it, and the view pans to clear it after a click.

Call 10 is settled with it: a click only selects and shows details. The panel is to read as details, not as an edit in progress.

## What exists (read these, not the whole tree)

Read again on 2026-12-08 at `269f0d4`, after lanes 19, 21, 23 and 22. `W/` is `packages/webview/src/`. Read the builder notes of [[readable]], [[steady-boxes]] and [[next-proposal]] first. Line numbers move: search for the name when one is off.

- **The panel** is `EditPanel` (`W/app/EditPanel.tsx:644`), mounted at `W/app/App.tsx:382` inside the canvas area, after `GraphCanvas` (373) and before `Legend` (384). It picks `CreateForm` (418), `InferredPanel` (569) or `NodeEditor` (180). Since lane 21 the status line of a node with no check linked is words, not a mark (`data-no-check`, 341).
- **Its place** is an inline style, `PANEL` (26): `position: absolute`, 12 px from the top, right and foot, 380 px wide, over the canvas. Under 600 px of window width (`PANEL_TUNING.sheetBelowPx`, `W/graph/view-tuning.ts:240`) it is a sheet at the foot (`SHEET`, 48), at most half the height. No media query, the width is read on resize in `usePanelStyle` (56).
- **When it shows**: one selected spec node (`pickEditNode`, `W/app/edit-model.ts:9`) or a proposal. A code node or no selection gives no panel at all.
- **What moves the view because of it**: `KeepInView` (`W/graph/GraphCanvas.tsx:101`) pans a selected node clear of the panel after `settleMs` (250). When the page itself picked the node it uses the half rule of lane 23 instead (`viewToShowPick`, line 130): no pan while at least half of the box shows (`PANEL_TUNING.pickShowShare`). `KeepPickInView` (141) does the same for the next proposal after an accept. The pure rules are in `W/graph/keep-in-view.ts`: `freeArea`, `viewToClearPanel`, `shareInside`, `viewToShowPick`. `PageFitter` (180) and `ApplyPickFit` (`W/graph/PickFit.tsx`) keep room at the right for the open legend through `legendCover` (`GraphCanvas.tsx:172`), which reads the window's width against `GLANCE_TUNING.narrowPx` (700).
- **Closing**: Escape clears the selection and reverts a changed draft first (`EditPanel.tsx:145`), an X button, and a click on the empty canvas.
- **Remembered state**: `localStorage` only, for example `intentgraph.legend.opened` (`W/store/ui-slice.ts:108`).
- **Speed, since lane 22**: a select renders 2 to 4 node components and takes about 17 ms on this repo's graph, and `node tools/e2e-speed.mjs --budget` fails when a count goes over its limit. Node and wire components are wrapped in memo, the store keeps a node that did not change as the same object (`W/graph/same-objects.ts`), and panels that list nodes read them through `useGraphNodesBesidesSelection` (`W/store/selectors.ts`) so a select does not render them. The dock must keep to this: it reads the one selected node, not the whole list, and a change of the canvas's width must not hand React Flow new node objects.
- **React Flow**: version 12 on `day-2`. A try of version 13 sits on the branch `flow-13` and may merge before or after this lane. It changes how `useStore` is called in `KeepInView`, `KeepPickInView` and `legendCover`. Build on what `day-2` has.
- **Checks that depend on the panel's place**: `tools/e2e-edit.mjs`, `tools/e2e-inferred.mjs`, `tools/e2e-glance.mjs`, `tools/e2e-readable.mjs` (the sheet at 480 px), `tools/e2e-live.mjs`, `tools/e2e-fold.mjs`, `tools/e2e-nested.mjs` and `tools/e2e-speed.mjs`. Search each for "panel" and "sheet": the line numbers of the first read are gone.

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
1b. `node tools/e2e-speed.mjs --budget` passes three times with no limit raised: a select with the dock there renders no more than before.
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
- Builder: lucide's `ChevronsRight` and `ChevronsLeft` for the fold and the rail, already a dependency: adopt. The folding sidebar of code editors (a rail with one button, a key to toggle, the state kept): borrow the rule. No new dependency.

## Builder notes

### The probe of the canvas's width (first, as the stop clause asks)

- The canvas area and the dock are two flex children of the middle row (`W/app/App.tsx`). The legend moved into the canvas area, so it still lies over the canvas's right side and not over the dock.
- React Flow keeps zoom and translate when its own box changes width: the transform counts from the top left, so only the right edge shows more or less. What did move the view was `PageFitter`: a change of width over `refitPx` (8) fits again while the person has not moved the view, and a fold changes the width by 352 px. The fix: `PageFitter` remembers the dock's place and fold at its last look, and when only the fold changed (`dockOnlyChange` in `W/app/dock-model.ts`) it takes the new size as seen and does not fit. A real resize of the window still fits as before.
- `KeepInView` ran again on any change of the canvas's size. In the dock it now looks again only when the selected node or its box changed, not when the canvas alone did.
- Measured with `tools/e2e-dock.mjs` on this repo's graph, read only: a fold and an open by button and by the key D at 1440 and at 900 px leave zoom and translate equal (0 px), the canvas grows by 352 px. The stop condition is not met.
- The guess held: nothing else read `window.innerWidth` for the canvas's size. `legendCover` gets the canvas's width already, its window test is the legend's own full-width rule under 700 px, which the dock never reaches (it starts at 900). The sheet test in `KeepInView` and `KeepPickInView` now reads the place from the store (`panelPlace`), set from the window's width in one listener in `W/app/Dock.tsx`. The bar's narrow rules stay on the window: the bar spans the window, dock included.

### What is built, by step

- 1, 2: `W/app/Dock.tsx` is the frame, a flex child at the right of the middle row, 380 px from 900 px of window width up (`DOCK_TUNING` in `W/graph/view-tuning.ts`). It is there with nothing selected, and a select or a clear never changes the canvas's size (measured over 10 clicks at 1440 and at 900).
- 3: under 900 px the panel is the sheet at the foot of today. `panelPlace` in `W/app/dock-model.ts` is the one rule: dock, or with `on` false the float from 600 up and the sheet under it, as before.
- 4: the fold button stands in the header where the X was, the rail has the button that opens it, and the key D toggles it when no field, menu or rename has the keyboard. The state is kept in `localStorage` under `intentgraph.dock.folded`. While folded a click selects and the dock stays folded, and Esc still clears the selection. Add intent and the cursor sent to the title (Enter, Edit details, F2 with unsaved text) open it, in `ui-slice.ts`.
- 5: see the probe.
- 6, 7: `DockIdle` in `Dock.tsx`: the empty state (one line, Click, F and Esc), a code node by name, kind and path, read only, and "N nodes selected". It reads the one selected node and the count through two selectors, not the list.
- 8: in the dock the title and body are fields with the class `ig-quiet-field`: no box until hovered or focused. Save and Cancel show only while the draft differs. Cancel in the dock hands the focus to the title, since the button goes. The read-only line stays.
- 9: `InferredPanel` as it was, in the dock with its actions at the top.
- 10: in the dock `CloseOrFold` draws the fold button for the X. Esc reverts a changed draft first, then clears. The sheet and the float are unchanged.
- 11: in the dock a node the person pressed never moves the view. `GraphCanvas` notes the node under the last pointer press, and `viewInDock` in `keep-in-view.ts` gives null for it.
- 12: a node the page picks (a count in the bar, ?focus=, a create, the next proposal) goes through `viewInDock` with the half rule of lane 23 and no room kept for a panel. A count click and ?focus= on a folded proposal failed before the press was told apart from the page's pick, so the split is load-bearing.
- 13: see the probe. With the legend open at 900 the canvas is 520 px, the legend takes 340 of it and 180 px of graph show (34 nodes in part or whole). F fits into those 180 px: 165 nodes, too small to read. Frames `legend-open-900` and `legend-open-after-f-900`.
- 14: the first fit and F read the `.react-flow` box, so they fit into the canvas beside the dock with the same pads. Shown by `e2e-readable` and `e2e-fold` passing at their sizes.
- In the dock the details show at once, without the 250 ms double-click wait: nothing moves under the pointer there. The float and the sheet keep the wait.

### Numbers of step 11

- 1440 by 900, this repo's graph, start view: 10 clicks on 10 different nodes, the view moved at most 0.00 px, zoom equal.
- 900 by 800, after F (the start view holds 4 whole nodes): 10 clicks on 10 nodes, at most 0.00 px.
- The same click on an intent at 1440 with the dock on moves the view 0 px, with `on` false 271 px (the old pan clear of the floating panel). Frame `same-click-1440-side-by-side`.

### Asserts changed in the end-to-end scripts (none removed, the old one holds where there is no dock)

1. `e2e-edit`, two places: the X closed the panel before the wire checks and before the right-click check. `closePanel` clicks the X where there is one, else presses Esc.
2. `e2e-edit`, double-click under the panel zone: the zone is the right of the canvas, read from the canvas's box, not the window's width.
3. `e2e-edit`, closing the panel from the keyboard: the X and Enter where there is one, else Esc from the title.
4. `e2e-edit`, the menu at the corner: the canvas's bottom right corner, not the window's (1270 at 1280 before).
5. `e2e-readable`, pins grabbed 6 px out: a pin whose grab area reaches past the canvas's right edge is skipped, as one past the window's was.
6. `e2e-fold`, this repo's first view at 1440 with the legend open: run with the dock folded. Open, the code block runs past the canvas's right edge after F in 1060 - 340 px. Not a panel assert.
7. `e2e-glance`, key hints on hover: the focus leaves the proposal before the hover. Beside the dock the bar count's node is often drawn when the count focuses it, and the Esc that follows makes that focus visible, which shows the keys by design. Failed 3 of 3 under load before, 3 of 3 pass after. Not a panel assert.
8. `e2e-wires` (outside the note's file list): the wire counts of this repo's first view run with the dock folded (they count the wires drawn in view: open, 6 of 8 went left to right against 0.9), and "on screen" for loose ends is the canvas's box, not the window's. Partly a panel assert.

Three scripts needed more than their panel asserts (`e2e-fold`, `e2e-glance`, `e2e-wires`). The stop clause says more than 3, so the lane goes on, at the edge of it.

### Acceptance check 5, the switch off

`DOCK_TUNING.on` set to false (only that line), the webview built, and `tools/e2e-edit.mjs` and `tools/e2e-inferred.mjs` as they are at `e2f8d13` run against it: both PASS (51 s, 22 s). Then set back to true. The same switch-off build gave the 271 px pan of the side-by-side frame.

### Frames (`.runs/day-6/frames-lane20/`, not in git), one line each

- `dock-empty-1440`: the graph with the Details column at the right, one line and three keys. Works.
- `dock-empty-900`: the same at 900, the canvas is 520 px and the start view cuts nodes at the dock's edge, the "F shows all" line says so. Works.
- `intent-selected-1440`: the intent outlined, its title and body in the dock as plain text, no Save. Works.
- `draft-changed-1440`: the title now a field with a box, "Unsaved", Save and Cancel under the body. Works.
- `proposal-selected-1440`: Accept, Edit title and Dismiss at the top of the dock, the graph where it was. Works.
- `code-node-selected-1440`: "Code file", eslint.config.mjs and its path, read only. Works.
- `dock-folded-1440`: a 28 px rail with the open button, the graph runs to the window's edge. Works.
- `intent-selected-readonly-1440` and `-900`: the read-only line on top, title and body as text. Works.
- `intent-selected-900`: the dock beside a 520 px canvas, the intent in view. Works.
- `intent-selected-700` and `-480`: the sheet at the foot, the selected node above it. Works, as before the lane.
- `legend-open-900`, `legend-open-after-f-900`: the legend and the dock leave a 180 px strip of graph, after F it is too small to read. Not yet: a call for the owner (fold the dock while the legend is open under some width, or the legend into the dock, which this lane leaves out).
- `same-click-1440-side-by-side`: four frames, dock off before and after (the view panned 271 px, the panel over the canvas), dock on before and after (0 px). Works.

### Runs on the lane's code (two runs in parallel, other agents on the machine, CPU 15 to 79 % during the dock clicks)

- `node tools/verify.mjs all`: PASS, 814 tests (801 on the base).
- `node tools/e2e-speed.mjs --budget --no-build`: 3 of 3 PASS, 0 over budget, a select renders 2 to 4 nodes, no limit raised.
- `e2e-dock`: 5 of 5 in a row PASS, 82 to 94 s.
- `e2e-edit`, `e2e-inferred`, `e2e-readable`: 3 of 3 each. `e2e-glance`: 3 of 3 after change 7 (0 of 3 before).
- Once each: `e2e-live`, `e2e-fold`, `e2e-nested`, `e2e-drift-marks`, `e2e-agents`, `e2e-agents-view` PASS, `e2e-wires` PASS after change 8. `e2e-extension` not run.

### Not done or not proven

- The body field in the dock keeps its 180 px start height, so a one-line body has empty room under it.
- The minimap's on/off rule still reads the window's width. The minimap is off by default (`OVERVIEW_TUNING.minimapOn`).
- Step 12 for Add intent is shown by `e2e-edit` (the new node selected, clear of the panel), not by a case where the new node starts outside the canvas.
- Fault found by a verifier: a changed draft was lost when the window crossed 900 px, since the dock and the sheet are two mounts of `NodeEditor` and the draft was state of one.
- Fix: `NodeEditor` keeps its changed draft in `panelDraft` of `ui-slice.ts` while it differs from what is saved, the new mount takes it up, and a pick of another node drops it. `e2e-dock` proves it both ways with Save and with Esc, and that Rename and Edit details open a folded dock (Rename did not, now it does).

## Results

## Orchestrator's check
