// lane 23 round 2: the top level of a block stays where the engine put it at the load. concepts and constraints that
// no wire joins are separate components, and the engine packs them in rows by size, so one concept that grew by one
// intent made it pack the whole row again and boxes far from the accept moved a thousand px sideways. now the top
// level is worked out again only when a box comes to it or leaves it. a box that grew pushes what it now covers down
// or right with lane 18's pushApart, and it always starts from the anchor, so a shrink or an undo gives the places back.

import { pushApart, type PushedPlace } from './push-apart.js';

export interface TopBox {
  readonly id: string;
  readonly position: { x: number; y: number };
  readonly size: { width: number; height: number };
}

export interface TopTuning {
  /** off gives back the engine's places on every layout, as in round 1 */
  readonly topStays: boolean;
  readonly gapPx: number;
}

/** the top level placed from its anchor, or null when a box came or went and the engine's places should stand */
export function keepTop(anchor: ReadonlyArray<TopBox>, now: ReadonlyArray<TopBox>, gap: number): Map<string, PushedPlace> | null {
  if (anchor.length !== now.length) return null;
  const at = new Map(anchor.map((b) => [b.id, b]));
  if (at.size !== anchor.length || now.some((b) => !at.has(b.id))) return null;
  return pushApart(
    now.map((b) => {
      const a = at.get(b.id)!;
      return { id: b.id, x: a.position.x, y: a.position.y, width: a.size.width, height: a.size.height, nowWidth: b.size.width, nowHeight: b.size.height };
    }),
    gap,
  );
}

/** the anchor of each block's top level. a load clears it, so a fresh load is free to pack */
export class TopAnchors {
  private readonly slots = new Map<string, ReadonlyArray<TopBox>>();

  /** where the top level stands now. the engine's places when the switch is off or the set of boxes changed, then they are the anchor */
  place(slot: string, now: ReadonlyArray<TopBox>, t: TopTuning): Map<string, PushedPlace> {
    const kept = t.topStays ? keepTop(this.slots.get(slot) ?? [], now, t.gapPx) : null;
    if (kept) return kept;
    if (t.topStays) this.slots.set(slot, [...now]);
    return new Map(now.map((b) => [b.id, { x: b.position.x, y: b.position.y }]));
  }

  clear(): void {
    this.slots.clear();
  }
}
