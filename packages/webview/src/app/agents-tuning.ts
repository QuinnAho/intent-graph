// design numbers for who is working on what (lane 14): the bar's group, the list under it and the mark on nodes
export const AGENTS_TUNING = {
  /** "3 minutes ago" in the list and the mark's title is worked out again this often */
  tickMs: 15000,
  /** a task longer than this is cut with an ellipsis, the full text stays in the title */
  taskCutChars: 120,
  /** a pick moves the view to the lane's nodes over this long */
  fitMs: 250,
  /** the list never takes more of the window's height than this, it scrolls inside */
  listMaxVh: 40,
  /** the "at work" mark, its icon and how far it sits above the node's top border */
  markIconPx: 12,
  markHeightPx: 18,
  /** the same mark on a code row of an open intent */
  rowMarkIconPx: 11,
  /** active: filled. idle: hollow and dashed. one hue, so the fill and the line tell them apart, not the colour. */
  activeFill: '#0e7c86',
  activeText: '#ffffff',
  idleLine: '#39c5cf',
  idleText: '#7fdbe3',
} as const;
