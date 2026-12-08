// lane 22 part d: the graph event carries what changed by id, and the page applies it.
// after any sequence of changes on disk, the graph the page holds by patches alone must equal
// the live graph composed fresh from a whole build, node for node and wire for wire.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';

import type { InferProposalRow } from '@intentgraph/shared/schemas';

import { build, toGraphJson } from '../src/build-graph.js';
import { readSpecAnchors } from '../src/parser/spec-md/anchors.js';
import { composeLiveGraph, exportShape, type LiveGraph } from '../src/live/compose.js';
import { GraphSource } from '../src/live/graph-source.js';
import { diffGraph, sentGraph, type SentGraph } from '../src/live/graph-patch.js';
import { applyGraphPatch, readGraphEvent, type HeldGraph } from '../../webview/src/transport/graph-patch.js';
import type { GraphJsonEnvelope } from '../../webview/src/transport/graph-json-loader.js';

const fixture = resolve(__dirname, '..', '..', '..', 'tests', 'fixtures', 'live-workspace');
const MAX_ITEMS = 500;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ig-graph-patch-'));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  return dir;
}

const proposal = (n: number): InferProposalRow => ({
  id: `p${n}`, folder: 'src', title: `Proposal ${n}`, body: `Proposal ${n}, read from the code.`, anchors: ['src/math.ts#add'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `h${n}`,
});

// the server's side: a composed graph with its version, as publish() makes it
function compose(dir: string, result: ReturnType<typeof build>, proposals: ReadonlyArray<InferProposalRow>, version: number): LiveGraph {
  const g = composeLiveGraph(result, readSpecAnchors(join(dir, 'spec')), null, dir, null, { proposals, problem: null }, null);
  g['_live_version'] = version;
  return g;
}

// what the page holds, without the build's clock
function seen(g: unknown): unknown {
  const { _generated_at: _gen, ...rest } = g as Record<string, unknown>;
  return rest;
}

type Op =
  | { readonly kind: 'title' | 'body' | 'new-spec' | 'drop-spec' | 'wire' | 'code' | 'new-code' | 'drop-code' | 'accept' | 'propose'; readonly n: number };

interface World {
  readonly dir: string;
  proposals: InferProposalRow[];
}

function apply(w: World, op: Op): string {
  const { dir } = w;
  const specFile = `spec/intents/extra-${op.n % 3}.md`;
  const codeFile = `src/extra-${op.n % 3}.ts`;
  const spec = (id: string, title: string, extra = ''): string => `---\nid: ${id}\ntitle: ${title}\nparent: concept-calculator\nconfidence: asserted\n${extra}---\n\n# ${title}\n\nMade by the test.\n`;
  switch (op.kind) {
    case 'title': {
      const file = 'spec/intents/adds-numbers.md';
      writeFileSync(join(dir, file), readFileSync(join(dir, file), 'utf8').replace(/^title: .*$/m, `title: Adding numbers, take ${op.n}`));
      return file;
    }
    case 'body': {
      const file = 'spec/intents/greets-by-name.md';
      writeFileSync(join(dir, file), `${readFileSync(join(dir, file), 'utf8')}\nOne more line ${op.n}.\n`);
      return file;
    }
    case 'new-spec':
      writeFileSync(join(dir, specFile), spec(`intent-extra-${op.n % 3}`, `Extra intent ${op.n}`, `realized_by:\n  - ${codeFile}\n`));
      return specFile;
    case 'drop-spec':
      if (existsSync(join(dir, specFile))) unlinkSync(join(dir, specFile));
      return specFile;
    case 'wire': {
      // a wire added or taken away: has-no-checks gets a realized_by to math.ts, or loses it
      const file = 'spec/intents/has-no-checks.md';
      const text = readFileSync(join(dir, file), 'utf8');
      const line = 'realized_by:\n  - src/math.ts#add\n';
      writeFileSync(join(dir, file), text.includes(line) ? text.replace(line, '') : text.replace(/\n---\n/, `\n${line}---\n`));
      return file;
    }
    case 'code':
      writeFileSync(join(dir, 'src/math.ts'), `export function add(a: number, b: number): number {\n  return a + b;\n}\nexport function times${op.n}(a: number): number {\n  return a * ${op.n};\n}\n`);
      return 'src/math.ts';
    case 'new-code':
      writeFileSync(join(dir, codeFile), `export function half${op.n}(x: number): number {\n  return x / 2;\n}\n`);
      return codeFile;
    case 'drop-code':
      if (existsSync(join(dir, codeFile))) unlinkSync(join(dir, codeFile));
      return codeFile;
    case 'propose':
      if (!w.proposals.some((p) => p.id === `p${op.n}`)) w.proposals = [...w.proposals, proposal(op.n)];
      return 'spec';
    case 'accept': {
      // the first open proposal becomes an intent file, and leaves the open list
      const p = w.proposals[0];
      if (!p) return 'spec';
      w.proposals = w.proposals.slice(1);
      const file = `spec/intents/accepted-${p.id}.md`;
      writeFileSync(join(dir, file), spec(`intent-accepted-${p.id}`, p.title, 'realized_by:\n  - src/math.ts#add\n'));
      return file;
    }
  }
}

const KINDS = ['title', 'body', 'new-spec', 'drop-spec', 'wire', 'code', 'new-code', 'drop-code', 'accept', 'propose'] as const;
const opArb: fc.Arbitrary<Op> = fc.oneof(...KINDS.map((kind) => fc.nat(20).map((n): Op => ({ kind, n }))));

// the page: an event as the server writes it, read and applied by id. null when it would fetch the whole graph
function pageStep(held: HeldGraph, last: SentGraph, graph: LiveGraph, version: number): { held: HeldGraph | null; next: SentGraph; patched: boolean } {
  const next = sentGraph(graph, version);
  const patch = diffGraph(last, next, graph, MAX_ITEMS);
  const ev = readGraphEvent(JSON.stringify(patch ? { version, patch } : { version }));
  expect(ev?.version).toBe(version);
  if (!ev?.patch) return { held: null, next, patched: false };
  return { held: applyGraphPatch(held, ev.version, ev.patch), next, patched: true };
}

describe('changes by id on the wire', () => {
  it('a one-title change sends one node and the version', () => {
    const w: World = { dir: workspace(), proposals: [proposal(1)] };
    const source = new GraphSource(w.dir);
    const g1 = compose(w.dir, source.update(null).result, w.proposals, 1);
    const s1 = sentGraph(g1, 1);
    const g2 = compose(w.dir, source.update(new Set([apply(w, { kind: 'title', n: 7 })])).result, w.proposals, 2);
    const patch = diffGraph(s1, sentGraph(g2, 2), g2, MAX_ITEMS);
    expect(patch?.base).toBe(1);
    expect(patch?.nodes.put.map((p) => (p.item as { id: string; title: string }).title)).toEqual(['Adding numbers, take 7']);
    expect(patch?.nodes.drop).toEqual([]);
    expect(patch?.edges.put).toEqual([]);
    expect(patch?.edges.drop).toEqual([]);
    expect(Object.keys(patch?.set ?? {}).sort()).toEqual(['_generated_at', '_live_version']);
  });

  it('after any sequence of changes the page holds what a fresh build composes', () => {
    let patchedSteps = 0;
    fc.assert(
      fc.property(fc.array(fc.array(opArb, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 5 }), (batches) => {
        const w: World = { dir: workspace(), proposals: [proposal(1), proposal(2)] };
        const source = new GraphSource(w.dir);
        let version = 1;
        let graph = compose(w.dir, source.update(null).result, w.proposals, version);
        let last = sentGraph(graph, version);
        let held: HeldGraph = { version, envelope: JSON.parse(JSON.stringify(graph)) as GraphJsonEnvelope };
        for (const batch of batches) {
          const paths = new Set(batch.map((op) => apply(w, op)).filter((p) => p !== 'spec'));
          version += 1;
          graph = compose(w.dir, paths.size > 0 ? source.update(paths).result : source.update(new Set()).result, w.proposals, version);
          // the wire is json, the page holds what it parsed
          const step = pageStep(held, last, JSON.parse(JSON.stringify(graph)) as LiveGraph, version);
          last = step.next;
          if (step.patched) {
            patchedSteps += 1;
            expect(step.held).not.toBeNull();
            held = step.held!;
          } else {
            held = { version, envelope: JSON.parse(JSON.stringify(graph)) as GraphJsonEnvelope };
          }
          const fresh = compose(w.dir, build({ repoRoot: w.dir }), w.proposals, version);
          expect(seen(held.envelope)).toEqual(seen(JSON.parse(JSON.stringify(fresh))));
        }
        rmSync(w.dir, { recursive: true, force: true });
      }),
      { numRuns: 25 },
    );
    // the fallback alone would pass too, so most steps must have gone by patch
    expect(patchedSteps).toBeGreaterThan(20);
  });

  it('the export shape is what the text round trip gave, edge ids aside, and its edge ids are the same on every parse', () => {
    const dir = workspace();
    const result = build({ repoRoot: dir });
    const { _generated_at: a, ...shape } = exportShape(result);
    const { _generated_at: b, ...old } = JSON.parse(toGraphJson(result)) as Record<string, unknown>;
    expect(typeof a).toBe('string');
    expect(typeof b).toBe('string');
    const ends = (edges: unknown): unknown => (edges as Array<{ id: string }>).map(({ id: _id, ...rest }) => rest);
    expect({ ...shape, edges: ends(shape['edges']) }).toEqual({ ...old, edges: ends(old['edges']) });
    expect(exportShape(build({ repoRoot: dir })).edges.map((e) => e.id)).toEqual(shape.edges.map((e) => e.id));
    expect(new Set(shape.edges.map((e) => e.id)).size).toBe(shape.edges.length);
  });

  it('a patch the page cannot place gives null, so the page fetches the whole graph', () => {
    const held: HeldGraph = { version: 3, envelope: { _format: 'f', _version: 1, nodes: [{ id: 'a' }, { id: 'b' }], edges: [] } as unknown as GraphJsonEnvelope };
    const patch = (over: object) => ({ base: 3, nodes: { put: [], drop: [] }, edges: { put: [], drop: [] }, set: {}, unset: [], ...over });
    // a missed version
    expect(applyGraphPatch(held, 5, patch({ base: 4 }))).toBeNull();
    // a change to a node the page does not have, a new node after one it does not have, a new node it has already
    expect(applyGraphPatch(held, 4, patch({ nodes: { put: [{ item: { id: 'z' } }], drop: [] } }))).toBeNull();
    expect(applyGraphPatch(held, 4, patch({ nodes: { put: [{ item: { id: 'c' }, after: 'z' }], drop: [] } }))).toBeNull();
    expect(applyGraphPatch(held, 4, patch({ nodes: { put: [{ item: { id: 'a' }, after: null }], drop: [] } }))).toBeNull();
    // one that fits: c first, b changed, a dropped
    const ok = applyGraphPatch(held, 4, patch({ nodes: { put: [{ item: { id: 'c' }, after: null }, { item: { id: 'b', title: 'B' } }], drop: ['a'] } }));
    expect(ok?.version).toBe(4);
    expect(ok?.envelope.nodes).toEqual([{ id: 'c' }, { id: 'b', title: 'B' }]);
    // the page's own graph is left as it was
    expect(held.envelope.nodes).toEqual([{ id: 'a' }, { id: 'b' }]);
    // an event with no patch or a broken one reads as a version alone
    expect(readGraphEvent('{"version":7}')).toEqual({ version: 7, patch: null });
    expect(readGraphEvent('{"version":7,"patch":{"base":6}}')).toEqual({ version: 7, patch: null });
    expect(readGraphEvent('not json')).toBeNull();
  });
});

// the start id: a restarted server counts versions from 1 again, so every event and the whole graph say which start they are of
describe('start id of the live server', () => {
  it('two starts give different ids, and the hello event, a change event and the whole graph carry the same one', async () => {
    const { startLiveServer } = await import('../src/live/server.js');
    const dir = workspace();
    mkdirSync(join(dir, 'web'), { recursive: true });
    writeFileSync(join(dir, 'web', 'index.html'), '<html><head></head><body></body></html>');
    const a = await startLiveServer({ root: dir, port: 0, webDir: join(dir, 'web') });
    const b = await startLiveServer({ root: dir, port: 0, webDir: join(dir, 'web') });
    const ctl = new AbortController();
    try {
      expect(a.boot()).toMatch(/^[0-9a-f]{16}$/);
      expect(a.boot()).not.toBe(b.boot());
      const res = await fetch(`${a.url}events`, { signal: ctl.signal });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let text = '';
      // one read stays pending across polls, so a read that lost the race is not dropped
      let pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
      const until = async (n: number): Promise<string[]> => {
        const end = Date.now() + 20000;
        while (Date.now() < end) {
          const datas = [...text.matchAll(/event: graph\ndata: (.*)\n/g)].map((m) => m[1]!);
          if (datas.length >= n) return datas;
          pending ??= reader.read();
          const r = await Promise.race([pending, new Promise<null>((ok) => setTimeout(() => ok(null), 500))]);
          if (r) {
            pending = null;
            if (!r.done) text += dec.decode(r.value);
          }
        }
        return [];
      };
      const hello = await until(1);
      expect(readGraphEvent(hello[0]!)?.boot).toBe(a.boot());
      const file = join(dir, 'spec', 'intents', 'adds-numbers.md');
      writeFileSync(file, readFileSync(file, 'utf8').replace('title: Adding two numbers gives their sum', 'title: Adding two numbers, start id test'));
      const datas = await until(2);
      expect(datas.length).toBeGreaterThanOrEqual(2);
      expect(readGraphEvent(datas[1]!)?.boot).toBe(a.boot());
      const whole = (await (await fetch(`${a.url}graph.json`)).json()) as Record<string, unknown>;
      expect(whole['_live_boot']).toBe(a.boot());
    } finally {
      ctl.abort();
      await a.close();
      await b.close();
    }
  }, 40000);
});
