// Static graph build: combines /spec markdown parsing with the tree-sitter
// code walk to produce a complete L0 graph snapshot. Two outputs from the
// same pass: a `graph.json` dump (the L0 dogfood artifact per tech-spec §6
// phase 2 line 444) and a seeded SQLite database (the substrate of truth
// per ADR-0002).
//
// The build walks four sources and merges them into one node/edge set:
//
//   1. /spec/{intents,constraints,decisions,concepts}/*.md — parsed by
//      packages/skill/src/parser/spec-md/index.ts (p2-t04). Produces nodes
//      of kind {intent, constraint, decision, concept} plus `realizes`
//      edges where the frontmatter `parent` field points to another spec
//      node (per the parent→realizes mapping established in p2-t04).
//
//   2. packages/*/src/** files — walked by parser/fileWalker.ts and parsed
//      by parser/tree-sitter.ts (p2-t05). Each file produces:
//         a. one `code_module` node (the file itself), with `file_hash` =
//            SHA-256 of the content.
//         b. N `code_symbol` nodes (top-level declarations: functions,
//            classes, interfaces, type aliases, enums, exports).
//         c. one `produced_by` edge from each `code_symbol` to its
//            containing `code_module` (so the canvas can render a file as
//            the parent of its top-level symbols, and so traversal can ask
//            "what symbols are in this module").
//
//   3. Spec → code anchoring is NOT inferred at L0. The `realizes` edge from
//      `code_symbol` → `intent` (the load-bearing edge for drift detection)
//      requires a real authored anchor that does not exist in the spec
//      corpus yet. Phase 4's drift detection is what builds those edges via
//      the proposer; L0's job is only to surface the symbols and intents
//      separately so the human can author the anchors. This is consistent
//      with tech-spec §6 phase 2 line 445 — L0's gate is "find an intent
//      visually within 60s," not "edges to code are auto-extracted."
//
//   4. Coverage Verifier (p2-t07) reads the resulting graph and surfaces
//      orphans (intents with zero `realizes`-in, constraints with zero
//      `verified_by` outgoing). That's a verifier pass downstream of this
//      build, not part of the build itself.
//
// Output discipline:
//
//   - graph.json is JSON-as-export, never JSON-as-storage (CLAUDE.md hard
//     rule). It is regenerable from the SQLite seed and from /spec — never
//     read back as a source.
//
//   - The SQLite seed is created via the existing initDatabase + drizzle
//     insert path (no raw SQL outside the schema layer). The seed is
//     idempotent: re-running build() on the same DB drops and re-inserts
//     the static-build node/edge set. (Per-event_log audit of the seed
//     operation is a phase 4 concern — at L0, the build is a fresh
//     bootstrap, not a delta.)

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

import { ulid } from 'ulid';

import { parseSpecTree, type EdgeInsert, type NodeInsert } from './parser/spec-md/index.js';
import { collectProjectSnapshot } from './parser/fileWalker.js';
import { ParseCache } from './parser/cache.js';
import { extractUnknownSkeletons, UNKNOWN_SKELETON_NAME } from './parser/error-nodes.js';
import { extractCodeSymbols, parseFile } from './parser/tree-sitter.js';
import type { DbClient } from './db/client.js';
import { node as nodeTable, edge as edgeTable } from './db/schema.js';

export interface BuildGraphOptions {
  /** Repository root (the directory that contains /spec and /packages). */
  readonly repoRoot: string;
  /** Override the timestamp written to created_at / updated_at on rows. */
  readonly now?: number;
  /**
   * Optional override for the spec parser's root. Defaults to
   * `${repoRoot}/spec`. Tests pass a fixture root.
   */
  readonly specRoot?: string;
  /**
   * Path prefixes (relative to repoRoot, forward-slash-normalized) to skip
   * during the code walk. Default skips `claudemap/` (the read-only
   * reference fork — CLAUDE.md "do not lift" hard rule means we never
   * extract symbols from that subtree). Pass an empty array to walk
   * everything.
   */
  readonly skipPathPrefixes?: ReadonlyArray<string>;
  /** lane 22 part d: told how long each phase took (spec, list, code). the live server's timing lines read it */
  readonly onPhase?: (phase: 'spec' | 'list' | 'code', ms: number) => void;
}

const DEFAULT_SKIP_PATH_PREFIXES = ['claudemap/'] as const;

export interface BuildGraphSummary {
  readonly nodes: number;
  readonly edges: number;
  readonly specNodes: number;
  readonly codeModules: number;
  readonly codeSymbols: number;
  /**
   * Subset of `codeSymbols` whose qualified_name is the UNKNOWN_SKELETON_NAME
   * sentinel (per tech-spec §7-J + parser/error-nodes.ts). Reported separately
   * so the L0 dogfood seed shows a number — non-zero means the codebase has
   * partial-parse regions; the L0 gate (tech-spec line 445) does not fail
   * on these, but the count is informational for the verifier surface.
   */
  readonly skeletonSymbols: number;
  readonly warnings: ReadonlyArray<{ readonly file: string; readonly message: string }>;
  readonly errors: ReadonlyArray<{ readonly file: string; readonly message: string }>;
}

export interface BuildGraphResult {
  /** All node insert payloads from this build (spec + code). */
  readonly nodes: ReadonlyArray<NodeInsert | CodeNodeInsert>;
  /** All edge insert payloads from this build. */
  readonly edges: ReadonlyArray<EdgeInsert>;
  /** Aggregate counters for logging and the L0 dogfood gate. */
  readonly summary: BuildGraphSummary;
}

/**
 * Internal node insert for the code_module / code_symbol kinds. Mirrors the
 * shape of `NodeInsert` from spec-md/index.ts but covers the two kinds the
 * spec parser does not emit. Kept local rather than promoted to the shared
 * schemas package because the build pipeline is the only producer of these
 * payloads at L0.
 */
export interface CodeNodeInsert {
  readonly id: string;
  readonly kind: 'code_module' | 'code_symbol';
  readonly title: string;
  readonly body: string;
  readonly confidence: 'extracted';
  readonly parentId: string | null;
  readonly version: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/**
 * Pure build pass: walks /spec and the source tree, returns node + edge
 * payloads. Does not touch the database. The caller (`writeToDatabase` or
 * `writeToJson`) decides what to do with the result.
 */
export function build(opts: BuildGraphOptions): BuildGraphResult {
  const now = opts.now ?? Date.now();
  const repoRoot = resolve(opts.repoRoot);
  const phase = opts.onPhase ?? (() => {});
  const t0 = performance.now();
  const spec = buildSpecPart(opts.specRoot ?? `${repoRoot}/spec`, now);
  phase('spec', performance.now() - t0);
  const code = buildCodePart({ ...opts, now });
  return joinParts(spec, code);
}

/** Source 1: /spec markdown. */
export type SpecPart = ReturnType<typeof parseSpecTree>;

export function buildSpecPart(specRoot: string, now: number): SpecPart {
  return parseSpecTree(specRoot, { now });
}

/** what the walk made of one code file, kept by the live server while the file's bytes stay the same (lane 22 part d) */
export interface CodeFilePart {
  readonly hash: string;
  readonly nodes: ReadonlyArray<CodeNodeInsert>;
  readonly edges: ReadonlyArray<EdgeInsert>;
  readonly symbols: number;
  readonly skeletons: number;
  readonly warning: { readonly file: string; readonly message: string } | null;
}

/** relative path to what the walk made of it. a caller that keeps one across builds parses only the files that changed */
export type CodeFileCache = Map<string, CodeFilePart>;

/** Source 2: the tree-sitter walk of code files, in the walker's order. */
export interface CodePart {
  readonly nodes: ReadonlyArray<CodeNodeInsert>;
  readonly edges: ReadonlyArray<EdgeInsert>;
  readonly modules: number;
  readonly symbols: number;
  readonly skeletons: number;
  readonly warnings: ReadonlyArray<{ readonly file: string; readonly message: string }>;
}

export function buildCodePart(opts: BuildGraphOptions & { readonly now: number; readonly cache?: CodeFileCache }): CodePart {
  const repoRoot = resolve(opts.repoRoot);
  const phase = opts.onPhase ?? (() => {});
  let t = performance.now();
  const snapshot = collectProjectSnapshot(repoRoot);
  phase('list', performance.now() - t);
  t = performance.now();
  const parseCache = new ParseCache();
  const skipPrefixes = opts.skipPathPrefixes ?? DEFAULT_SKIP_PATH_PREFIXES;
  const nodes: CodeNodeInsert[] = [];
  const edges: EdgeInsert[] = [];
  const warnings: Array<{ readonly file: string; readonly message: string }> = [];
  let modules = 0;
  let symbols = 0;
  let skeletons = 0;
  const seen = new Set<string>();

  for (const file of snapshot.files) {
    if (skipPrefixes.some((p) => file.relativePath.startsWith(p))) continue;
    // Read the file once; the walker already validated it exists. Use the
    // absolute path for parsing (tree-sitter cares about extension dispatch,
    // not path resolution) and a stable canonical URI for the node id.
    const absolutePath = `${repoRoot}/${file.relativePath}`;
    let content: string;
    try {
      content = readFileSync(absolutePath, 'utf8');
    } catch {
      // The walker filtered binary/unreadable files already; if read still
      // fails we skip silently rather than failing the whole build. A future
      // hardening pass may surface these as warnings.
      continue;
    }
    const hash = createHash('sha256').update(content).digest('hex');
    seen.add(file.relativePath);
    const kept = opts.cache?.get(file.relativePath);
    const part = kept && kept.hash === hash ? kept : codeFilePart(file, absolutePath, content, hash, parseCache, opts.now);
    opts.cache?.set(file.relativePath, part);
    if (part.warning) warnings.push(part.warning);
    if (part.nodes.length === 0) continue;
    nodes.push(...part.nodes);
    edges.push(...part.edges);
    modules += 1;
    symbols += part.symbols;
    skeletons += part.skeletons;
  }
  // a file gone from the walk leaves the cache too
  if (opts.cache) for (const path of [...opts.cache.keys()]) if (!seen.has(path)) opts.cache.delete(path);
  phase('code', performance.now() - t);
  return { nodes, edges, modules, symbols, skeletons, warnings };
}

function codeFilePart(
  file: { readonly relativePath: string; readonly language: string },
  absolutePath: string,
  content: string,
  fileHash: string,
  cache: ParseCache,
  now: number,
): CodeFilePart {
  let parsed: ReturnType<typeof parseFile> = null;
  try {
    parsed = parseFile(absolutePath, content, cache);
  } catch (err) {
    // Tree-sitter native can throw on adversarial inputs (the 32 KiB
    // default buffer, embedded null bytes, malformed UTF-8). Surface as
    // a build warning rather than failing the whole pass — phase 7's
    // hardening can revisit when language coverage expands.
    const warning = { file: file.relativePath, message: `tree-sitter parse failed: ${(err as Error).message}` };
    return { hash: fileHash, nodes: [], edges: [], symbols: 0, skeletons: 0, warning };
  }
  // unsupported extension (e.g. .py at L0 — phase 7)
  if (!parsed) return { hash: fileHash, nodes: [], edges: [], symbols: 0, skeletons: 0, warning: null };

  const codeNodes: CodeNodeInsert[] = [];
  const codeEdges: EdgeInsert[] = [];
  let symbolCount = 0;
  let skeletonCount = 0;
  const moduleId = `code_module:${file.relativePath}`;

  codeNodes.push({
    id: moduleId,
    kind: 'code_module',
    title: file.relativePath,
    body: JSON.stringify({
      uri: toFileUri(absolutePath),
      language: file.language,
      file_hash: fileHash,
    }),
    confidence: 'extracted',
    parentId: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
  });

  const symbols = extractCodeSymbols(toFileUri(absolutePath), parsed);
  for (const symbol of symbols) {
    // Symbol id is stable across reparses provided file path + qualified
    // name + signature_hash all match. The composite-heuristic in
    // tree-sitter.ts is what decides identity *after* a parse change; for
    // a fresh build, this composite key is the canonical id.
    const symbolId = `code_symbol:${file.relativePath}#${symbol.qualified_name}#${symbol.signature_hash.slice(0, 12)}`;
    // parent_id is concept-boundary-only per tech-spec §4.1 line 179.
    // Module-contains-symbol is edge-expressed (the produced_by edge below;
    // see tech-spec §3.7 contain edges for the retrieval consumer). Setting
    // parentId here would make the renderer treat the symbol as a sub-flow
    // child of the module (graph-json-loader.ts:154 + ADR-0009), which is
    // not what §3.5 line 141 ("sub-flows for concept boundaries") asks for.
    codeNodes.push({
      id: symbolId,
      kind: 'code_symbol',
      title: symbol.qualified_name,
      body: JSON.stringify(symbol),
      confidence: 'extracted',
      parentId: null,
      version: 0,
      createdAt: now,
      updatedAt: now,
    });
    symbolCount += 1;

    codeEdges.push({
      id: ulid(),
      src: symbolId,
      dst: moduleId,
      kind: 'produced_by',
      weight: 1,
      body: null,
      createdAt: now,
    });
  }

  // Tech-spec §7-J: ERROR / MISSING tree-sitter regions surface as
  // synthetic `unknown_skeleton` code_symbol rows so phase-4 drift
  // detection can reason about partial-parse regions. The id includes
  // the start line+column because the sentinel qualified_name is
  // shared across regions; signature_hash alone is not unique within
  // a file when two regions share the same marker shape (e.g. two
  // ERROR nodes of the same node-type at different positions).
  const skeletons = extractUnknownSkeletons(toFileUri(absolutePath), parsed.entry.tree);
  for (const skeleton of skeletons) {
    const skeletonId = `code_symbol:${file.relativePath}#${UNKNOWN_SKELETON_NAME}#${skeleton.range.start.line}:${skeleton.range.start.column}`;
    codeNodes.push({
      id: skeletonId,
      kind: 'code_symbol',
      title: UNKNOWN_SKELETON_NAME,
      body: JSON.stringify(skeleton),
      confidence: 'extracted',
      parentId: null,
      version: 0,
      createdAt: now,
      updatedAt: now,
    });
    symbolCount += 1;
    skeletonCount += 1;

    codeEdges.push({
      id: ulid(),
      src: skeletonId,
      dst: moduleId,
      kind: 'produced_by',
      weight: 1,
      body: null,
      createdAt: now,
    });
  }
  return { hash: fileHash, nodes: codeNodes, edges: codeEdges, symbols: symbolCount, skeletons: skeletonCount, warning: null };
}

/** the spec and the code as one result, the spec first */
export function joinParts(spec: SpecPart, code: CodePart): BuildGraphResult {
  const allNodes = [...spec.nodes, ...code.nodes];
  const allEdges = [...spec.edges, ...code.edges];

  return {
    nodes: allNodes,
    edges: allEdges,
    summary: {
      nodes: allNodes.length,
      edges: allEdges.length,
      specNodes: spec.nodes.length,
      codeModules: code.modules,
      codeSymbols: code.symbols,
      skeletonSymbols: code.skeletons,
      warnings: [...spec.warnings, ...code.warnings],
      errors: spec.errors,
    },
  };
}

/**
 * Write the build result to the SQLite database. Idempotent: clears any
 * existing rows in `node` and `edge` first, then inserts the fresh set.
 * This is correct for L0 (the build is a fresh bootstrap, not a delta);
 * phase 4 introduces the event_log-driven incremental update path that
 * supersedes this.
 */
export function writeToDatabase(client: DbClient, result: BuildGraphResult): void {
  const tx = client.raw.transaction(() => {
    // Clear in dependency order (edges reference nodes via FK).
    client.db.delete(edgeTable).run();
    client.db.delete(nodeTable).run();

    // Insert nodes first so edge FKs resolve. Drizzle's better-sqlite3 driver
    // does not have a native bulk insert; chunk to avoid SQL parser limits
    // (SQLite default = 999 host parameters per statement; each row uses 9).
    const NODE_CHUNK = 100;
    for (let i = 0; i < result.nodes.length; i += NODE_CHUNK) {
      const chunk = result.nodes.slice(i, i + NODE_CHUNK);
      client.db.insert(nodeTable).values(chunk).run();
    }

    const EDGE_CHUNK = 100;
    for (let i = 0; i < result.edges.length; i += EDGE_CHUNK) {
      const chunk = result.edges.slice(i, i + EDGE_CHUNK);
      client.db.insert(edgeTable).values(chunk).run();
    }
  });
  tx();
}

/**
 * Render the build result as the canonical graph.json format (the L0 export
 * dump). The shape is intentionally simple and human-readable; it is NEVER
 * read back as a storage source per CLAUDE.md hard rule "No JSON-as-storage."
 */
export function toGraphJson(result: BuildGraphResult): string {
  return JSON.stringify(
    {
      _format: 'intentgraph-l0-export',
      _version: 1,
      _generated_at: new Date().toISOString(),
      summary: {
        nodes: result.summary.nodes,
        edges: result.summary.edges,
        spec_nodes: result.summary.specNodes,
        code_modules: result.summary.codeModules,
        code_symbols: result.summary.codeSymbols,
        skeleton_symbols: result.summary.skeletonSymbols,
      },
      nodes: result.nodes.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: JSON.parse(n.body) as unknown,
        confidence: n.confidence,
        parent_id: n.parentId,
      })),
      edges: result.edges.map((e) => ({
        id: e.id,
        src: e.src,
        dst: e.dst,
        kind: e.kind,
        weight: e.weight,
      })),
    },
    null,
    2,
  );
}

/** Canonical file:// URI for an absolute path. Windows paths are normalized. */
function toFileUri(absolutePath: string): string {
  const normalized = absolutePath.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}
