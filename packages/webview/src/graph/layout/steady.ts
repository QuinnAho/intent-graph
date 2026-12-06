// places a block from its home layout and what is open now (lane 18). no layout engine runs:
// each box keeps its home place inside its parent, a box that grew pushes its neighbours with
// pushApart, and a parent grows to hold its children. proposals that were folded at home go in one
// or two columns below the rest of their level.

import type { Node } from '@xyflow/react';

import type { Placement } from './nested.js';
import { pushApart } from './push-apart.js';

export interface HomePlace {
  readonly position: { x: number; y: number };
  /** the box's size at home, set for every box */
  readonly size: { width: number; height: number };
}

export interface SteadyTuning {
  readonly groupPad: number;
  readonly groupHeader: number;
  /** room above the proposals of a level */
  readonly bandGap: number;
  /** the padding the layout engine leaves at a level's top and left */
  readonly edgePad: number;
  readonly gapPx: number;
  readonly columnRows: number;
  readonly columnGapPx: number;
  readonly rowGapPx: number;
}

export interface SteadyInput {
  /** the block's shown nodes now */
  readonly nodes: ReadonlyArray<Node>;
  /** the block's layout with everything folded and closed. positions are inside the parent, as layoutNested gives them */
  readonly home: ReadonlyMap<string, HomePlace>;
  readonly sizeOf: (n: Node) => { width: number; height: number };
  /** extra height at the foot of a box (the fold row, an open intent's code rows) */
  readonly footOf: (n: Node) => number;
}

/** the column and row of each of n proposals: one column up to columnRows, then two of even length */
export function columnsOf(n: number, columnRows: number): Array<{ col: number; row: number }> {
  const cols = n > columnRows ? 2 : 1;
  const perCol = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => ({ col: Math.floor(i / perCol), row: i % perCol }));
}

export function steadyLayout(input: SteadyInput, t: SteadyTuning): Map<string, Placement> {
  const { nodes, home, sizeOf, footOf } = input;
  const ids = new Set(nodes.map((n) => n.id));
  const childrenOf = new Map<string, Node[]>();
  const top: Node[] = [];
  for (const n of nodes) {
    if (n.parentId !== undefined && ids.has(n.parentId)) {
      const list = childrenOf.get(n.parentId) ?? [];
      list.push(n);
      childrenOf.set(n.parentId, list);
    } else top.push(n);
  }
  const out = new Map<string, Placement>();
  const sizes = new Map<string, { width: number; height: number }>();
  const nowSize = (m: Node): { width: number; height: number } => sizes.get(m.id) ?? sizeOf(m);

  const level = (members: ReadonlyArray<Node>, nested: boolean, depth: number): void => {
    // children first, so each member knows its size now
    for (const m of members) {
      const kids = childrenOf.get(m.id);
      const foot = footOf(m);
      const own = sizeOf(m);
      const was = home.get(m.id)?.size;
      if (!kids || depth > nodes.length) {
        if (foot > 0) sizes.set(m.id, { width: own.width, height: own.height + foot });
        continue;
      }
      level(kids, true, depth + 1);
      let right = 0;
      let bottom = 0;
      for (const k of kids) {
        const p = out.get(k.id);
        if (!p) continue;
        const s = nowSize(k);
        right = Math.max(right, p.position.x + s.width);
        bottom = Math.max(bottom, p.position.y + s.height);
      }
      // a box never ends smaller than at home, so with nothing open it is its home size to the pixel
      sizes.set(m.id, {
        width: Math.max(was?.width ?? 0, own.width, right + t.groupPad),
        height: Math.max(was?.height ?? 0, bottom + t.groupPad + foot),
      });
    }

    const atHome = members.filter((m) => home.has(m.id));
    const fresh = members.filter((m) => !home.has(m.id));
    const pushed = pushApart(
      atHome.map((m) => {
        const h = home.get(m.id)!;
        const s = nowSize(m);
        return { id: m.id, x: h.position.x, y: h.position.y, width: h.size.width, height: h.size.height, nowWidth: s.width, nowHeight: s.height };
      }),
      t.gapPx,
    );
    let bottom = 0;
    for (const m of atHome) {
      const p = pushed.get(m.id)!;
      const size = sizes.get(m.id);
      out.set(m.id, size ? { position: p, size } : { position: p });
      bottom = Math.max(bottom, p.y + nowSize(m).height);
    }
    if (fresh.length === 0) return;

    // proposals unfolded since home: below the rest, so they push nothing in their own level
    const left = t.edgePad + (nested ? t.groupPad : 0);
    const y0 = atHome.length > 0 ? bottom + t.bandGap : t.edgePad + (nested ? t.groupHeader : 0);
    const colWidth = Math.max(...fresh.map((m) => nowSize(m).width));
    const slots = columnsOf(fresh.length, t.columnRows);
    const colY: number[] = [];
    for (const [i, m] of fresh.entries()) {
      const { col } = slots[i]!;
      const y = colY[col] ?? y0;
      const size = sizes.get(m.id);
      const position = { x: left + col * (colWidth + t.columnGapPx), y };
      out.set(m.id, size ? { position, size } : { position });
      colY[col] = y + nowSize(m).height + t.rowGapPx;
    }
  };

  level(top, false, 0);
  return out;
}
