// lane 22: counts how often node and wire components render, for tools/e2e-speed.mjs.
// the script sets the flag, does one thing, reads the counts and clears the flag.
// off it is one boolean check and writes nothing, so it stays in the built page.
// a count does not depend on how busy the machine is, so the gate can bound it.

/** renders by kind (a node type, or 'wire') and then by id */
export type RenderCounts = Record<string, Record<string, number>>;

export interface RenderCountHost {
  __igCountRenders?: boolean;
  __igRenders?: RenderCounts;
}

/** call in the body of a node or wire component: one more render of this kind and id, while the flag is on */
export function countRender(kind: string, id: string, host: RenderCountHost = globalThis as RenderCountHost): void {
  if (host.__igCountRenders !== true) return;
  const all = (host.__igRenders ??= {});
  const byId = (all[kind] ??= {});
  byId[id] = (byId[id] ?? 0) + 1;
}
