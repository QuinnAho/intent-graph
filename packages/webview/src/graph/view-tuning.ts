// design numbers for the canvas. change them here, not in code.
export const VIEW_TUNING = {
  // vertical gap between the spec block and the code block in the layout
  specCodeGap: 240,
  // fixed width of a spec node. a 40 character title wraps to two lines with both marks beside it
  specNodeWidth: 420,
  // space between a concept's border and the intents inside it
  groupPad: 24,
  // room for the concept's own header above the intents inside it
  groupHeader: 64,
} as const;

// folded proposals (lane 12): one dashed row at a concept's foot, one box at the root for the rest
export const FOLD_TUNING = {
  // height of the row, and the room left under it to the concept's border
  rowPx: 28,
  rowGapPx: 8,
  // space between a concept's declared children and its unfolded proposals below them
  bandGap: 40,
  // the root box for proposals with no concept
  boxWidth: 320,
  boxHeight: 44,
  // the header of a concept stays this close to where it was when it folds or unfolds, px
  anchorPx: 40,
} as const;

// an intent opened in place to list its code (lane 13)
export const NEST_TUNING = {
  // height of one code row, and the room kept under the last row, px. an open node is as tall as its content,
  // so this room is the same on every node. the layout also reserves padPx per node, as spare room.
  rowPx: 26,
  padPx: 8,
  // height of the "2 code" line under the header, it fits the room a closed node already has
  togglePx: 24,
  // the title of a node that opens or closes stays this close to where it was on screen, px
  anchorPx: 40,
  // a click on a row in a browser tab brings the code node into view at this zoom at least
  revealZoom: 0.6,
  revealMs: 200,
} as const;

// steady boxes (lane 18): opening a fold or an intent moves only what it must
export const STEADY_TUNING = {
  // off gives back the full layout on every toggle, as before lane 18
  on: true,
  // the least room between a box and one it pushed, px. a pair that sat closer at home keeps its home gap
  gapPx: 64,
  // unfolded proposals stand in one column up to this many, then in two columns of even length. 24 puts every concept
  // of this repo (16 at most) in one column, which a narrow panel shows and which pushes no neighbour sideways.
  // the old value is 8. largest concept, 16 proposals, start view at zoom 0.7, measured in the polish round:
  // two columns 982 by 1520, one column 498 by 2546. 0 of 10 other boxes moved either way. code block drops 936 or 1962 px.
  // whole proposals, view panned so the row is at the top: at 1440 by 900 16 of 16 in two columns, 8 of 16 in one.
  // at 700 by 900 0 of 16 either way, the one column is cut by the right edge too and the second is not drawn
  columnRows: 24,
  // room between the two columns, and between two proposals in a column, px
  columnGapPx: 64,
  rowGapPx: 32,
} as const;

// fitting the graph to the canvas, the first time, on F and when the canvas changes size
export const FIT_TUNING = {
  padding: 0.2,
  maxZoom: 1.2,
  // low enough that a big graph still fits a narrow panel
  minZoom: 0.05,
  // a change of size smaller than this does not fit again, px
  refitPx: 8,
  // at most one fit again in this time, ms
  refitMs: 150,
  // lane 17: a fit the page does by itself never goes below this, so a 13 px title stays 9.1 px or more
  readableZoom: 0.7,
  // when the graph does not fit at that zoom, the top left of the block sits this far in from the canvas corner, px
  startInsetPx: 24,
} as const;

// proposals (lane 17): a planned one is fainter, its text still 4.5 to 1 against its box
export const PROPOSAL_TUNING = {
  plannedOpacity: 0.75,
  // the words under the title are drawn this much fainter again
  wordOpacity: 0.85,
  minContrast: 4.5,
} as const;

// a proposal's drawn height, so a column of them stacks tight (lane 18 polish). read off the drawn card at 6eb595a:
// header padding 12 and 12 around 18 px title lines, the header at least 44, the row of words 31, the "same as" line 18
// with its 2 px gap, the dashed border 1.5 on each side. the old estimate gave 66 to 86 px more.
export const PROPOSAL_SIZE = {
  headPadPx: 24,
  headMinPx: 44,
  wordRowPx: 31,
  sameAsPx: 18,
  borderPx: 3,
  // the title's room is the node width less the border 3, header padding 28, icon 18 and its gap 10
  titleChromePx: 59,
  // the title's weight and size, the family is the page's own
  titleFont: '600 13px',
} as const;

// the minimap and the line that says the view holds part of the graph (lane 17)
export const OVERVIEW_TUNING = {
  // the minimap is off until the code block has its own layout (owner, 2026-11-29). its code stays.
  minimapOn: false,
  // no minimap in a window narrower than this, px
  minimapMinPx: 700,
  minimapWidth: 180,
  minimapHeight: 120,
  // gap between the minimap and the canvas edges, px
  minimapMargin: 12,
} as const;

// status marks on nodes (lane 21)
export const MARK_TUNING = {
  // a pending node with no check linked draws no mark, the bar and the panel say it in words. off brings the mark back on every pending node
  quietPending: true,
} as const;

// wires and pins, blueprint style (adr 0031). see docs/03 - Research/2026-11-27 Blueprint Style Graph.md
export const WIRE_TUNING = {
  // forward wire: control offset is half the run, held between these
  forwardMin: 40,
  forwardMax: 220,
  // backward wire: 60 plus a quarter of the run, held between these
  backBase: 60,
  backMin: 60,
  backMax: 240,
  stroke: 2,
  hoverStroke: 3,
  hitWidth: 16,
  opacity: 0.85,
  // dash for supersedes only
  dash: '6 4',
  // pin dot size and its centre from the node top, the middle of the header row
  pinSize: 10,
  pinTop: 22,
  // gap between a node's top and the "3 code" count above its pin
  countGap: 4,
  // stacking: boxes, then wires, then everything else
  zBox: 0,
  zWire: 1,
  zNode: 2,
} as const;

// wire colour by edge kind, the source pin takes the same colour
export const WIRE_COLORS: Readonly<Record<string, string>> = {
  realizes: '#78a9ff',
  constrains: '#d29922',
  decides: '#a371f7',
  justifies: '#3fb950',
  supersedes: '#8b949e',
  syncs_with: '#39c5cf',
  depends_on: '#db61a2',
  produced_by: '#6e7681',
  references: '#8b949e',
};
export const WIRE_DEFAULT_COLOR = '#8b949e';

// header strip tint by node kind
export const HEADER_COLORS: Readonly<Record<string, string>> = {
  intent: 'rgba(120, 169, 255, 0.16)',
  constraint: 'rgba(210, 153, 34, 0.16)',
  decision: 'rgba(163, 113, 247, 0.16)',
  rationale: 'rgba(63, 185, 80, 0.14)',
  concept: 'rgba(57, 197, 207, 0.12)',
  code_module: 'rgba(139, 148, 158, 0.14)',
  code_symbol: 'rgba(139, 148, 158, 0.10)',
  counterexample: 'rgba(248, 81, 73, 0.14)',
  task: 'rgba(219, 97, 162, 0.14)',
};

// a kind's colour where it is drawn as a plain box, the minimap (lane 17). concepts hold the others, so they are faint
export const KIND_COLORS: Readonly<Record<string, string>> = {
  intent: '#78a9ff',
  constraint: '#d29922',
  decision: '#a371f7',
  rationale: '#3fb950',
  concept: 'rgba(57, 197, 207, 0.22)',
  code_module: '#8b949e',
  code_symbol: '#6e7681',
  counterexample: '#f85149',
  task: '#db61a2',
};
export const KIND_DEFAULT_COLOR = '#8b949e';

// elk options for every layout pass. right means left to right.
export const LAYOUT_TUNING = {
  direction: 'RIGHT',
  nodeNode: 64,
  betweenLayers: 120,
  padding: 30,
  // lane 23: the children inside a concept stand in one column, so an accept moves only what stands under the new box.
  // off gives back elk's packing: with the sheet's 8 proposals the concept went 498 to 938 px wide on the third accept.
  // a row is about sqrt(area) * ratio wide, two 420 px boxes need 860, so 0.01 keeps one column up to about 7 billion px² of children
  boxOneColumn: true,
  boxAspectRatio: 0.01,
  // lane 23 round 2: the top level keeps the places of the load, a box that grew pushes others down or right (keep-top.ts).
  // off gives back round 1: on this repo's copy the first accept in orchestration moved it and its constraints 1058 px left.
  // works with STEADY_TUNING.on, the steady path is where home is placed
  topStays: true,
} as const;

// room a spec node's title needs, so the layout knows the node's real height.
// the node reserves room for both marks even when none shows yet, so a drift report
// arriving later never changes a node's size.
export const TITLE_TUNING = {
  // a safe average width of one character at 13px semibold, wider than real
  charPx: 7.8,
  lineHeight: 18,
  // header padding on both sides, the icon and the gaps between icon, title and marks
  headerChrome: 28 + 18 + 20,
  statusMarkPx: 100,
  driftMarkPx: 84,
  warningMarkPx: 52,
  // node height with a one line title
  baseHeight: 76,
  // the row of words under an inferred node's title, and the "same as" line when it restates one
  inferredRowPx: 30,
  sameAsRowPx: 20,
} as const;

// the edit panel, and the room the graph keeps clear of it
export const PANEL_TUNING = {
  width: 380,
  margin: 12,
  // clear space between the panel and the node it edits
  gap: 20,
  // clear space at the other edges of the visible area
  pad: 24,
  minZoom: 0.1,
  // wait for the layout to settle after a selection before moving the view, ms
  settleMs: 250,
  // how long the view glides when it moves a node clear of the panel, ms
  panMs: 200,
  // lane 18: frames a node the page just picked may take to be measured before the view gives up on it
  pickFrames: 10,
  // lane 23: a node the page picked pans the view only when less than this share of its box shows in the free area. 1 is the old rule, the whole box
  pickShowShare: 0.5,
  // a new selection waits this long before the panel opens, so a double-click lands on the node twice, ms
  doubleClickMs: 250,
  // lane 17: under this window width the panel is a sheet at the foot, at most this share of the canvas height
  sheetBelowPx: 600,
  sheetShare: 0.5,
  // the body field's starting height: in the side panel, and in the sheet, where 180 px pushed Save out of the half height
  bodyMinPx: 180,
  sheetBodyMinPx: 96,
} as const;

// lane 20: the details dock at the right of the canvas, always there from fromPx of window width up
export const DOCK_TUNING = {
  // off gives back the floating panel over the canvas, as before lane 20
  on: true,
  // from this window width up the panel is a dock beside the canvas, under it the sheet at the foot
  fromPx: 900,
  width: 380,
  // the folded dock is a rail this wide with the button that opens it
  railPx: 28,
  // the key that folds and opens the dock, with no modifier and no text field focused
  foldKey: 'd',
} as const;

// lane 19: after an accept or a dismiss the next proposal of the same concept takes the selection, the view stays
export const NEXT_TUNING = {
  // off gives back the old rule: the accepted intent is selected once drawn and brought into view
  selectNext: true,
  // the accepted or dismissed node until the live update takes it away, so the press is seen to land
  settlingOpacity: 0.35,
  // a node to be selected once an update brings it is waited for this long, then dropped, ms
  pendingWaitMs: 3000,
  // a click on the panel's Accept or Dismiss this soon after the last one is the second half of a double click, ms
  panelRepeatMs: PANEL_TUNING.doubleClickMs,
  // frames the keyboard focus waits for a node that is not drawn yet. a Tab to an undrawn node pans 200 ms first,
  // and 30 frames missed it now and then in e2e-fold (37 of 40 reached once)
  focusFrames: 90,
} as const;

// matching the second click of a double-click to the title the first one hit
export const EDIT_TIMING = {
  doubleClickMs: 500,
  samePointPx: 6,
} as const;

// editing by wire
export const WIRE_EDIT_TUNING = {
  // a press has to move this far before it counts as a drag, so a click stays a click, px
  dragThresholdPx: 5,
  // how near a pin a dragged wire snaps to it, px
  connectRadiusPx: 28,
  // how long a notice stays up, ms. it also goes on the next click or key
  noticeMs: 6000,
  // a graph update waits this long at most for a held node to be let go, ms
  dragHoldMaxMs: 15000,
  // a refused drop's notice is shorter, it has no button, ms
  refusedNoticeMs: 6000,
} as const;
