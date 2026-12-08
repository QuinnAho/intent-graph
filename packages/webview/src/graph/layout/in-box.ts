// lane 23: how the children inside a box are laid out. this is the one place that decides where a new
// declared box goes in its concept: a later rule (by wire order, by a remembered place) replaces this only.
//
// a concept's children are rarely joined by a wire, so elk sees each one as a component of its own and packs
// the components in rows about sqrt(total area) * aspect ratio wide. at the default 1.6 a concept went from one
// column to two when one more intent made the area big enough, and the children swapped columns. a tiny aspect
// ratio makes every row one component wide: one column, the same 20 px between boxes, so a concept that was one
// column keeps its height and a new box only pushes down what stands under it.

export interface InBoxTuning {
  /** off gives back elk's own packing inside a box, as before lane 23 */
  readonly boxOneColumn: boolean;
  readonly boxAspectRatio: number;
}

/** the elk options for the level inside a box, empty when the switch is off */
export function inBoxOptions(t: InBoxTuning): Record<string, string> {
  return t.boxOneColumn ? { 'elk.aspectRatio': String(t.boxAspectRatio) } : {};
}
