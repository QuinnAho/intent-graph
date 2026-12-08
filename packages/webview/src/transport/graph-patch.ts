// lane 22 part d: a graph event can carry what changed since the version before it, by id.
// the shape and the rule are the server's (packages/skill/src/live/graph-patch.ts): drop the ids in drop,
// then each put in order, one with `after` is new and goes right after that id (null: first), one without
// it takes the place of the item with its id. anything that does not fit gives null, and the page fetches
// the whole graph.json as before: the first load, a missed version, an event with no patch.

import type { GraphJsonEnvelope } from './graph-json-loader.js';

interface PatchPut {
  readonly item: unknown;
  readonly after?: string | null;
}

interface PatchList {
  readonly put: ReadonlyArray<PatchPut>;
  readonly drop: ReadonlyArray<string>;
}

export interface GraphPatch {
  readonly base: number;
  readonly nodes: PatchList;
  readonly edges: PatchList;
  readonly set: Readonly<Record<string, unknown>>;
  readonly unset: ReadonlyArray<string>;
}

/** what a graph event says: its version, and the patch from the version before when the server sent one */
export interface GraphEvent {
  /** the id of the server start that sent it. absent from an older server, then the version alone counts */
  readonly boot?: string;
  readonly version: number;
  readonly patch: GraphPatch | null;
}

/** the graph the page holds and the version it is */
export interface HeldGraph {
  /** the server start the graph came from, when the server says */
  readonly boot?: string;
  readonly version: number;
  readonly envelope: GraphJsonEnvelope;
}

const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const isList = (x: unknown): x is PatchList => isObject(x) && Array.isArray(x['put']) && Array.isArray(x['drop']);

/** reads the data of a graph event. a patch that does not have the right shape counts as none */
export function readGraphEvent(data: string): GraphEvent | null {
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(v) || typeof v['version'] !== 'number' || !Number.isFinite(v['version'])) return null;
  const p = v['patch'];
  const patch = isObject(p) && typeof p['base'] === 'number' && isList(p['nodes']) && isList(p['edges']) && isObject(p['set']) && Array.isArray(p['unset']) ? (p as unknown as GraphPatch) : null;
  const boot = v['boot'];
  return typeof boot === 'string' && boot !== '' ? { boot, version: v['version'], patch } : { version: v['version'], patch };
}

/** the start id and version of what a graph says it is, read from the whole graph the page fetched */
export function heldFrom(envelope: GraphJsonEnvelope): HeldGraph | null {
  const e = envelope as unknown as { _live_version?: unknown; _live_boot?: unknown };
  if (typeof e._live_version !== 'number') return null;
  return typeof e._live_boot === 'string' ? { boot: e._live_boot, version: e._live_version, envelope } : { version: e._live_version, envelope };
}

/**
 * true when the event is the one the page saw last: the same start and the same version.
 * a new start counts its versions from 1 again, so the version alone does not tell.
 */
export function isRepeatEvent(last: { readonly boot?: string; readonly version: number } | null, ev: GraphEvent): boolean {
  return last !== null && last.version === ev.version && last.boot === ev.boot;
}

const idOf = (x: unknown): string | null => (isObject(x) && typeof x['id'] === 'string' ? x['id'] : null);

function applyList<T>(items: ReadonlyArray<T>, list: PatchList): T[] | null {
  const drop = new Set(list.drop);
  const out = items.filter((x) => !drop.has(idOf(x) ?? ''));
  const index = new Map<string, number>();
  out.forEach((x, i) => index.set(idOf(x) ?? '', i));
  for (const p of list.put) {
    const id = idOf(p.item);
    if (id === null) return null;
    const at = index.get(id);
    if (p.after === undefined) {
      // a changed item takes its own place
      if (at === undefined) return null;
      out[at] = p.item as T;
      continue;
    }
    // a new item goes right after the one it follows
    if (at !== undefined) return null;
    const prev = p.after === null ? -1 : index.get(p.after);
    if (prev === undefined) return null;
    out.splice(prev + 1, 0, p.item as T);
    for (let i = prev + 1; i < out.length; i++) index.set(idOf(out[i]) ?? '', i);
  }
  return out;
}

/** the graph after this patch, or null when it does not apply to what the page holds */
export function applyGraphPatch(held: HeldGraph, version: number, patch: GraphPatch): HeldGraph | null {
  if (patch.base !== held.version) return null;
  const nodes = applyList(held.envelope.nodes, patch.nodes);
  const edges = applyList(held.envelope.edges, patch.edges);
  if (!nodes || !edges) return null;
  const next: Record<string, unknown> = { ...(held.envelope as unknown as Record<string, unknown>) };
  for (const k of patch.unset) delete next[k];
  for (const [k, v] of Object.entries(patch.set)) next[k] = v;
  next['nodes'] = nodes;
  next['edges'] = edges;
  const out = next as unknown as GraphJsonEnvelope;
  return held.boot === undefined ? { version, envelope: out } : { boot: held.boot, version, envelope: out };
}

/**
 * the graph after these events in order, or null when one has no patch or misses the one before it.
 * a patched event the page has already (a whole fetch can be ahead of its event) is passed over,
 * so when every event was, this gives back the held graph itself.
 */
export function applyGraphEvents(held: HeldGraph | null, events: ReadonlyArray<GraphEvent>): HeldGraph | null {
  if (!held || events.length === 0) return null;
  let at: HeldGraph | null = held;
  for (const ev of events) {
    // a patch never lands on a graph of another server start
    if (ev.boot !== undefined && ev.boot !== at?.boot) return null;
    if (!ev.patch || !at) return null;
    if (ev.version <= at.version) continue;
    at = applyGraphPatch(at, ev.version, ev.patch);
  }
  return at;
}
