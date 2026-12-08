// lane 22 part d: the live server's build, redone only where a change can reach.
// a spec file changes no code node and a code file no spec node, so each side is kept
// until one of its own files changes. a code change parses only the files whose bytes changed.
// what comes out is what build() makes from scratch, tests/live-graph-source.test.ts holds it to that.

import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import { buildCodePart, buildSpecPart, joinParts, type BuildGraphResult, type CodeFileCache, type CodePart, type SpecPart } from '../build-graph.js';
import { readSpecAnchors, type NodeAnchors } from '../parser/spec-md/anchors.js';

export type SpecAnchors = ReadonlyMap<string, NodeAnchors & { readonly file: string }>;

export interface GraphSourceState {
  readonly result: BuildGraphResult;
  readonly anchors: SpecAnchors;
}

/** true when a changed path is a spec file, the rest of the watched files are code */
export function isSpecPath(rel: string): boolean {
  return rel.startsWith('spec/');
}

export class GraphSource {
  private spec: SpecPart | null = null;
  private anchors: SpecAnchors | null = null;
  private code: CodePart | null = null;
  private readonly cache: CodeFileCache = new Map();

  constructor(
    private readonly root: string,
    private readonly onPhase: (phase: string, ms: number) => void = () => {},
  ) {}

  /** the graph after these paths changed, relative to the root. null rebuilds both sides. a throw keeps the last state. */
  update(paths: ReadonlySet<string> | null): GraphSourceState {
    const all = paths === null;
    const list = paths === null ? [] : [...paths];
    const specAgain = all || this.spec === null || this.anchors === null || list.some(isSpecPath);
    const codeAgain = all || this.code === null || list.some((p) => !isSpecPath(p));
    const now = Date.now();
    let spec = this.spec;
    let anchors = this.anchors;
    let code = this.code;
    if (specAgain) {
      let t = performance.now();
      // the same spec root build() reads, so problem paths read the same
      spec = buildSpecPart(`${resolve(this.root)}/spec`, now);
      this.onPhase('spec', performance.now() - t);
      t = performance.now();
      anchors = readSpecAnchors(join(this.root, 'spec'));
      this.onPhase('anchors', performance.now() - t);
    }
    if (codeAgain) code = buildCodePart({ repoRoot: this.root, now, cache: this.cache, onPhase: this.onPhase });
    // all three are set here: each was built above or kept from a build before
    this.spec = spec!;
    this.anchors = anchors!;
    this.code = code!;
    return { result: joinParts(this.spec, this.code), anchors: this.anchors };
  }
}
