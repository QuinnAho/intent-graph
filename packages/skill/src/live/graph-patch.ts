// lane 22 part d: what changed between the last graph the server sent and the new one, by id and by value,
// so the graph event can carry it and the page need not fetch the whole graph.json again.
// the page applies it with applyGraphPatch (packages/webview/src/transport/graph-patch.ts):
// drop the ids in drop, then each put in order: an item with `after` is new and goes right after that id
// (null: first), one without it takes the place of the item with its id. the puts come in the new order,
// so when the items both graphs hold keep their order, the page ends with the new graph exactly.
// when they do not, or the change is large, there is no patch and the page fetches the whole graph.

export interface PatchPut<T> {
  readonly item: T;
  /** set only on a new item: the id it follows in the new order, null when it comes first */
  readonly after?: string | null;
}

export interface PatchList<T> {
  readonly put: ReadonlyArray<PatchPut<T>>;
  readonly drop: ReadonlyArray<string>;
}

export interface GraphPatch {
  /** the version this patch is applied to */
  readonly base: number;
  readonly nodes: PatchList<unknown>;
  readonly edges: PatchList<unknown>;
  /** top-level fields besides nodes and edges that changed or came, and the ones gone */
  readonly set: Readonly<Record<string, unknown>>;
  readonly unset: ReadonlyArray<string>;
}

/** the last graph sent, kept as text per item so a compare by value is a string compare */
export interface SentGraph {
  readonly version: number;
  readonly nodes: ReadonlyMap<string, string>;
  readonly nodeOrder: ReadonlyArray<string>;
  readonly edges: ReadonlyMap<string, string>;
  readonly edgeOrder: ReadonlyArray<string>;
  readonly top: ReadonlyMap<string, string>;
}

export interface PatchGraph {
  readonly nodes: ReadonlyArray<{ readonly id: string }>;
  readonly edges: ReadonlyArray<{ readonly id: string }>;
  readonly [key: string]: unknown;
}

const LISTS = new Set(['nodes', 'edges']);

/** the text of every item and top-level field of a graph, to diff the next one against */
export function sentGraph(graph: PatchGraph, version: number): SentGraph {
  const texts = (items: ReadonlyArray<{ readonly id: string }>): Map<string, string> => new Map(items.map((x) => [x.id, JSON.stringify(x)]));
  const top = new Map<string, string>();
  for (const [k, v] of Object.entries(graph)) if (!LISTS.has(k) && v !== undefined) top.set(k, JSON.stringify(v));
  return { version, nodes: texts(graph.nodes), nodeOrder: graph.nodes.map((n) => n.id), edges: texts(graph.edges), edgeOrder: graph.edges.map((e) => e.id), top };
}

function diffList(before: ReadonlyMap<string, string>, beforeOrder: ReadonlyArray<string>, after: ReadonlyMap<string, string>, afterOrder: ReadonlyArray<string>, items: ReadonlyArray<unknown>): PatchList<unknown> | null {
  // the items both hold must keep their order, or an insert by `after` would not give the new order
  const keptBefore = beforeOrder.filter((id) => after.has(id));
  const keptAfter = afterOrder.filter((id) => before.has(id));
  if (keptBefore.length !== keptAfter.length || keptBefore.some((id, i) => id !== keptAfter[i])) return null;
  // two items with one id cannot be put by id
  if (after.size !== afterOrder.length) return null;
  const put: PatchPut<unknown>[] = [];
  afterOrder.forEach((id, i) => {
    const old = before.get(id);
    if (old === undefined) put.push({ item: items[i], after: i === 0 ? null : afterOrder[i - 1]! });
    else if (old !== after.get(id)) put.push({ item: items[i] });
  });
  return { put, drop: beforeOrder.filter((id) => !after.has(id)) };
}

/** the patch from the last graph sent to the next one, or null when the page should fetch the whole graph */
export function diffGraph(last: SentGraph | null, next: SentGraph, graph: PatchGraph, maxItems: number): GraphPatch | null {
  if (!last) return null;
  const nodes = diffList(last.nodes, last.nodeOrder, next.nodes, next.nodeOrder, graph.nodes);
  const edges = diffList(last.edges, last.edgeOrder, next.edges, next.edgeOrder, graph.edges);
  if (!nodes || !edges) return null;
  if (nodes.put.length + nodes.drop.length + edges.put.length + edges.drop.length > maxItems) return null;
  const set: Record<string, unknown> = {};
  for (const [k, text] of next.top) if (last.top.get(k) !== text) set[k] = graph[k];
  const unset = [...last.top.keys()].filter((k) => !next.top.has(k));
  return { base: last.version, nodes, edges, set, unset };
}
