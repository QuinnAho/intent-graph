// where to move the viewport so the selected node is not under the edit panel.
// pure: the canvas hands in boxes and the current view and gets a view back, or null to leave it.

import { PANEL_TUNING } from './view-tuning.js';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** free space left of the panel, or above it when the panel is a sheet at the foot (lane 17), in screen pixels */
export function freeArea(canvas: { width: number; height: number }, panelOpen: boolean, sheet = false): Box {
  if (panelOpen && sheet) {
    const above = canvas.height * (1 - PANEL_TUNING.sheetShare) - PANEL_TUNING.margin - PANEL_TUNING.gap;
    return { x: PANEL_TUNING.pad, y: PANEL_TUNING.pad, width: Math.max(1, canvas.width - 2 * PANEL_TUNING.pad), height: Math.max(1, above - PANEL_TUNING.pad) };
  }
  const right = panelOpen ? PANEL_TUNING.width + PANEL_TUNING.margin + PANEL_TUNING.gap : PANEL_TUNING.pad;
  const width = Math.max(1, canvas.width - PANEL_TUNING.pad - right);
  return { x: PANEL_TUNING.pad, y: PANEL_TUNING.pad, width, height: Math.max(1, canvas.height - 2 * PANEL_TUNING.pad) };
}

/** null when the node already sits inside the free area, else the view that centres it there */
export function viewToClearPanel(node: Box, view: View, canvas: { width: number; height: number }, sheet = false): View | null {
  const free = freeArea(canvas, true, sheet);
  const left = node.x * view.zoom + view.x;
  const top = node.y * view.zoom + view.y;
  const inside =
    left >= free.x && top >= free.y && left + node.width * view.zoom <= free.x + free.width && top + node.height * view.zoom <= free.y + free.height;
  if (inside) return null;
  return centreIn(free, node, view);
}

// the view that centres the node in the area, zoomed out only as far as it must to fit, never in
function centreIn(free: Box, node: Box, view: View): View {
  const fit = Math.min(free.width / node.width, free.height / node.height);
  const zoom = Math.max(PANEL_TUNING.minZoom, Math.min(view.zoom, fit));
  return {
    zoom,
    x: free.x + free.width / 2 - (node.x + node.width / 2) * zoom,
    y: free.y + free.height / 2 - (node.y + node.height / 2) * zoom,
  };
}

/** the share of a node's box, 0 to 1, that lies inside a screen area at this view */
export function shareInside(node: Box, view: View, area: Box): number {
  const left = node.x * view.zoom + view.x;
  const top = node.y * view.zoom + view.y;
  const w = node.width * view.zoom;
  const h = node.height * view.zoom;
  if (w <= 0 || h <= 0) return 0;
  const across = Math.max(0, Math.min(left + w, area.x + area.width) - Math.max(left, area.x));
  const down = Math.max(0, Math.min(top + h, area.y + area.height) - Math.max(top, area.y));
  return (across * down) / (w * h);
}

/** lane 23: a node the page picked (an accept) moves the view only when less than pickShowShare of it shows in the free area. a person's click keeps viewToClearPanel */
export function viewToShowPick(node: Box, view: View, canvas: { width: number; height: number }, sheet = false): View | null {
  if (shareInside(node, view, freeArea(canvas, true, sheet)) >= PANEL_TUNING.pickShowShare) return null;
  return viewToClearPanel(node, view, canvas, sheet);
}

/**
 * lane 20: with the dock the canvas holds no panel, the dock is beside it. a node the person pressed never moves the view.
 * a node the page picked (a count in the bar, Add intent, ?focus=, the next proposal) comes into the canvas only
 * when less than pickShowShare of it shows, and no room is kept for a panel
 */
export function viewInDock(node: Box, view: View, canvas: { width: number; height: number }, byPage: boolean): View | null {
  if (!byPage) return null;
  const free = freeArea(canvas, false);
  if (shareInside(node, view, free) >= PANEL_TUNING.pickShowShare) return null;
  return centreIn(free, node, view);
}
