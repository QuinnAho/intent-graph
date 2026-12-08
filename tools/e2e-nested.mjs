#!/usr/bin/env node
// proves an intent opens in place to list its code (lane 13). usage: node tools/e2e-nested.mjs [--no-build] [--frames]
// 1 a temp copy of the fixture on a --write live server, driven headless with real clicks and keys. one intent
//   cites a symbol and a bare file, one cites a symbol, one cites only code that is not there, one cites none.
//   checks the server's list, the count, the rows' order and words, open and close by click, O and the menu,
//   the title stays put, a row selects its code in a browser tab, open survives a rename, a move with undo
//   and a live update, every intent open with no overlap, every intent closed puts every node back within 1 px,
//   the menu near the right edge with the panel open, and 480 px. the count reads "2 code" closed, "hide 2 code" open.
//   1b the foot of an open node: 1, 2, 3 and 7 rows, with and without a chip, a title on two lines, 6 to 16 px each.
// 2 the same copy on a server without --write: open, close and a row click send only GET.
// 3 when the main checkout holds a real inference report: a temp copy of this repo with that report, one
//   proposal accepted and opened. click to settled layout, median of 5, under the lane's limit.
// 4 lane 18: on the fixture, open A then B equals B then A and closing both gives home. on the repo copy, opening
//   the accepted intent moves no box above or left of its concept and none in two directions, closing gives home.
// --frames writes the lane frames to .runs/frames-lane13, and the lane 18 frames to .runs/frames-lane18. no model call: every report is canned or copied.
// prints one line per step, then PASS|FAIL e2e-nested (time) - note. exit 0 only on pass.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawnBox, waitUntil } from './e2e-wait.mjs';
import { cpuLoad, pageState, viewProblem } from './e2e-select-probe.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wantFrames = args.includes('--frames');
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-nested', stamp);
const framesDir = join(root, '.runs', 'frames-lane13');
const frames18 = join(root, '.runs', 'frames-lane18');
mkdirSync(runDir, { recursive: true });
if (wantFrames) mkdirSync(framesDir, { recursive: true });
if (wantFrames) mkdirSync(frames18, { recursive: true });

// limits from the lane note
const SHOW_LIMIT_MS = 6000;
const STOP_LIMIT_MS = 10000;
const ANCHOR_PX = 40;
const BACK_PX = 1;
const OPEN_MEDIAN_MS = 1500;
const TIMED_RUNS = 5;
// lane 18's target for opening an intent on the repo copy, median of 5. printed as met or not met: drawing costs more than the layout now. the limit above is what fails
const STEADY_OPEN_TARGET_MS = 800;
// the lane's switch, read from the tuning. off gives back the full layout and the lane 18 checks are skipped
const steadyBlock = /STEADY_TUNING = \{([\s\S]*?)\} as const/.exec(readFileSync(join(root, 'packages', 'webview', 'src', 'graph', 'view-tuning.ts'), 'utf8'))?.[1] ?? '';
const STEADY = /^\s*on: true,/m.test(steadyBlock);
// lane 23 round 2's switch: the top level keeps its places through an accept. off skips its step
const TOP_STAYS = STEADY && /^\s*topStays: true,/m.test(/LAYOUT_TUNING = \{([\s\S]*?)\} as const/.exec(readFileSync(join(root, 'packages', 'webview', 'src', 'graph', 'view-tuning.ts'), 'utf8'))?.[1] ?? '');
const frames23 = join(root, '.runs', 'frames-lane23', 'round2');

const fixture = join(root, 'tests', 'fixtures', 'live-workspace');
const cli = join(root, 'packages', 'skill', 'src', 'live', 'cli.ts');
const webDir = join(root, 'packages', 'webview', 'dist');
const works = [];
const servers = [];
let browser = null;

function killAll() {
  for (const s of servers) {
    if (s.proc.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(s.proc.pid), '/t', '/f'], { stdio: 'ignore' });
    else s.proc.kill('SIGKILL');
  }
}
async function finish(ok, note) {
  if (browser) await browser.close().catch(() => {});
  killAll();
  for (const w of works) rmSync(w, { recursive: true, force: true });
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-nested (${secs()}s) - ${note}`);
  process.exit(ok ? 0 : 1);
}
const fail = (note) => finish(false, note);
process.on('SIGINT', () => void fail('interrupted'));

function freePort() {
  return new Promise((ok, bad) => {
    const s = createServer();
    s.on('error', bad);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); });
  });
}
function portOpen(port) {
  return new Promise((ok) => {
    const c = createConnection({ port, host: '127.0.0.1' });
    c.once('connect', () => { c.destroy(); ok(true); });
    c.once('error', () => ok(false));
  });
}
async function startServer(name, dir, write) {
  const port = await freePort();
  const log = createWriteStream(join(runDir, `${name}.log`));
  const proc = spawn(process.execPath, ['--import', 'tsx', cli, '--root', dir, '--port', String(port), '--web', webDir, ...(write ? ['--write'] : [])], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
  const s = { name, port, proc, lines: [] };
  servers.push(s);
  let buf = '';
  proc.stdout.on('data', (d) => {
    log.write(d);
    buf += d.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    for (const l of parts) s.lines.push(l);
  });
  proc.stderr.on('data', (d) => log.write(d));
  const end = Date.now() + 240000; // the repo server indexes 2400 nodes first, 52 s under full load
  while (Date.now() < end && proc.exitCode === null && !s.lines.some((l) => l.startsWith('live: '))) await new Promise((r) => setTimeout(r, 100));
  const live = s.lines.find((l) => l.startsWith('live: '));
  if (!live) await fail(`${name} did not start, see ${join(runDir, `${name}.log`)}`);
  s.url = live.slice('live: '.length).trim();
  return s;
}
async function stopServer(s) {
  if (s.proc.exitCode !== null) return true;
  const exited = new Promise((ok) => s.proc.once('exit', () => ok(true)));
  s.proc.stdin.write('stop\n');
  const done = await Promise.race([exited, new Promise((ok) => setTimeout(() => ok(false), STOP_LIMIT_MS))]);
  if (!done) return false;
  let open = await portOpen(s.port);
  for (let i = 0; i < 25 && open; i++) { await new Promise((r) => setTimeout(r, 200)); open = await portOpen(s.port); }
  return !open;
}

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const TWO = 'intent-adds-numbers';
const ONE = 'intent-greets-by-name';
const NONE = 'intent-has-no-checks';
const LOST = 'intent-finds-nothing';
const CONCEPT = 'concept-calculator';
const OTHER = 'concept-greeter';
const WITH_CODE = [TWO, ONE, LOST];

// the temp copy: two anchors with one a bare path, one intent whose code is not there, a second concept
function seedWork(work) {
  cpSync(fixture, work, { recursive: true });
  const two = join(work, 'spec', 'intents', 'adds-numbers.md');
  writeFileSync(two, readFileSync(two, 'utf8').replace('realized_by:\n  - src/math.ts#add\n', 'realized_by:\n  - src/math.ts#add\n  - src/greet.ts\n').replace(/realized_by:\r\n  - src\/math.ts#add\r\n/, 'realized_by:\r\n  - src/math.ts#add\r\n  - src/greet.ts\r\n'));
  writeFileSync(join(work, 'spec', 'intents', 'finds-nothing.md'), ['---', `id: ${LOST}`, 'title: Points at code that is not there', `parent: ${CONCEPT}`, 'confidence: asserted', 'target_kinds:', '  - function', 'realized_by:', '  - src/gone.ts#vanished', '  - src/math.ts#missing', '---', '', '# Points at code that is not there', '', 'One anchor names a file that is gone, one a symbol that is gone.', ''].join('\n'));
  writeFileSync(join(work, 'spec', 'concepts', 'greeter.md'), ['---', `id: ${OTHER}`, 'title: Greeter', 'parent: null', 'confidence: asserted', 'regeneration_scope: atomic', '---', '', '# Greeter', '', 'A second concept, so an intent can move.', ''].join('\n'));
}

// runs in the page: the count on each intent and the rows of each open one
function readNest() {
  const out = {};
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const id = el.getAttribute('data-id');
    const t = el.querySelector('[data-nest-toggle]');
    if (!t) continue;
    const rows = [...el.querySelectorAll('[data-code-row]')].map((r) => ({
      raw: r.getAttribute('data-code-raw'),
      state: r.getAttribute('data-code-state'),
      text: [...r.querySelectorAll('[data-code-name], [data-code-path], [data-code-note]')].map((s) => s.textContent).join(' | '),
      title: r.getAttribute('title') ?? '',
      height: r.getBoundingClientRect().height,
      border: getComputedStyle(r).borderStyle,
      pins: r.querySelectorAll('.react-flow__handle').length,
      inNode: r.closest('.react-flow__node') === el,
    }));
    out[id] = { count: Number(t.getAttribute('data-nest-count')), open: t.getAttribute('data-nest-open') === 'true', text: t.textContent.trim(), title: t.getAttribute('title') ?? '', rows };
  }
  return out;
}
// runs in the page: every node's place and size in flow space, independent of the view
function readPlaces() {
  const out = {};
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const m = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform);
    out[el.getAttribute('data-id')] = { x: m ? Number(m[1]) : NaN, y: m ? Number(m[2]) : NaN, w: el.offsetWidth, h: el.offsetHeight };
  }
  return out;
}
// runs in the page: pairs of drawn nodes that overlap, a box and what is inside it do not count
function readOverlaps(parents) {
  const els = [...document.querySelectorAll('.react-flow__node')].map((el) => ({ id: el.getAttribute('data-id'), r: el.getBoundingClientRect() }));
  const up = (id) => { const s = new Set(); let cur = id; for (let i = 0; cur && i < 50; i++) { s.add(cur); cur = parents[cur]; } return s; };
  const hits = [];
  for (let i = 0; i < els.length; i++) {
    for (let j = i + 1; j < els.length; j++) {
      const a = els[i];
      const b = els[j];
      if (up(a.id).has(b.id) || up(b.id).has(a.id)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 1 && h > 1) hits.push(`${a.id} x ${b.id}`);
    }
  }
  return hits;
}
const headerAt = (p, id) => p.evaluate((nid) => {
  const el = document.querySelector(`.react-flow__node[data-id="${nid}"] [data-node-title]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top };
}, id);
const moved = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
function placesDiff(a, b) {
  let worst = 0;
  let what = '';
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const p = a[id];
    const q = b[id];
    if (!p || !q) return { worst: Infinity, what: `${id} drawn only ${p ? 'before' : 'after'}` };
    const d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.w - q.w), Math.abs(p.h - q.h));
    if (d > worst) { worst = d; what = `${id} ${JSON.stringify(p)} -> ${JSON.stringify(q)}`; }
  }
  return { worst, what };
}
// the drawn nodes and their places, read once two reads a few frames apart agree
const stablePlaces = async (p) => {
  let last = '';
  const t = Date.now();
  let now = await p.evaluate(readPlaces);
  while (JSON.stringify(now) !== last && Date.now() - t < 10000) {
    last = JSON.stringify(now);
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    now = await p.evaluate(readPlaces);
  }
  return now;
};
// the places after a close, read once they are back within the limit or the wait is over, then the caller asserts
const placesBackTo = async (p, want) => {
  let diff = { worst: Infinity, what: '' };
  await waitUntil('every node back where it was', async () => {
    diff = placesDiff(want, await p.evaluate(readPlaces));
    return diff.worst <= BACK_PX;
  }).catch(() => {});
  return diff;
};
async function graphShape(url) {
  const graph = await (await fetch(new URL('graph.json', url))).json();
  const kindOf = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  const parents = {};
  for (const n of graph.nodes) if (n.parent_id && kindOf.get(n.parent_id) === 'concept') parents[n.id] = n.parent_id;
  return { graph, parents };
}
const frame = async (p, name, opts = {}) => {
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
  if (wantFrames) await p.screenshot({ path: join(framesDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
};
const closeLegend = async (p) => {
  if (await p.locator('[data-legend]').count()) {
    await p.locator('[data-legend-button]').click();
    await p.waitForTimeout(400);
  }
};
const waitOpen = (p, id, open) => p.waitForFunction(([nid, o]) => document.querySelector(`.react-flow__node[data-id="${nid}"] [data-nest-toggle]`)?.getAttribute('data-nest-open') === (o ? 'true' : 'false'), [id, open], { timeout: SHOW_LIMIT_MS });
// the layout is settled once no node moved or changed size for a few frames
const settled = (p) => p.evaluate(() => new Promise((done) => {
  let last = '';
  let same = 0;
  const tick = () => {
    const now = [...document.querySelectorAll('.react-flow__node')].map((e) => `${e.style.transform}|${e.offsetWidth}|${e.offsetHeight}`).join(';');
    same = now === last ? same + 1 : 0;
    last = now;
    if (same >= 3) done();
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}));
const toggleClick = async (p, id, open) => {
  await p.locator(`${node(id)} [data-nest-toggle]`).click();
  await waitOpen(p, id, open);
  await settled(p);
};
const waitVersion = async (p, before) => {
  await p.waitForFunction((v) => document.documentElement.dataset.graphVersion !== v, before, { timeout: SHOW_LIMIT_MS });
  await settled(p);
};
// a node outside the view is not drawn and a node still sliding is not where a click lands: wait until it is drawn
// and still, and fit the view once if it is not drawn after a moment
const ready = async (p, id) => {
  for (let tries = 0; ; tries++) {
    try { await drawnBox(p, node(id), id, 2000); return; } catch (e) {
      if (tries >= 4) throw e;
      await p.keyboard.press('f');
      await settled(p);
    }
  }
};
const titleClick = async (p, id, opts) => { await ready(p, id); await p.locator(`${node(id)} [data-node-title]`).click(opts); };
const focusNode = async (p, id) => { await ready(p, id); await p.locator(node(id)).focus(); };
// a node outside the view is not drawn, so fit first and read the count from the drawn node
const openNow = async (p, id) => {
  await p.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await p.keyboard.press('f');
  await settled(p);
  return (await p.evaluate(readNest))[id]?.open === true;
};
// lane 18: F alternates between all and the readable start (lane 17). an open concept now grows down, not
// sideways, so the readable start may hold part of it. F once more when the line says so, then it is all.
const fitAll = async (p) => {
  await p.keyboard.press('f');
  await settled(p);
  if (await p.locator('[data-partial-hint]').count()) {
    await p.keyboard.press('f');
    await settled(p);
  }
};
const onlySpec = (pl) => Object.fromEntries(Object.entries(pl).filter(([id]) => !id.startsWith('code_')));
// lane 18: which other top-level boxes moved and how far, and what the lane forbids: a move up or left, a move
// in two directions, a move of a box that lies above or left of the toggled one
function movesOf(before, after, tops, toggled) {
  const t = before[toggled];
  let moved = 0;
  let most = 0;
  const bad = [];
  for (const id of tops) {
    if (id === toggled) continue;
    const p = before[id];
    const q = after[id];
    if (!p || !q) { bad.push(`${id} not drawn`); continue; }
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    if (Math.abs(dx) <= BACK_PX && Math.abs(dy) <= BACK_PX) continue;
    moved += 1;
    most = Math.max(most, Math.abs(dx), Math.abs(dy));
    if (dx < -BACK_PX || dy < -BACK_PX) bad.push(`${id} moved up or left by ${dx}, ${dy}`);
    if (Math.abs(dx) > BACK_PX && Math.abs(dy) > BACK_PX) bad.push(`${id} moved in two directions, ${dx}, ${dy}`);
    if (t && (p.y + p.h <= t.y || p.x + p.w <= t.x)) bad.push(`${id} lies above or left of ${toggled} and moved ${dx}, ${dy}`);
  }
  return { moved, most: Math.round(most), bad, others: tops.filter((id) => id !== toggled).length };
}
const graphVersion = (p) => p.evaluate(() => document.documentElement.dataset.graphVersion ?? '');

try {
  if (!args.includes('--no-build')) {
    const b = spawnSync('pnpm --filter @intentgraph/webview build', { cwd: root, shell: true, encoding: 'utf8' });
    writeFileSync(join(runDir, 'webview-build.log'), (b.stdout || '') + (b.stderr || ''));
    if (b.status !== 0) await fail(`webview build failed, see ${join(runDir, 'webview-build.log')}`);
  }
  if (!existsSync(join(webDir, 'index.html'))) await fail('no webview build, drop --no-build');

  const { chromium } = await import('playwright');
  browser = await chromium.launch({ headless: true });
  const errors = [];
  const watch = (p, name) => {
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url || '')) errors.push(`${name}: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`));
  };

  // 1 the fixture on a --write server
  const work = mkdtempSync(join(tmpdir(), 'ig-nested-fixture-'));
  works.push(work);
  seedWork(work);
  const srv = await startServer('server-fixture', work, true);

  // the server's list: order, raw text, path, name, target, line, and no absolute path anywhere
  const shape0 = await graphShape(srv.url);
  const byId = new Map(shape0.graph.nodes.map((n) => [n.id, n]));
  const codeOfId = (id) => byId.get(id)?.code ?? null;
  const two = codeOfId(TWO);
  if (!two || two.map((r) => r.raw).join() !== 'src/math.ts#add,src/greet.ts') await fail(`server list for ${TWO}: ${JSON.stringify(two)}`);
  if (!two[0].target?.startsWith('code_symbol:src/math.ts#add#') || two[0].line !== 1 || two[0].name !== 'add' || two[0].symbol_missing) await fail(`server entry 1 for ${TWO}: ${JSON.stringify(two[0])}`);
  if (two[1].target !== 'code_module:src/greet.ts' || two[1].line !== undefined || two[1].name !== undefined) await fail(`server entry 2 for ${TWO}: ${JSON.stringify(two[1])}`);
  const lost = codeOfId(LOST);
  if (!lost || lost[0].target !== null || lost[1].target !== 'code_module:src/math.ts' || !lost[1].symbol_missing) await fail(`server list for ${LOST}: ${JSON.stringify(lost)}`);
  if (codeOfId(NONE) !== null) await fail(`${NONE} has a list: ${JSON.stringify(codeOfId(NONE))}`);
  const text0 = JSON.stringify(shape0.graph);
  const slash = work.replace(/\\/g, '/');
  if (text0.includes('file://') || text0.includes(slash) || text0.includes(JSON.stringify(work).slice(1, -1))) await fail('graph.json still holds an absolute path');
  const codeNodes = shape0.graph.nodes.filter((n) => n.kind === 'code_module' || n.kind === 'code_symbol');
  if (codeNodes.some((n) => typeof n.path !== 'string') || codeNodes.filter((n) => n.kind === 'code_symbol').some((n) => !(n.line >= 1))) await fail('a code node has no path from the root or a symbol no line');
  const realizes0 = shape0.graph.edges.filter((e) => e.kind === 'realizes').map((e) => e.id).sort();
  console.log(`ok server (${secs()}s) - ${TWO} lists ${two.length} in order with line ${two[0].line}, ${LOST} not found and symbol missing, ${NONE} none, ${codeNodes.length} code nodes with a path from the root, no absolute path, ${realizes0.length} realizes edges`);

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(page, 'fixture');
  await page.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-nest-toggle]').length >= 3, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await closeLegend(page);
  await settled(page);
  let nest = await page.evaluate(readNest);
  const want = { [TWO]: 2, [ONE]: 1, [LOST]: 2 };
  for (const [id, n] of Object.entries(want)) {
    if (nest[id]?.count !== n || nest[id].text !== `${n} code` || nest[id].open || nest[id].rows.length !== 0 || !nest[id].title) await fail(`closed count on ${id}: ${JSON.stringify(nest[id])}`);
  }
  if (nest[NONE]) await fail(`${NONE} shows a count`);
  if (Object.keys(nest).length !== 3) await fail(`counts on ${Object.keys(nest).join(', ')}, want 3`);
  // one count per node: no pin chip on an intent with code says "code", the count's title keeps the wire meaning
  const chips = await page.evaluate((ids) => ids.map((id) => [...document.querySelectorAll(`.react-flow__node[data-id="${id}"] [data-pin-count]`)].map((c) => c.textContent).join()), WITH_CODE);
  if (chips.some((c) => /code/.test(c))) await fail(`an intent with code still has a code chip: ${JSON.stringify(chips)}`);
  if (!/1 wire from the code block is not drawn/.test(nest[ONE].title)) await fail(`the count's title lost the wire meaning: ${nest[ONE].title}`);
  const places0 = await stablePlaces(page);
  await frame(page, 'n0-fixture-closed');
  console.log(`ok closed (${secs()}s) - counts ${WITH_CODE.map((id) => `"${nest[id].text}"`).join(', ')}, none on ${NONE}, nothing open`);

  // open by click: rows in the file's order, the title stays put, a row is part of the node and not a node
  let h0 = await headerAt(page, TWO);
  await toggleClick(page, TWO, true);
  let h1 = await headerAt(page, TWO);
  nest = await page.evaluate(readNest);
  const rows = nest[TWO].rows;
  // open, the count reads as the way to close
  if (nest[TWO].text !== 'hide 2 code') await fail(`the open count of ${TWO} reads "${nest[TWO].text}", want "hide 2 code"`);
  if (rows.map((r) => r.text).join(' / ') !== 'add | src/math.ts / src/greet.ts') await fail(`rows of ${TWO}: ${rows.map((r) => r.text).join(' / ')}`);
  if (rows.some((r) => r.pins !== 0 || !r.inNode || r.border !== 'none' || Math.abs(r.height - 26) > 2)) await fail(`a row looks like a node: ${JSON.stringify(rows)}`);
  if (rows.some((r) => !r.title)) await fail('a row has no title');
  if (!/select it in the graph/.test(rows[0].title)) await fail(`row title in a browser tab: ${rows[0].title}`);
  if (moved(h0, h1) > ANCHOR_PX) await fail(`the title moved ${Math.round(moved(h0, h1))} px on open`);
  let over = await page.evaluate(readOverlaps, shape0.parents);
  if (over.length) await fail(`open by click overlaps: ${over.join(', ')}`);
  await frame(page, 'n1-fixture-one-open');
  const closeUp = await page.locator(node(TWO)).boundingBox();
  if (wantFrames) await page.screenshot({ path: join(framesDir, 'n2-open-node-close.jpg'), type: 'jpeg', quality: 92, clip: { x: Math.max(0, closeUp.x - 12), y: Math.max(0, closeUp.y - 12), width: closeUp.width + 24, height: closeUp.height + 24 } });
  await toggleClick(page, TWO, false);
  let h2 = await headerAt(page, TWO);
  if ((await page.evaluate(readNest))[TWO].text !== '2 code') await fail('the closed count did not go back to "2 code"');
  let back = await placesBackTo(page, places0);
  if (back.worst > BACK_PX) await fail(`close by click left a node ${back.worst} px off: ${back.what}`);
  console.log(`ok click (${secs()}s) - rows "${rows.map((r) => r.text).join('" then "')}", 26 px, no border, no pins, title moved ${Math.round(moved(h0, h1))} and ${Math.round(moved(h0, h2))} px, no overlap, closed back within ${back.worst} px`);

  // the key O on the selected node, the focus stays on it. Tab reaches the node and each row.
  const focusedNode = () => page.evaluate(() => document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? null);
  await titleClick(page, TWO);
  await page.waitForTimeout(400);
  await focusNode(page, TWO);
  await page.keyboard.press('o');
  await waitOpen(page, TWO, true);
  await settled(page);
  if ((await focusedNode()) !== TWO) await fail(`after O the focus is on ${await focusedNode()}`);
  await page.keyboard.press('o');
  await waitOpen(page, TWO, false);
  await settled(page);
  if ((await focusedNode()) !== TWO) await fail(`after a second O the focus is on ${await focusedNode()}`);
  // O on a node with no code does nothing
  await titleClick(page, NONE);
  await focusNode(page, NONE);
  await page.keyboard.press('o');
  await page.waitForTimeout(400);
  if (Object.values(await page.evaluate(readNest)).some((x) => x.open)) await fail('O on a node with no code opened something');
  // Tab from the node before reaches the node, O opens it, Tab reaches its rows and Enter on a row does what a click does
  await page.keyboard.press('Escape');
  await page.locator('[data-edit-panel]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  await focusNode(page, TWO);
  await page.keyboard.press('o');
  await waitOpen(page, TWO, true);
  await settled(page);
  const tabbed = [];
  for (let i = 0; i < 6 && tabbed.length < 2; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => { const a = document.activeElement; return a?.hasAttribute('data-code-row') ? { row: a.getAttribute('data-code-row'), ring: getComputedStyle(a).outlineStyle !== 'none' } : null; });
    if (at && !tabbed.some((t) => t.row === at.row)) tabbed.push(at);
  }
  if (tabbed.length !== 2 || tabbed.some((t) => !t.ring)) await fail(`Tab reached rows ${JSON.stringify(tabbed)} of 2`);
  const target0 = two[0].target;
  const activeRow = () => page.evaluate(() => document.activeElement?.getAttribute('data-code-row') ?? null);
  await page.keyboard.press('Shift+Tab');
  // Enter goes to the focused row, so wait until the focus is on the first one
  await waitUntil('the focus on the first row', async () => (await activeRow()) === '0').catch(() => {});
  const rowAtEnter = await activeRow();
  await page.keyboard.press('Enter');
  const targetSelected = await waitUntil('the code node selected after Enter', () => page.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.classList.contains('selected'), target0)).catch(() => false);
  if (!targetSelected) {
    await page.screenshot({ path: join(runDir, 'enter-fail.jpg'), type: 'jpeg', quality: 70 }).catch(() => {});
    await fail(`Enter on a row did not select its code ${target0}: the focus was on row ${rowAtEnter}, selected now ${await page.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((e) => e.getAttribute('data-id')).join())}, screenshot ${join(runDir, 'enter-fail.jpg')}`);
  }
  await focusNode(page, TWO);
  await page.keyboard.press('o');
  await waitOpen(page, TWO, false);
  await settled(page);
  console.log(`ok keys (${secs()}s) - O opens and closes with the focus kept on the node, O on no code does nothing, Tab reaches ${tabbed.length} rows with a ring, Enter on a row selects its code`);

  // the row click centred the code node, so fit again: the intent may be outside the view and not drawn
  await page.keyboard.press('f');
  await settled(page);
  // a rename field takes the letter, nothing toggles
  await titleClick(page, TWO);
  await page.keyboard.press('F2');
  const field = page.locator('[data-rename-field]');
  await field.waitFor({ timeout: 3000 });
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-rename-field'), null, { timeout: 3000 }).catch(() => {});
  if (!(await page.evaluate(() => document.activeElement?.hasAttribute('data-rename-field')))) await field.click();
  await page.keyboard.press('End');
  await page.keyboard.type('o');
  await page.waitForTimeout(300);
  const typed = await field.inputValue();
  if (!typed.endsWith('o') || (await page.evaluate(readNest))[TWO].open) await fail(`O in the rename field: "${typed}", open ${(await page.evaluate(readNest))[TWO].open}`);
  await page.keyboard.press('Escape');
  await field.waitFor({ state: 'detached', timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.locator('[data-edit-panel]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});

  // the menu: show, hide, and disabled with its reason on a node with no code
  const menuPick = async (id, item) => {
    await titleClick(page, id, { button: 'right' });
    await page.locator('[data-context-menu="intent"]').waitFor({ timeout: 3000 });
    const entry = page.locator(`[data-menu-item="${item}"]`);
    const info = { label: (await entry.innerText()).trim(), disabled: (await entry.getAttribute('aria-disabled')) === 'true', title: (await entry.getAttribute('title')) ?? '' };
    return { entry, info };
  };
  let m = await menuPick(TWO, 'toggle-code');
  if (m.info.label !== 'Show code' || m.info.disabled) await fail(`menu entry on a closed node: ${JSON.stringify(m.info)}`);
  await m.entry.click();
  await waitOpen(page, TWO, true);
  await settled(page);
  m = await menuPick(TWO, 'toggle-code');
  if (m.info.label !== 'Hide code') await fail(`menu entry on an open node: ${JSON.stringify(m.info)}`);
  await m.entry.click();
  await waitOpen(page, TWO, false);
  await settled(page);
  m = await menuPick(NONE, 'toggle-code');
  const reason = await page.locator('[data-menu-reason]').innerText().catch(() => '');
  if (!m.info.disabled || !m.info.title || !/no code/i.test(reason)) await fail(`menu entry on a node with no code: ${JSON.stringify(m.info)}, note "${reason}"`);
  await m.entry.click({ force: true });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  if (Object.values(await page.evaluate(readNest)).some((x) => x.open)) await fail('the disabled menu entry opened something');
  console.log(`ok menu (${secs()}s) - "Show code" opens, "Hide code" closes, disabled on ${NONE} with "${reason}"`);

  // code that is not there: one row says not found, one says the symbol is missing
  await toggleClick(page, LOST, true);
  nest = await page.evaluate(readNest);
  const lostRows = nest[LOST].rows;
  if (lostRows.map((r) => r.state).join() !== 'not-found,symbol-missing') await fail(`not found rows: ${JSON.stringify(lostRows)}`);
  if (lostRows[0].text !== 'vanished | src/gone.ts | code not found' || lostRows[1].text !== 'missing | src/math.ts | symbol not found, file linked') await fail(`not found words: ${lostRows.map((r) => r.text).join(' / ')}`);
  await frame(page, 'n3-not-found');
  const lostBox = await page.locator(node(LOST)).boundingBox();
  if (wantFrames) await page.screenshot({ path: join(framesDir, 'n3-not-found-close.jpg'), type: 'jpeg', quality: 92, clip: { x: Math.max(0, lostBox.x - 12), y: Math.max(0, lostBox.y - 12), width: lostBox.width + 24, height: lostBox.height + 24 } });
  // a click on a row that was not found does nothing
  const sel0 = await page.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((e) => e.getAttribute('data-id')).join());
  // the row is aria-disabled, playwright will not click that without force
  await page.locator(`${node(LOST)} [data-code-row="0"]`).click({ force: true });
  await page.waitForTimeout(300);
  const sel1 = await page.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((e) => e.getAttribute('data-id')).join());
  if (sel1 !== sel0) await fail(`a click on a row not found changed the selection: ${sel0} -> ${sel1}`);
  await toggleClick(page, LOST, false);
  console.log(`ok not found (${secs()}s) - "${lostRows[0].text}" and "${lostRows[1].text}", a click on the first does nothing`);

  // a click on a row in a browser tab selects the code node and brings it into view
  await toggleClick(page, TWO, true);
  await page.locator(`${node(TWO)} [data-code-row="1"]`).click();
  await page.waitForFunction(() => document.querySelector('.react-flow__node[data-id="code_module:src/greet.ts"]')?.classList.contains('selected'), null, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  await page.waitForTimeout(500);
  const shown = await page.evaluate(() => {
    const el = document.querySelector('.react-flow__node[data-id="code_module:src/greet.ts"]');
    const c = document.querySelector('.react-flow').getBoundingClientRect();
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { selected: el.classList.contains('selected'), inView: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom };
  });
  if (!shown?.selected || !shown.inView) await fail(`a row click in a browser tab: ${JSON.stringify(shown)}`);
  // a double-click and Enter on a code node change nothing in a browser tab
  const before = await page.evaluate(readPlaces);
  await page.locator(node('code_module:src/greet.ts')).dblclick();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  if (placesDiff(before, await page.evaluate(readPlaces)).worst > BACK_PX) await fail('a double-click or Enter on a code node changed the graph in a browser tab');
  console.log(`ok row click (${secs()}s) - a row selected code_module:src/greet.ts and brought it into view, a double-click and Enter on it changed nothing`);

  // open survives a rename in place, a move into another concept, its undo and a live update
  const twoFile = join(work, 'spec', 'intents', 'adds-numbers.md');
  // the row click centred the code node, the intent may be outside the view and not drawn
  await page.keyboard.press('f');
  await settled(page);
  let v = await graphVersion(page);
  await titleClick(page, TWO);
  await page.keyboard.press('F2');
  await field.waitFor({ timeout: 3000 });
  await field.fill('Adding two numbers gives the sum');
  await page.keyboard.press('Enter');
  await waitVersion(page, v);
  if (!readFileSync(twoFile, 'utf8').includes('title: Adding two numbers gives the sum')) await fail('the rename did not reach the file');
  if (!(await page.evaluate(readNest))[TWO]?.open) await fail('a rename in place closed the node');
  await page.keyboard.press('Escape');
  await page.locator('[data-edit-panel]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  v = await graphVersion(page);
  const token = await page.evaluate(() => window.__INTENTGRAPH_LIVE__.token);
  const st = await page.evaluate(async ([id, parent, t]) => (await fetch(`/api/parent?id=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-intentgraph-token': t }, body: JSON.stringify({ parent }) })).status, [TWO, OTHER, token]);
  if (st !== 200) await fail(`the move answered ${st}`);
  await waitVersion(page, v);
  if (!readFileSync(twoFile, 'utf8').includes(`parent: ${OTHER}`)) await fail('the move did not reach the file');
  if (!(await openNow(page, TWO))) await fail('a move into another concept closed the node');
  over = await page.evaluate(readOverlaps, (await graphShape(srv.url)).parents);
  if (over.length) await fail(`after the move overlaps: ${over.join(', ')}`);
  v = await graphVersion(page);
  await page.keyboard.press('Control+z');
  await waitVersion(page, v);
  if (!readFileSync(twoFile, 'utf8').includes(`parent: ${CONCEPT}`)) await fail('undo did not move the node back');
  if (!(await openNow(page, TWO))) await fail('undo of the move closed the node');
  v = await graphVersion(page);
  writeFileSync(twoFile, readFileSync(twoFile, 'utf8').replace(/  - src\/greet\.ts(\r?\n)/, '  - src/greet.ts$1  - src/math.ts$1'));
  await waitVersion(page, v);
  nest = await page.evaluate(readNest);
  if (!nest[TWO]?.open || nest[TWO].rows.map((r) => r.text).join(' / ') !== 'add | src/math.ts / src/greet.ts / src/math.ts') await fail(`after a live update: ${JSON.stringify(nest[TWO])}`);
  over = await page.evaluate(readOverlaps, (await graphShape(srv.url)).parents);
  if (over.length) await fail(`after the live update overlaps: ${over.join(', ')}`);
  const realizesNow = (await graphShape(srv.url)).graph.edges.filter((e) => e.kind === 'realizes').length;
  console.log(`ok survives (${secs()}s) - still open after a rename, a move to ${OTHER}, its undo and a live update that added a third row, ${realizesNow} realizes edges`);

  // every intent open: no overlap. every intent closed: every node back within 1 px.
  await toggleClick(page, TWO, false);
  await page.keyboard.press('f');
  await settled(page);
  const shapeAll = await graphShape(srv.url);
  const placesClosed = await stablePlaces(page);
  const fitThen = async (id, open) => { await page.keyboard.press('f'); await settled(page); await toggleClick(page, id, open); };
  for (const id of WITH_CODE) await fitThen(id, true);
  await page.keyboard.press('f');
  await settled(page);
  over = await page.evaluate(readOverlaps, shapeAll.parents);
  if (over.length) await fail(`every intent open overlaps: ${over.join(', ')}`);
  await frame(page, 'n4-fixture-all-open');
  const counted = Object.values(await page.evaluate(readNest)).reduce((a, x) => a + x.rows.length, 0);
  for (const id of WITH_CODE) await fitThen(id, false);
  back = await placesBackTo(page, placesClosed);
  if (back.worst > BACK_PX) await fail(`closing every intent left a node ${back.worst} px off: ${back.what}`);
  const codeBlock = (pl) => Object.keys(pl).filter((id) => id.startsWith('code_')).sort().join();
  if (codeBlock(placesClosed) !== codeBlock(await page.evaluate(readPlaces))) await fail('the code block changed after opening and closing');
  console.log(`ok all open (${secs()}s) - ${WITH_CODE.length} open with ${counted} rows and no overlap, all closed back within ${back.worst} px`);

  // lane 18: open A then B equals open B then A, closing both gives home, and a frame of the two open
  if (STEADY) {
    await fitAll(page);
    const home18 = await stablePlaces(page);
    if (wantFrames) await page.screenshot({ path: join(frames18, 'example-closed.jpg'), type: 'jpeg', quality: 88 });
    const both = async (first, second, open) => {
      for (const id of [first, second]) {
        await fitAll(page);
        await toggleClick(page, id, open);
      }
      await fitAll(page);
      return stablePlaces(page);
    };
    const ab = await both(TWO, ONE, true);
    if (wantFrames) await page.screenshot({ path: join(frames18, 'example-two-intents-open.jpg'), type: 'jpeg', quality: 88 });
    await both(ONE, TWO, false);
    const ba = await both(ONE, TWO, true);
    const order = placesDiff(ab, ba);
    if (order.worst > BACK_PX) await fail(`lane 18: ${TWO} then ${ONE} differs from the other order by ${order.worst} px: ${order.what}`);
    await both(TWO, ONE, false);
    const back18 = placesDiff(home18, await stablePlaces(page));
    if (back18.worst > BACK_PX) await fail(`lane 18: closing both left a node ${back18.worst} px off home: ${back18.what}`);
    console.log(`ok order (${secs()}s) - ${TWO} then ${ONE} equals the other order within ${order.worst} px, closing both gives home within ${back18.worst} px`);
  }

  // the menu near the right edge with the panel open: inside the window, above the panel, the first entry takes the click
  await page.keyboard.press('f');
  await settled(page);
  await titleClick(page, TWO);
  await page.locator(`[data-edit-panel="${TWO}"]`).waitFor({ timeout: 3000 });
  await page.waitForTimeout(500);
  const panelBox = await page.locator('[data-edit-panel]').boundingBox();
  const nb = await page.locator(node(TWO)).boundingBox();
  const dx = Math.round(panelBox.x - 70 - nb.x);
  await page.mouse.move(12, 300);
  await page.mouse.down();
  await page.mouse.move(12 + dx / 2, 300, { steps: 4 });
  await page.mouse.move(12 + dx, 300, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const nb2 = await page.locator(node(TWO)).boundingBox();
  await page.mouse.click(nb2.x + 30, nb2.y + 20, { button: 'right' });
  await page.locator('[data-context-menu="intent"]').waitFor({ timeout: 3000 });
  await page.waitForTimeout(200);
  const menuAt = await page.evaluate(() => {
    const m = document.querySelector('[data-context-menu]');
    const r = m.getBoundingClientRect();
    const first = m.querySelector('[data-menu-item]');
    const f = first.getBoundingClientRect();
    const hit = document.elementFromPoint(f.left + f.width / 2, f.top + f.height / 2);
    const panel = document.querySelector('[data-edit-panel]').getBoundingClientRect();
    return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, overPanel: r.right > panel.left, onTop: first.contains(hit), first: first.getAttribute('data-menu-item'), right: r.right, win: innerWidth };
  });
  await frame(page, 'n6-menu-right-edge');
  if (!menuAt.inside || !menuAt.onTop) await fail(`the menu near the right edge: ${JSON.stringify(menuAt)}`);
  await page.locator(`[data-menu-item="${menuAt.first}"]`).click();
  await page.locator('[data-rename-field]').waitFor({ timeout: 3000 }).catch(() => {});
  if ((await page.locator('[data-rename-field]').count()) !== 1) await fail(`a click on the first menu entry (${menuAt.first}) did not land`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('[data-edit-panel]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  console.log(`ok menu edge (${secs()}s) - with the panel open the menu ends at ${Math.round(menuAt.right)} of ${menuAt.win} px, ${menuAt.overPanel ? 'over the panel and on top' : 'clear of the panel'}, a click on "${menuAt.first}" landed`);

  // 480 px: open one with the key, no sideways scroll, rows cut with the full text in the title
  const p480 = await browser.newPage({ viewport: { width: 480, height: 800 } });
  watch(p480, '480');
  await p480.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p480.waitForFunction(() => document.querySelectorAll('[data-nest-toggle]').length >= 3, null, { timeout: 30000 });
  await closeLegend(p480);
  await settled(p480);
  await focusNode(p480, TWO);
  await p480.keyboard.press('o');
  await waitOpen(p480, TWO, true);
  await settled(p480);
  await p480.keyboard.press('f');
  await settled(p480);
  const narrow = await p480.evaluate((id) => ({ sideways: document.documentElement.scrollWidth > innerWidth, rows: document.querySelectorAll(`.react-flow__node[data-id="${id}"] [data-code-row]`).length, titled: [...document.querySelectorAll(`.react-flow__node[data-id="${id}"] [data-code-row]`)].every((r) => (r.getAttribute('title') ?? '').length > 0) }), TWO);
  if (narrow.sideways || narrow.rows !== 3 || !narrow.titled) await fail(`at 480 px: ${JSON.stringify(narrow)}`);
  await frame(p480, 'n5-480-one-open');
  await p480.close();
  console.log(`ok 480 (${secs()}s) - O opened ${TWO} with ${narrow.rows} rows, no sideways scroll, every row titled`);
  await page.close();
  if (!(await stopServer(srv))) await fail('fixture server did not stop');

  // 1b the foot of an open node: from the bottom of the last row to the bottom edge, with 1, 2, 3 and 7 rows,
  // with and without a chip, and a title on two lines. same on every node, and the count says "hide" when open.
  const GAP_MIN = 6;
  const GAP_MAX = 16;
  const GAP_SAME = 2;
  const footWork = mkdtempSync(join(tmpdir(), 'ig-nestedfix-foot-'));
  works.push(footWork);
  cpSync(fixture, footWork, { recursive: true });
  const FOOT_ANCHORS = ['src/math.ts#add', 'src/greet.ts', 'src/math.ts', 'src/greet.ts', 'src/math.ts#add', 'src/greet.ts', 'src/math.ts'];
  const footIntent = (id, title, anchors, verified) => writeFileSync(join(footWork, 'spec', 'intents', `${id.replace('intent-', '')}.md`), ['---', `id: ${id}`, `title: ${title}`, `parent: ${CONCEPT}`, 'confidence: asserted', 'target_kinds:', '  - function', 'realized_by:', ...anchors.map((a) => `  - ${a}`), ...(verified ? ['verified_by:', '  - tests/math.test.ts#adds two numbers'] : []), '---', '', `# ${title}`, '', 'A node for measuring the foot of an open node.', ''].join('\n'));
  const footCases = [];
  for (const n of [1, 2, 3, 7]) {
    footIntent(`intent-foot-plain-${n}`, `Plain with ${n} rows`, FOOT_ANCHORS.slice(0, n), false);
    footIntent(`intent-foot-verified-${n}`, `Verified with ${n} rows`, FOOT_ANCHORS.slice(0, n), true);
    // an anchor to a file that is not there gives the node a warning chip
    footIntent(`intent-foot-warned-${n}`, `Warned with ${n} rows`, [...FOOT_ANCHORS.slice(0, n - 1), 'src/gone.ts#nope'], false);
    footCases.push([`intent-foot-plain-${n}`, n, 'no chip'], [`intent-foot-verified-${n}`, n, 'verified chip'], [`intent-foot-warned-${n}`, n, 'warning chip']);
  }
  const LONG = 'intent-foot-long';
  footIntent(LONG, 'A title that is long enough to wrap onto a second line inside the node', FOOT_ANCHORS, false);
  footCases.push([LONG, 7, 'title on two lines']);
  const footSrv = await startServer('server-foot', footWork, false);
  const footPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(footPage, 'foot');
  await footPage.goto(footSrv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await footPage.waitForFunction((n) => document.querySelectorAll('[data-nest-toggle]').length >= n, 5, { timeout: 30000 });
  await footPage.waitForTimeout(600);
  await closeLegend(footPage);
  await settled(footPage);
  const footShape = await graphShape(footSrv.url);
  // fit first: the page draws only nodes in the window, and one column puts the last intent below the start view
  await fitAll(footPage);
  const footClosed = await stablePlaces(footPage);
  for (const [id] of footCases) {
    await fitAll(footPage);
    await toggleClick(footPage, id, true);
  }
  await fitAll(footPage);
  const footOver = await footPage.evaluate(readOverlaps, footShape.parents);
  if (footOver.length) await fail(`the foot cases, every node open, overlap: ${footOver.join(', ')}`);
  const readFoot = (id) => footPage.evaluate((nid) => {
    const el = document.querySelector(`.react-flow__node[data-id="${nid}"]`);
    if (!el) return { missing: true };
    const body = el.querySelector('.ig-node-body');
    const rows = [...el.querySelectorAll('[data-code-row]')];
    const zoom = body.getBoundingClientRect().height / body.offsetHeight;
    const gap = rows.length ? (body.getBoundingClientRect().bottom - rows[rows.length - 1].getBoundingClientRect().bottom) / zoom : NaN;
    const title = el.querySelector('[data-node-title]');
    return { rows: rows.length, gap: Math.round(gap * 10) / 10, titleLines: Math.round(title.getBoundingClientRect().height / zoom / 18), text: el.querySelector('[data-nest-toggle]')?.textContent.trim() ?? '' };
  }, id);
  const foot = [];
  for (const [id, n, what] of footCases) {
    await fitAll(footPage);
    const m = await readFoot(id);
    if (m.missing) await fail(`foot case ${id} is not drawn`);
    if (m.rows !== n) await fail(`foot case ${id} shows ${m.rows} rows, want ${n}`);
    if (!(m.gap >= GAP_MIN && m.gap <= GAP_MAX)) await fail(`the foot of ${id} (${n} rows, ${what}) is ${m.gap} px, want ${GAP_MIN} to ${GAP_MAX}`);
    if (m.text !== `hide ${n} code`) await fail(`the count of the open ${id} reads "${m.text}", want "hide ${n} code"`);
    foot.push({ id, n, what, ...m });
  }
  const gaps = foot.map((f) => f.gap);
  if (Math.max(...gaps) - Math.min(...gaps) > GAP_SAME) await fail(`the foot differs by more than ${GAP_SAME} px: ${foot.map((f) => `${f.id} ${f.gap}`).join(', ')}`);
  const longRow = foot.find((f) => f.id === LONG);
  if (longRow.titleLines < 2) await fail(`the long title did not wrap, ${longRow.titleLines} line`);
  // the chips are really drawn on those nodes
  const chipsNow = () => footPage.evaluate(() => ({ verified: document.querySelectorAll('[data-check-status="verified"]').length, warned: document.querySelectorAll('[data-warnings]').length }));
  await waitUntil('the chips drawn', async () => { const c = await chipsNow(); return c.verified >= 4 && c.warned >= 4; }).catch(() => {});
  const chipCount = await chipsNow();
  if (chipCount.verified < 4 || chipCount.warned < 4) await fail(`chips not drawn: ${JSON.stringify(chipCount)}`);
  if (wantFrames) {
    // up close: the 7 row node with the wrapped title, and an open count that says hide
    const clipOf = async (id, name) => {
      await fitAll(footPage);
      const b = await footPage.locator(node(id)).boundingBox();
      await footPage.screenshot({ path: join(framesDir, name), type: 'jpeg', quality: 92, clip: { x: Math.max(0, b.x - 14), y: Math.max(0, b.y - 14), width: b.width + 28, height: b.height + 28 } });
    };
    await clipOf(LONG, 'n8-foot-gap-fixed.jpg');
    await clipOf('intent-foot-verified-2', 'n9-hide-word.jpg');
  }
  // closing everything puts every node back within 1 px
  for (const [id] of footCases) {
    await fitAll(footPage);
    await toggleClick(footPage, id, false);
  }
  await fitAll(footPage);
  const footBack = await placesBackTo(footPage, footClosed);
  if (footBack.worst > BACK_PX) await fail(`closing the foot cases left a node ${footBack.worst} px off: ${footBack.what}`);
  await footPage.close();
  if (!(await stopServer(footSrv))) await fail('foot server did not stop');
  console.log(`ok foot (${secs()}s) - ${foot.length} open nodes, gap ${Math.min(...gaps)} to ${Math.max(...gaps)} px (limit ${GAP_MIN} to ${GAP_MAX}, same within ${GAP_SAME}), rows 1/2/3/7, chips verified and warning, title on ${longRow.titleLines} lines, "hide N code" when open, no overlap, closed back within ${footBack.worst} px`);

  // 2 the same copy on a server without --write: open, close, a key, the menu and a row click send only GET
  const ro = await startServer('server-read-only', work, false);
  const rp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(rp, 'read-only');
  const methods = [];
  rp.on('request', (r) => { if (r.url().startsWith(ro.url.replace(/\/$/, ''))) methods.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await rp.goto(ro.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await rp.waitForFunction(() => document.querySelectorAll('[data-nest-toggle]').length >= 3, null, { timeout: 30000 });
  await closeLegend(rp);
  await settled(rp);
  await toggleClick(rp, ONE, true);
  await rp.locator(`${node(ONE)} [data-code-row="0"]`).click();
  await rp.waitForTimeout(400);
  await rp.keyboard.press('f');
  await settled(rp);
  await toggleClick(rp, ONE, false);
  await focusNode(rp, TWO);
  await rp.keyboard.press('o');
  await waitOpen(rp, TWO, true);
  await settled(rp);
  await titleClick(rp, TWO, { button: 'right' });
  await rp.locator('[data-menu-item="toggle-code"]').waitFor({ timeout: 3000 });
  const roEntry = await rp.locator('[data-menu-item="toggle-code"]').getAttribute('aria-disabled');
  await rp.locator('[data-menu-item="toggle-code"]').click();
  await waitOpen(rp, TWO, false);
  const notGet = methods.filter((x) => !x.startsWith('GET '));
  if (roEntry === 'true' || notGet.length) await fail(`read only: menu entry disabled ${roEntry}, requests ${notGet.join(', ')}`);
  await rp.close();
  if (!(await stopServer(ro))) await fail('read-only server did not stop');
  console.log(`ok read only (${secs()}s) - click, row, O and the menu work without --write, ${methods.length} requests all GET`);

  // 3 this repo with the real report from the main checkout: accept one proposal, open it, time it
  // the real report: this folder's own when run in the main checkout, else the main checkout two up from .wt/<lane>
  const mainRoot = existsSync(join(root, '.runs', 'infer', 'latest.json')) ? root : resolve(root, '..', '..');
  const latest = join(mainRoot, '.runs', 'infer', 'latest.json');
  let repoNote = 'repo block skipped, no real report in the main checkout';
  if (existsSync(latest)) {
    const named = String(JSON.parse(readFileSync(latest, 'utf8')).report ?? '');
    const reportPath = isAbsolute(named) ? named : join(mainRoot, named);
    const rwork = mkdtempSync(join(tmpdir(), 'ig-nested-repo-'));
    works.push(rwork);
    const skip = new Set(['node_modules', '.git', '.runs', '.wt', 'dist', '.turbo']);
    cpSync(root, rwork, { recursive: true, filter: (src) => !skip.has(basename(src)) });
    mkdirSync(join(rwork, '.runs', 'infer', 'run-real'), { recursive: true });
    cpSync(reportPath, join(rwork, '.runs', 'infer', 'run-real', 'report.json'));
    writeFileSync(join(rwork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
    const rsrv = await startServer('server-repo', rwork, true);
    const rshape = await graphShape(rsrv.url);
    const found = new Map();
    for (const e of rshape.graph.edges) if (e.kind === 'realizes') found.set(e.dst, (found.get(e.dst) ?? 0) + 1);
    const pick = rshape.graph.nodes.filter((n) => n.inferred && (found.get(n.id) ?? 0) > 0).sort((a, b) => (found.get(b.id) ?? 0) - (found.get(a.id) ?? 0))[0];
    if (!pick) await fail('no proposal in the real report cites code that is in the graph');
    // the accept route takes the node id, inferred:<proposal id>
    const pid = pick.id;
    const rpage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(rpage, 'repo');
    await rpage.goto(rsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await rpage.waitForFunction(() => document.querySelectorAll('[data-nest-toggle]').length > 0 || document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await closeLegend(rpage);
    const tok = await rpage.evaluate(() => window.__INTENTGRAPH_LIVE__.token);
    const acc = await rpage.evaluate(async ([id, t]) => { const r = await fetch(`/api/inferred/accept?id=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-intentgraph-token': t }, body: '{}' }); return { status: r.status, body: await r.json() }; }, [pid, tok]);
    if (acc.status !== 201) await fail(`accept answered ${acc.status}: ${JSON.stringify(acc.body)}`);
    const iid = acc.body.id;
    // the repo's rebuild can take a while, wait for the server to hold the new intent with its code
    const until = Date.now() + 60000;
    while (Date.now() < until && !(await graphShape(rsrv.url)).graph.nodes.some((n) => n.id === iid && n.code)) await new Promise((r) => setTimeout(r, 250));
    await rpage.goto(`${rsrv.url}?focus=${encodeURIComponent(iid)}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await rpage.locator(`${node(iid)} [data-nest-toggle]`).waitFor({ timeout: 60000 });
    await closeLegend(rpage);
    await settled(rpage);
    const times = [];
    for (let i = 0; i < TIMED_RUNS * 2; i++) {
      const open = i % 2 === 0;
      const t = Date.now();
      await toggleClick(rpage, iid, open);
      if (open) times.push(Date.now() - t);
      if (open && i === 0) {
        await frame(rpage, 'n7-repo-accepted-open');
        const rnest = (await rpage.evaluate(readNest))[iid];
        repoNote = `${iid} accepted from ${pid} with ${rnest.rows.length} rows`;
        const rover = await rpage.evaluate(readOverlaps, (await graphShape(rsrv.url)).parents);
        if (rover.length) await fail(`repo copy open overlaps: ${rover.slice(0, 3).join(', ')}`);
      }
    }
    times.sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    // lane 18: who moved when the accepted intent opens, and closing it gives home. before the time bounds, so a slow machine still shows them
    if (STEADY) {
      const now = await graphShape(rsrv.url);
      const tops = now.graph.nodes.filter((n) => !n.kind.startsWith('code_') && !n.inferred && !now.parents[n.id]).map((n) => n.id);
      let topOf = iid;
      for (let i = 0; i < 20 && now.parents[topOf]; i++) topOf = now.parents[topOf];
      // a page of its own: on the ?focus page F fits the focused node, not the whole spec block
      const p18 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      watch(p18, 'repo-18');
      await p18.goto(rsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await p18.waitForFunction(() => document.querySelectorAll('[data-nest-toggle]').length > 0 || document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
      await p18.waitForTimeout(800);
      await closeLegend(p18);
      await fitAll(p18);
      const home = await stablePlaces(p18);
      if (home['inferred-fold:root']) tops.push('inferred-fold:root');
      if (wantFrames) await p18.screenshot({ path: join(frames18, 'repo-intent-closed.jpg'), type: 'jpeg', quality: 88 });
      await toggleClick(p18, iid, true);
      // the same view and zoom as the frame above: the toggled title stays put
      if (wantFrames) await p18.screenshot({ path: join(frames18, 'repo-intent-open.jpg'), type: 'jpeg', quality: 88 });
      await fitAll(p18);
      const one = await stablePlaces(p18);
      const m = movesOf(home, one, tops, topOf);
      const below = tops.filter((id) => id !== topOf && home[id] && home[topOf] && home[id].y >= home[topOf].y + home[topOf].h).map((id) => `${id} ${Math.round(home[id].y - home[topOf].y - home[topOf].h)} px below`);
      console.log(`lane 18 below ${topOf} at home: ${below.join(', ') || 'none'}`);
      console.log(`lane 18 open ${iid} in ${topOf}: ${m.moved} of ${m.others} other top-level boxes moved, at most ${m.most} px. ${topOf} ${home[topOf]?.w} by ${home[topOf]?.h} to ${one[topOf]?.w} by ${one[topOf]?.h}`);
      if (m.bad.length) await fail(`lane 18 open of ${iid}: ${m.bad.slice(0, 3).join(' | ')}`);
      await toggleClick(p18, iid, false);
      await fitAll(p18);
      const back18 = placesDiff(onlySpec(home), onlySpec(await stablePlaces(p18)));
      await p18.close();
      if (back18.worst > BACK_PX) await fail(`lane 18: closing ${iid} left a node ${back18.worst} px off home: ${back18.what}`);
      repoNote += `, lane 18 open moved ${m.moved} of ${m.others} others at most ${m.most} px, home back within ${back18.worst} px`;
    }
    // lane 23 round 2, before the time bounds so a slow machine still shows it
    if (TOP_STAYS) repoNote += `, ${await topLevelPlaces(browser, watch, rsrv)}`;
    if (median > OPEN_MEDIAN_MS) await fail(`repo copy: click to settled ${median} ms median of ${TIMED_RUNS}, limit ${OPEN_MEDIAN_MS}: ${times.join(', ')}`);
    repoNote += `, click to settled median ${median} ms of ${times.join(', ')}`;
    if (STEADY) repoNote += `, lane 18 target ${STEADY_OPEN_TARGET_MS} ms ${median <= STEADY_OPEN_TARGET_MS ? 'met' : 'not met'}`;
    await rpage.close();
    if (!(await stopServer(rsrv))) await fail('repo server did not stop');
  }
  console.log(`ok repo (${secs()}s) - ${repoNote}`);

  if (errors.length) await fail(`page errors: ${errors.slice(0, 3).join(' | ')}`);
  await finish(true, 'all steps passed');
} catch (err) {
  // a picture of every open page, so a crash can be read
  for (const [i, pg] of (browser ? browser.contexts().flatMap((c) => c.pages()) : []).entries()) await pg.screenshot({ path: join(runDir, `crash-${i}.jpg`), type: 'jpeg', quality: 70, timeout: 5000 }).catch(() => {});
  await fail(`crashed: ${err && err.stack ? err.stack.split('\n').slice(0, 3).join(' ') : err}`);
}

// lane 23 round 2: an accept moves no box outside its concept left or up. on the repo copy, both rows open and the view
// fitted: 3 accepts by Enter in the concept with the most proposals and 2 in orchestration (or the next). on each the
// concept keeps its x, y and width, every box outside it that moved is named, and the view moves only when the next pick
// did not stand clear. live and fresh are compared after 1, 3 and 5 (printed, not bounded: a fresh load packs again).
// then 5 undos give every place back, 0 px. --frames writes the round 2 frames to .runs/frames-lane23/round2
async function topLevelPlaces(browser, watch, srv) {
  const shape = await graphShape(srv.url);
  const queueOf = (g, c) => g.graph.nodes.filter((n) => n.inferred && g.parents[n.id] === c).map((n) => n.id);
  const concepts = shape.graph.nodes.filter((n) => n.kind === 'concept').map((n) => n.id).sort((a, b) => queueOf(shape, b).length - queueOf(shape, a).length);
  const big = concepts[0];
  const other = concepts.includes('concept-agent-orchestration') && big !== 'concept-agent-orchestration' && queueOf(shape, 'concept-agent-orchestration').length >= 2 ? 'concept-agent-orchestration' : concepts[1];
  const order = [big, big, big, other, other];
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(p, 'top-23');
  // every drawn node's flow box from its transform, and the view
  const read = () => p.evaluate(readPlaces);
  const proposals = () => p.evaluate(() => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length);
  const openRows = async (page) => {
    for (const c of [big, other]) {
      const row = `[data-fold-row="${c}"]`;
      await fitAll(page);
      await page.locator(row).waitFor({ timeout: 30000 });
      if ((await page.locator(row).getAttribute('aria-expanded')) === 'true') continue;
      await page.locator(row).click();
      await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-expanded') === 'true', row, { timeout: 30000 });
      await settled(page);
    }
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
    await fitAll(page);
  };
  const start = async (page) => {
    await page.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await closeLegend(page);
    await openRows(page);
  };
  const shot = async (name) => { if (wantFrames) { mkdirSync(frames23, { recursive: true }); await p.screenshot({ path: join(frames23, `${name}.jpg`), type: 'jpeg', quality: 88 }); } };
  // boxes drawn in both reads that stand more than 1 px apart, with how far
  const apart = (a, b) => Object.entries(b).filter(([id, q]) => a[id] && (Math.abs(a[id].x - q.x) > BACK_PX || Math.abs(a[id].y - q.y) > BACK_PX)).map(([id, q]) => ({ id, dx: Math.round(q.x - a[id].x), dy: Math.round(q.y - a[id].y) }));
  await start(p);
  const reads = [await stablePlaces(p)];
  await shot('top-0-before');
  const lines = [];
  const fresh = [];
  for (const [i, c] of order.entries()) {
    const k = i + 1;
    // the first of a concept: click its first drawn proposal. after that the page picks the next one (lane 19)
    if (i === 0 || order[i - 1] !== c) {
      const first = queueOf(await graphShape(srv.url), c).find((id) => id in reads[reads.length - 1]);
      if (!first) await fail(`top level: no drawn proposal in ${c}`);
      await titleClick(p, first);
      await settled(p);
      await p.waitForTimeout(800);
      reads[reads.length - 1] = await stablePlaces(p);
    }
    const before = reads[reads.length - 1];
    const picked = (await p.evaluate(() => document.documentElement.dataset.selected ?? '')).split(' ').filter(Boolean)[0];
    if (!picked || !picked.startsWith('inferred:')) await fail(`top level: before accept ${k} the selection is ${picked}, want a proposal of ${c}`);
    const stateBefore = await p.evaluate(pageState, picked);
    const count = await proposals();
    await p.keyboard.press('Enter');
    await p.waitForFunction((n) => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length < n, count, { timeout: 30000 }).catch(async () => fail(`top level: accept ${k} in ${c} did not take a proposal away`));
    await p.waitForTimeout(1500);
    const after = await stablePlaces(p);
    reads.push(after);
    const next = (await p.evaluate(() => document.documentElement.dataset.selected ?? '')).split(' ').filter(Boolean)[0] ?? null;
    const why = viewProblem(stateBefore, await p.evaluate(pageState, next), next);
    if (why) await fail(`top level: accept ${k} in ${c}: ${why}`);
    const now = await graphShape(srv.url);
    const inside = (id) => { let cur = id; for (let j = 0; j < 20 && cur; j++) { if (cur === c) return true; cur = now.parents[cur]; } return false; };
    const outside = apart(before, after).filter((m) => !inside(m.id));
    const leftUp = outside.filter((m) => m.dx < 0 || m.dy < 0);
    const box = (r) => (r[c] ? `${r[c].x},${r[c].y} ${r[c].w}` : 'not drawn');
    const missing = Object.keys(before).filter((id) => !id.startsWith('code_') && !(id in after) && !inside(id) && id !== picked);
    lines.push(`accept ${k} in ${c}: ${outside.length} boxes outside moved (${outside.slice(0, 6).map((m) => `${m.id} ${m.dx},${m.dy}`).join(', ')}${outside.length > 6 ? ', ...' : ''}), ${leftUp.length} left or up, the concept ${box(before)} to ${box(after)}`);
    console.log(`  ${lines[lines.length - 1]}`);
    if (leftUp.length) await fail(`top level: accept ${k} in ${c} moved ${leftUp.length} boxes outside it left or up: ${leftUp.slice(0, 4).map((m) => `${m.id} ${m.dx},${m.dy}`).join(', ')}`);
    if (missing.length) await fail(`top level: after accept ${k} in ${c} ${missing.length} boxes outside it are no longer drawn: ${missing.slice(0, 4).join(', ')}`);
    if (box(before) !== box(after)) await fail(`top level: accept ${k} moved or widened ${c}: ${box(before)} to ${box(after)}`);
    if (k === 1) await shot('top-1');
    if (k === 5) await shot('top-5');
    // live against a fresh page of the same graph with the same rows open: measured only
    if ([1, 3, 5].includes(k)) {
      const q = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      watch(q, `top-23-fresh-${k}`);
      await start(q);
      const f = await stablePlaces(q);
      await q.close();
      const both = Object.keys(f).filter((id) => id in after);
      const off = apart(after, f);
      const most = off.reduce((m, x) => Math.max(m, Math.abs(x.dx), Math.abs(x.dy)), 0);
      fresh.push(`after ${k}: ${off.length} of ${both.length} drawn boxes elsewhere, at most ${most} px`);
      console.log(`  fresh ${fresh[fresh.length - 1]}`);
    }
  }
  // five undos: every place back where it stood before the first accept
  await p.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  for (let u = 1; u <= order.length; u++) {
    const count = await proposals();
    await p.keyboard.press('Control+z');
    await p.waitForFunction((n) => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length > n, count, { timeout: 30000 }).catch(async () => fail(`top level: undo ${u} did not bring a proposal back`));
    await p.waitForTimeout(800);
  }
  await p.waitForTimeout(800);
  const back = placesDiff(onlySpec(reads[0]), onlySpec(await stablePlaces(p)));
  await p.close();
  if (back.worst > BACK_PX) await fail(`top level: after 5 undos a node stands ${back.worst} px off: ${back.what}`);
  const load = cpuLoad();
  console.log(`ok top level (${secs()}s) - 5 accepts by Enter (${big} 3, ${other} 2), 0 boxes outside moved left or up, the concepts kept x, y and width, 5 undos back within ${back.worst} px. live against fresh ${fresh.join('; ')}. cpu ${load ?? '?'}%`);
  return `top level 5 accepts 0 left or up, undo back within ${back.worst} px`;
}
