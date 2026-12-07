// keeps boxes at home and moves only the ones a grown box would now overlap (lane 18).
// pure: home boxes and current sizes in, positions out. it always starts from home, never from the
// last positions, so the order things were opened in does not matter and home sizes give home back.

export interface HomeBox {
  readonly id: string;
  /** where the box sits with everything folded and closed */
  readonly x: number;
  readonly y: number;
  /** its size with everything folded and closed */
  readonly width: number;
  readonly height: number;
  /** its size now */
  readonly nowWidth: number;
  readonly nowHeight: number;
}

export interface PushedPlace {
  readonly x: number;
  readonly y: number;
}

/** how b gives way to a: down when it lies below a at home, right when beside it, else never */
export function wayOf(a: HomeBox, b: HomeBox): 'down' | 'right' | null {
  if (b.y >= a.y + a.height) return 'down';
  if (b.x >= a.x + a.width) return 'right';
  return null;
}

/**
 * every box at home unless a box above or beside it grew or was pushed into it. then it moves the least
 * it must, in one direction, and keeps `gap` from that box (or its home gap, when the two faced each other at home
 * and that gap was smaller).
 * a pushed box pushes the next one on.
 */
export function pushApart(boxes: ReadonlyArray<HomeBox>, gap: number): Map<string, PushedPlace> {
  // nothing grew: home as it is. the code block has thousands of boxes and none of them ever grows
  if (boxes.every((b) => b.nowWidth === b.width && b.nowHeight === b.height)) return new Map(boxes.map((b) => [b.id, { x: b.x, y: b.y }]));
  const order = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const at = new Map(order.map((b) => [b.id, { x: b.x, y: b.y }]));
  // positions only grow, down or right, so a pass per box is room enough. the cap keeps an odd input from looping
  for (let pass = 0; pass <= order.length; pass++) {
    let moved = false;
    for (const a of order) {
      const pa = at.get(a.id)!;
      for (const b of order) {
        if (a === b) continue;
        const way = wayOf(a, b);
        if (way === null) continue;
        const pb = at.get(b.id)!;
        // a pair that faced each other at home keeps its home gap when that was smaller. a pair that only meets now,
        // after a push or a growth, gets the whole gap (polish round: a diagonal 20 px had become a 20 px gap)
        if (way === 'down') {
          const across = Math.min(pa.x + a.nowWidth, pb.x + b.nowWidth) - Math.max(pa.x, pb.x);
          const faced = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0;
          const need = pa.y + a.nowHeight + (faced ? Math.min(gap, b.y - (a.y + a.height)) : gap);
          if (across > 0 && pb.y < need) {
            pb.y = need;
            moved = true;
          }
        } else {
          const across = Math.min(pa.y + a.nowHeight, pb.y + b.nowHeight) - Math.max(pa.y, pb.y);
          const faced = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;
          const need = pa.x + a.nowWidth + (faced ? Math.min(gap, b.x - (a.x + a.width)) : gap);
          if (across > 0 && pb.x < need) {
            pb.x = need;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }
  return new Map([...at].map(([id, p]) => [id, { x: p.x, y: p.y }]));
}
