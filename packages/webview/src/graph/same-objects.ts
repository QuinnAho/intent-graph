// lane 22, part b: hand react flow the same object for every node and wire that did not change.
// react flow keeps a node's measured size and pin boxes only while the object it is handed stays the
// same (adoptUserNodes in @xyflow/system). a new object without them is drawn whatever the view, to be
// measured again, so a click that gives every node a new object mounts every node for a moment.

interface HasId {
  id: string;
}

/** same keys, and every value the same by identity */
export function shallowEqual(a: object, b: object): boolean {
  if (a === b) return true;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(ra[k], rb[k])) return false;
  }
  return true;
}

/** equal by value: plain objects and arrays compared through, everything else by identity */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  // a map, a set or a class instance is only equal to itself
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra);
  if (ka.length !== Object.keys(rb).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(rb, k) || !deepEqual(ra[k], rb[k])) return false;
  }
  return true;
}

// the old item wherever the new one with its id is equal, and the old list itself when nothing changed
function keepBy<T extends HasId>(prev: ReadonlyArray<T>, next: ReadonlyArray<T>, equal: (a: T, b: T) => boolean): ReadonlyArray<T> {
  if (prev === next) return prev;
  const old = new Map(prev.map((p) => [p.id, p]));
  let same = prev.length === next.length;
  const out = next.map((n, i) => {
    const p = old.get(n.id);
    const kept = p !== undefined && equal(p, n) ? p : n;
    if (same && kept !== prev[i]) same = false;
    return kept;
  });
  return same ? prev : out;
}

/** keeps the old object for every item equal by identity of its fields: the objects built from the same parts */
export function keepShallow<T extends HasId>(prev: ReadonlyArray<T>, next: ReadonlyArray<T>): ReadonlyArray<T> {
  return keepBy(prev, next, shallowEqual);
}

/** keeps the old object for every item equal by value: a live update that changes one label gives one new object */
export function keepEqual<T extends HasId>(prev: ReadonlyArray<T>, next: ReadonlyArray<T>): ReadonlyArray<T> {
  return keepBy(prev, next, deepEqual);
}

export interface MeasuredSize {
  width?: number;
  height?: number;
}

interface Placed extends HasId {
  position: unknown;
  measured?: MeasuredSize;
}

// equal by value on every field but the ones named
function equalBesides(a: object, b: object, skip: ReadonlySet<string>, equal: (x: unknown, y: unknown) => boolean): boolean {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra).filter((k) => !skip.has(k));
  const kb = Object.keys(rb).filter((k) => !skip.has(k));
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(rb, k) || !equal(ra[k], rb[k])) return false;
  }
  return true;
}

const NOT_MEASURED: ReadonlySet<string> = new Set(['measured']);
const NOT_PLACE: ReadonlySet<string> = new Set(['measured', 'position']);

/**
 * keepShallow for nodes, and round 2: a node that only moved carries the size react flow measured for it.
 * react flow keeps a new object's pin boxes only when it carries `measured`, and draws a node without pin boxes
 * whatever the view, so a moved node off screen would be mounted just to be measured again. a node whose data,
 * size or anything else but its place changed gets no size, so react flow measures it again.
 */
export function keepMoved<T extends Placed>(prev: ReadonlyArray<T>, next: ReadonlyArray<T>, measuredOf: (id: string) => MeasuredSize | undefined): ReadonlyArray<T> {
  if (prev === next) return prev;
  const old = new Map(prev.map((p) => [p.id, p]));
  let same = prev.length === next.length;
  const out = next.map((n, i) => {
    const p = old.get(n.id);
    let kept = n;
    if (p !== undefined && equalBesides(p, n, NOT_MEASURED, Object.is)) kept = p;
    else if (p !== undefined && equalBesides(p, n, NOT_PLACE, deepEqual)) {
      const m = measuredOf(n.id);
      if (m?.width !== undefined && m.height !== undefined) kept = { ...n, measured: { width: m.width, height: m.height } };
    }
    if (same && kept !== prev[i]) same = false;
    return kept;
  });
  return same ? prev : out;
}

/** true when the two lists hold the same nodes in the same order and only their selected flag may differ */
export function onlySelectionDiffers<T extends HasId & { selected?: boolean }>(prev: ReadonlyArray<T>, next: ReadonlyArray<T>): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i]!;
    const b = next[i]!;
    if (a === b) continue;
    if (a.id !== b.id || !shallowEqual({ ...a, selected: undefined }, { ...b, selected: undefined })) return false;
  }
  return true;
}
