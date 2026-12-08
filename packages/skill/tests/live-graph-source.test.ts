// lane 22 part d: the live server's build redoes only what a change can reach.
// after any sequence of changes on disk, what GraphSource gives must equal build() from scratch,
// node for node, edge for edge (edge ids are new ulids on every parse, so edges compare by ends and kind).
import { cpSync, mkdtempSync, rmSync, unlinkSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';

import { build, type BuildGraphResult } from '../src/build-graph.js';
import { readSpecAnchors } from '../src/parser/spec-md/anchors.js';
import { GraphSource, isSpecPath } from '../src/live/graph-source.js';

const fixture = resolve(__dirname, '..', '..', '..', 'tests', 'fixtures', 'live-workspace');
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ig-graph-source-'));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  return dir;
}

// what a page or a test can see of a build: everything but the edge ids and the timestamps
function shape(r: BuildGraphResult): unknown {
  return {
    nodes: r.nodes.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, confidence: n.confidence, parentId: n.parentId })),
    edges: r.edges.map((e) => `${e.src}>${e.dst}:${e.kind}:${e.weight}`),
    summary: r.summary,
  };
}

const spec = (id: string, title: string, body: string, extra = ''): string =>
  `---\nid: ${id}\ntitle: ${title}\nparent: concept-calculator\nconfidence: asserted\n${extra}---\n\n# ${title}\n\n${body}\n`;

// one change on disk, and the relative path the watcher would report
type Op =
  | { readonly kind: 'title'; readonly n: number }
  | { readonly kind: 'body'; readonly n: number }
  | { readonly kind: 'new-spec'; readonly n: number }
  | { readonly kind: 'drop-spec'; readonly n: number }
  | { readonly kind: 'broken-spec'; readonly n: number }
  | { readonly kind: 'code'; readonly n: number }
  | { readonly kind: 'new-code'; readonly n: number }
  | { readonly kind: 'drop-code'; readonly n: number };

function apply(dir: string, op: Op): string {
  const specFile = `spec/intents/extra-${op.n % 3}.md`;
  const codeFile = `src/extra-${op.n % 3}.ts`;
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
      writeFileSync(join(dir, specFile), spec(`intent-extra-${op.n % 3}`, `Extra intent ${op.n}`, 'Made by the test.', `realized_by:\n  - ${codeFile}\n`));
      return specFile;
    case 'drop-spec':
      if (existsSync(join(dir, specFile))) unlinkSync(join(dir, specFile));
      return specFile;
    case 'broken-spec':
      writeFileSync(join(dir, specFile), '---\nid: [not closed\n---\n');
      return specFile;
    case 'code':
      writeFileSync(join(dir, 'src/math.ts'), `export function add(a: number, b: number): number {\n  return a + b;\n}\nexport function times${op.n}(a: number): number {\n  return a * ${op.n};\n}\n`);
      return 'src/math.ts';
    case 'new-code':
      writeFileSync(join(dir, codeFile), `export const extra${op.n} = ${op.n};\nexport function half${op.n}(x: number): number {\n  return x / 2;\n}\n`);
      return codeFile;
    case 'drop-code':
      if (existsSync(join(dir, codeFile))) unlinkSync(join(dir, codeFile));
      return codeFile;
  }
}

const opArb: fc.Arbitrary<Op> = fc.oneof(
  ...(['title', 'body', 'new-spec', 'drop-spec', 'broken-spec', 'code', 'new-code', 'drop-code'] as const).map((kind) => fc.nat(20).map((n): Op => ({ kind, n }))),
);

describe('GraphSource', () => {
  it('sorts a spec path from a code path', () => {
    expect(isSpecPath('spec/intents/a.md')).toBe(true);
    expect(isSpecPath('src/spec/a.ts')).toBe(false);
    expect(isSpecPath('packages/skill/src/a.ts')).toBe(false);
  });

  it('a spec change keeps the code part and a code change keeps the spec part', () => {
    const dir = workspace();
    const phases: string[] = [];
    const source = new GraphSource(dir, (p) => phases.push(p));
    source.update(null);
    expect(phases).toEqual(['spec', 'anchors', 'list', 'code']);
    phases.length = 0;
    source.update(new Set([apply(dir, { kind: 'title', n: 1 })]));
    expect(phases).toEqual(['spec', 'anchors']);
    phases.length = 0;
    source.update(new Set([apply(dir, { kind: 'code', n: 2 })]));
    expect(phases).toEqual(['list', 'code']);
  });

  it('after any sequence of changes it equals build() from scratch', () => {
    fc.assert(
      fc.property(fc.array(fc.array(opArb, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 5 }), (batches) => {
        const dir = workspace();
        const source = new GraphSource(dir);
        source.update(null);
        for (const batch of batches) {
          const paths = new Set(batch.map((op) => apply(dir, op)));
          const got = source.update(paths);
          const fresh = build({ repoRoot: dir });
          expect(shape(got.result)).toEqual(shape(fresh));
          expect([...got.anchors]).toEqual([...readSpecAnchors(join(dir, 'spec'))]);
        }
        rmSync(dir, { recursive: true, force: true });
      }),
      { numRuns: 25 },
    );
  });
});
