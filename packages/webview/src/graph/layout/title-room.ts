// how much room a spec node's title needs. pure, so the layout and the tests share it.

import { PROPOSAL_SIZE, TITLE_TUNING } from '../view-tuning.js';

/** lines a title takes when wrapped at word breaks into `widthPx`, a long word breaks too */
export function titleLines(label: string, widthPx: number): number {
  const perLine = Math.max(1, Math.floor(widthPx / TITLE_TUNING.charPx));
  const words = label.trim().split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return 1;
  let lines = 1;
  let used = 0;
  for (const word of words) {
    let len = word.length;
    if (len > perLine) {
      // a word longer than a line fills whole lines on its own
      if (used > 0) lines += 1;
      lines += Math.ceil(len / perLine) - 1;
      used = len % perLine === 0 ? perLine : len % perLine;
      continue;
    }
    if (used === 0) used = len;
    else if (used + 1 + len <= perLine) used += 1 + len;
    else {
      lines += 1;
      used = len;
    }
  }
  return lines;
}

/**
 * lines a title takes in `widthPx` with real text widths: a line breaks after a space or a hyphen, as the browser
 * breaks it, and a word wider than a line breaks anywhere (the title has overflow-wrap anywhere)
 */
export function titleLinesBy(label: string, widthPx: number, widthOf: (s: string) => number): number {
  const parts = label.trim().split(/\s+/).filter((w) => w.length > 0).flatMap((w) => w.split(/(?<=-)(?=.)/).map((text, i) => ({ text, spaced: i === 0 })));
  const space = widthOf(' ');
  let lines = 1;
  let used = 0;
  for (const p of parts) {
    const w = widthOf(p.text);
    const add = used === 0 ? w : used + (p.spaced ? space : 0) + w;
    if (add <= widthPx) {
      used = add;
      continue;
    }
    if (used > 0) lines += 1;
    const whole = Math.max(0, Math.ceil(w / widthPx) - 1);
    lines += whole;
    used = w - whole * widthPx;
  }
  return lines;
}

/** width left for the title text in a node `nodeWidth` wide */
export function titleWidth(nodeWidth: number, hasWarnings: boolean): number {
  const marks = TITLE_TUNING.statusMarkPx + TITLE_TUNING.driftMarkPx + (hasWarnings ? TITLE_TUNING.warningMarkPx : 0);
  return nodeWidth - TITLE_TUNING.headerChrome - marks;
}

/**
 * a proposal card's drawn height: its header around the title, the row of words and the "same as" line. with real
 * text widths it is the drawn height, without them the title's lines are estimated as for a spec node
 */
export function proposalHeight(label: string, nodeWidth: number, sameAs: boolean, widthOf: ((s: string) => number) | null): number {
  const room = nodeWidth - PROPOSAL_SIZE.titleChromePx;
  const lines = widthOf ? titleLinesBy(label, room, widthOf) : titleLines(label, room);
  const head = Math.max(PROPOSAL_SIZE.headMinPx, PROPOSAL_SIZE.headPadPx + lines * TITLE_TUNING.lineHeight);
  return head + PROPOSAL_SIZE.wordRowPx + (sameAs ? PROPOSAL_SIZE.sameAsPx : 0) + PROPOSAL_SIZE.borderPx;
}

/** height of a spec node: the base height, plus a line for each extra title line */
export function specNodeHeight(label: string, nodeWidth: number, hasWarnings: boolean, minHeight: number): number {
  const lines = titleLines(label, titleWidth(nodeWidth, hasWarnings));
  return Math.max(minHeight, TITLE_TUNING.baseHeight + (lines - 1) * TITLE_TUNING.lineHeight);
}
