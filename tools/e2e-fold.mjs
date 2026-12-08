#!/usr/bin/env node
// proves folded proposals end to end (lane 12). usage: node tools/e2e-fold.mjs [--no-build] [--frames]
// 1 a temp copy of the fixture with a canned report of 40 proposals in its one concept and 2 with no
//   concept, on a --write live server, driven headless with real clicks and keys: the first view is
//   folded and fits, the rows add up to the bar's count, a click, Enter and Space fold and unfold and
//   keep the concept's header in place, Tab reaches the rows, the bar's count and ?focus unfold, accept
//   and undo work inside an unfolded concept, a live update keeps what was unfolded, and the view fits
//   again on a resize unless the person moved it, and F fits.
// 2 when the main checkout holds a real inference report: a temp copy of this repo with that report and
//   a canned drift report. 50 to 80 proposals, every declared node in the first view, none drawn, no
//   wire across a box. skipped with a note when there is no report.
// 3 lane 18, in the repo block: unfolding the biggest concept moves no box above or left of it, none in two
//   directions, the code block only straight down; unfold A then B equals B then A; folding all gives home.
// --frames writes the lane frames to .runs/frames-lane12, and the lane 18 pair to .runs/frames-lane18. no model call: every report is canned or copied.
// prints one line per step, then PASS|FAIL e2e-fold (time) - note. exit 0 only on pass.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dumpFocus, dumpSelection, pageState, viewProblem, waitSelected } from './e2e-select-probe.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wantFrames = args.includes('--frames');
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-fold', stamp);
const framesDir = join(root, '.runs', 'frames-lane12');
const frames18 = join(root, '.runs', 'frames-lane18');
mkdirSync(runDir, { recursive: true });
if (wantFrames) mkdirSync(framesDir, { recursive: true });
if (wantFrames) mkdirSync(frames18, { recursive: true });

// limits from the lane note
const SHOW_LIMIT_MS = 6000;
const STOP_LIMIT_MS = 10000;
const ANCHOR_PX = 40;
const IN_CONCEPT = 40;
const NO_CONCEPT = 2;
const REPO_MIN = 50;
const REPO_MAX = 80;
const SAMPLES = 40;
// lane 18: unfold of the biggest concept, median of 5. the target is printed as met or not met, the limit fails the run
const UNFOLD_TARGET_MS = 1000;
const UNFOLD_LIMIT_MS = 1500;
// how close a place must come back
const BACK_PX = 1;
// the lane's switch, read from the tuning. off gives back the full layout and these checks are skipped
const steadyBlock = /STEADY_TUNING = \{([\s\S]*?)\} as const/.exec(readFileSync(join(root, 'packages', 'webview', 'src', 'graph', 'view-tuning.ts'), 'utf8'))?.[1] ?? '';
const STEADY = /^\s*on: true,/m.test(steadyBlock);
// polish round: the room between two proposal cards in a column, read from the tuning, and how far a drawn gap may miss it
const ROW_GAP_PX = Number(/^\s*rowGapPx: (\d+),/m.exec(steadyBlock)?.[1] ?? NaN);
const GAP_SLACK_PX = 4;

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
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-fold (${secs()}s) - ${note}`);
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
  const end = Date.now() + 90000;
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

// a canned proposal row, every field InferProposalRowSchema asks for
const row = (id, title, over = {}) => ({
  id, folder: 'src', title, body: `${title}. Read from the code in src.`, anchors: ['src/math.ts'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `hash-${id}`, ...over,
});
export const cannedProposals = (n = IN_CONCEPT, loose = NO_CONCEPT) => [
  ...Array.from({ length: n }, (_, i) => row(`inf-c${String(i).padStart(2, '0')}`, `Proposal ${i + 1} for the calculator`)),
  ...Array.from({ length: loose }, (_, i) => row(`inf-l${i}`, `Loose proposal ${i + 1}`, { belongs_under: null })),
];
function writeInfer(work, proposals, n) {
  const dir = join(work, '.runs', 'infer', `run-${n}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: { incomplete: false, stopped: null, proposals } }));
  writeFileSync(join(work, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: `.runs/infer/run-${n}/report.json` }));
}

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const CONCEPT = 'concept-calculator';
const ROOT_BOX = 'inferred-fold:root';

// runs in the page: the drawn boxes, the rows and the bar's count
function readFold() {
  const rows = [...document.querySelectorAll('[data-fold-row]')].map((b) => ({ key: b.getAttribute('data-fold-row'), count: Number(b.getAttribute('data-fold-count')), open: b.getAttribute('data-fold-open') === 'true', text: b.textContent.trim(), title: b.getAttribute('title') ?? '' }));
  return {
    rows,
    drawnInferred: document.querySelectorAll('[data-inferred]').length,
    bar: Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count') ?? -1),
  };
}
// runs in the page: every drawn node's box inside the canvas, none cut off
function readFit() {
  const c = document.querySelector('.react-flow').getBoundingClientRect();
  const out = [];
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const r = el.getBoundingClientRect();
    if (r.left < c.left - 1 || r.top < c.top - 1 || r.right > c.right + 1 || r.bottom > c.bottom + 1) out.push(el.getAttribute('data-id'));
  }
  return { outside: out, nodes: document.querySelectorAll('.react-flow__node').length, width: Math.round(c.width), docWidth: document.documentElement.scrollWidth, winWidth: innerWidth };
}
// runs in the page: wire samples inside a box that is not an end of the wire and does not hold one
function readCrossing({ parents, ends, samples }) {
  const boxes = [...document.querySelectorAll('.react-flow__node')].map((el) => ({ id: el.getAttribute('data-id'), r: el.getBoundingClientRect() }));
  const up = (id) => { const s = new Set(); let cur = id; for (let i = 0; cur && i < 50; i++) { s.add(cur); cur = parents[cur]; } return s; };
  const inside = (p, r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  let wires = 0;
  let cross = 0;
  for (const g of document.querySelectorAll('.react-flow__edge')) {
    const id = g.getAttribute('data-id');
    const path = g.querySelector('path.react-flow__edge-path') ?? g.querySelector('path');
    const m = path?.getScreenCTM();
    const len = path?.getTotalLength() ?? 0;
    if (!m || !(len > 0)) continue;
    wires += 1;
    const end = ends[id];
    const skip = new Set([...(end ? up(end[0]) : []), ...(end ? up(end[1]) : [])]);
    for (let i = 0; i < samples; i++) {
      const q = path.getPointAtLength((len * i) / (samples - 1));
      const p = { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f };
      if (boxes.some((b) => !skip.has(b.id) && inside(p, b.r))) cross += 1;
    }
  }
  return { wires, cross };
}
async function graphShape(url) {
  const graph = await (await fetch(new URL('graph.json', url))).json();
  const kindOf = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  const parents = {};
  for (const n of graph.nodes) if (n.parent_id && kindOf.get(n.parent_id) === 'concept') parents[n.id] = n.parent_id;
  const ends = {};
  for (const e of graph.edges) ends[e.id] = [e.src, e.dst];
  return { graph, parents, ends };
}
// lane 18: every drawn node's place and size in flow space, independent of the view
function readPlaces() {
  const out = {};
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const m = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform);
    out[el.getAttribute('data-id')] = { x: m ? Number(m[1]) : NaN, y: m ? Number(m[2]) : NaN, w: el.offsetWidth, h: el.offsetHeight };
  }
  return out;
}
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
// F alternates between all and the readable start (lane 17), F once more when the line says part of the graph
const fitAll = async (p) => {
  await p.keyboard.press('f');
  await settled(p);
  if (await p.locator('[data-partial-hint]').count()) {
    await p.keyboard.press('f');
    await settled(p);
  }
};
const onlySpec = (pl) => Object.fromEntries(Object.entries(pl).filter(([id]) => !id.startsWith('code_')));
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
// which other top-level boxes moved and how far, and what lane 18 forbids: a move up or left, a move in two
// directions, a move of a box that lies above or left of the toggled one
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
// the code block keeps its inside: every code node drawn in both reads moved by the same straight drop
function codeShift(before, after) {
  const drops = [];
  let sideways = 0;
  for (const id of Object.keys(before)) {
    if (!id.startsWith('code_') || !after[id]) continue;
    drops.push(after[id].y - before[id].y);
    sideways = Math.max(sideways, Math.abs(after[id].x - before[id].x));
  }
  return { n: drops.length, min: drops.length ? Math.min(...drops) : 0, max: drops.length ? Math.max(...drops) : 0, sideways };
}
const frame = async (p, name, opts = {}) => {
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
  if (wantFrames) await p.screenshot({ path: join(framesDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
};
// the legend never opens by itself now. it lies over the canvas when open, so it changes nothing.
// close it first anyway, so a step measures only what it does.
const closeLegend = async (p) => {
  if (await p.locator('[data-legend]').count()) {
    await p.locator('[data-legend-button]').click();
    await p.waitForTimeout(500);
  }
};
const viewOf = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
const headerAt = (p, id) => p.evaluate((nid) => {
  const el = document.querySelector(`.react-flow__node[data-id="${nid}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top };
}, id);
// lane 18: two clicks on one unmoved mouse position unfold and fold a row, and the row moves ANCHOR_PX or less
// each time. a concept's proposals stand below its row. waits on the row's open state and a settled layout.
const rowBox = (p, key) => p.evaluate((k) => {
  const r = document.querySelector(`[data-fold-row="${k}"]`)?.getBoundingClientRect();
  return r ? { x: r.left, y: r.top, w: r.width, h: r.height, open: document.querySelector(`[data-fold-row="${k}"]`).getAttribute('data-fold-open') } : null;
}, key);
async function rowStays(p, key, what, kids = []) {
  const r0 = await rowBox(p, key);
  if (!r0 || r0.open !== 'false') await fail(`${what}: row ${key} is ${JSON.stringify(r0)}, want a folded row`);
  const at = { x: Math.round(r0.x + r0.w / 2), y: Math.round(r0.y + r0.h / 2) };
  const clickAndWait = async (open) => {
    await p.mouse.click(at.x, at.y);
    await p.waitForFunction(([k, o]) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === o, [key, open], { timeout: STOP_LIMIT_MS }).catch(() => {});
    await settled(p);
    return rowBox(p, key);
  };
  const r1 = await clickAndWait('true');
  if (r1?.open !== 'true') await fail(`${what}: a click at ${at.x},${at.y} did not unfold ${key}`);
  // the canvas draws only what is in view, so read the drawn ones. none drawn with the row in view is a fail too
  const tops = await p.evaluate((ids) => ids.map((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.getBoundingClientRect().top).filter((v) => v !== undefined), kids);
  if (kids.length && !tops.length) await fail(`${what}: unfolding ${key} drew none of its ${kids.length} proposals`);
  if (kids.length && Math.min(...tops) < r1.y + r1.h) await fail(`${what}: a proposal of ${key} starts at ${Math.round(Math.min(...tops))}, above the row's foot ${Math.round(r1.y + r1.h)}`);
  const below = kids.length ? Math.round(Math.min(...tops) - (r1.y + r1.h)) : null;
  const unfoldMove = Math.round(Math.hypot(r1.x - r0.x, r1.y - r0.y));
  const r2 = await clickAndWait('false');
  if (r2?.open !== 'false') await fail(`${what}: a second click on the same spot ${at.x},${at.y} did not fold ${key}, the row is at ${Math.round(r1.x)},${Math.round(r1.y)}`);
  const foldMove = Math.round(Math.hypot(r2.x - r1.x, r2.y - r1.y));
  // a row that grows past the window's edge makes a scripted click scroll the pane, so its width counts too
  const grew = Math.round(Math.abs(r1.w - r0.w));
  if (unfoldMove > ANCHOR_PX || foldMove > ANCHOR_PX || grew > ANCHOR_PX) await fail(`${what}: the row of ${key} moved ${unfoldMove} px on unfold and ${foldMove} px on fold, its width changed ${grew} px, limit ${ANCHOR_PX}: ${JSON.stringify({ r0, r1, r2 })}`);
  return `row ${key} at ${Math.round(r0.x)},${Math.round(r0.y)} moved ${unfoldMove} px on unfold and ${foldMove} px on fold, width ${Math.round(r0.w)} changed ${grew} px, two clicks at ${at.x},${at.y}${below === null ? '' : `, proposals from ${below} px below it`}`;
}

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

  // 1 the fixture with 42 proposals
  const work = mkdtempSync(join(tmpdir(), 'intentgraph-fold-'));
  works.push(work);
  cpSync(fixture, work, { recursive: true });
  let reportN = 1;
  const all = cannedProposals();
  writeInfer(work, all, reportN);
  const srv = await startServer('server-fixture', work, true);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(page, 'fixture');
  await page.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await closeLegend(page);
  const total = IN_CONCEPT + NO_CONCEPT;
  let f = await page.evaluate(readFold);
  if (f.bar !== total) await fail(`bar says ${f.bar} inferred, want ${total}`);
  if (f.drawnInferred !== 0) await fail(`${f.drawnInferred} proposals drawn on a first view, want 0`);
  const sum = f.rows.reduce((a, r) => a + r.count, 0);
  if (sum !== f.bar) await fail(`the rows add up to ${sum}, the bar says ${f.bar}: ${JSON.stringify(f.rows)}`);
  const cRow = f.rows.find((r) => r.key === CONCEPT);
  const bRow = f.rows.find((r) => r.key === ROOT_BOX);
  if (!cRow || cRow.text !== `${IN_CONCEPT} inferred` || cRow.open) await fail(`concept row: ${JSON.stringify(cRow)}`);
  if (!bRow || bRow.text !== `${NO_CONCEPT} inferred, no concept yet`) await fail(`root box: ${JSON.stringify(bRow)}`);
  if (f.rows.some((r) => !r.title)) await fail('a fold row has no title');
  const rowH = await page.evaluate((k) => document.querySelector(`[data-fold-row="${k}"]`).getBoundingClientRect().height, CONCEPT);
  const fit0 = await page.evaluate(readFit);
  if (fit0.outside.length) await fail(`first view cuts off ${fit0.outside.join(', ')}`);
  await frame(page, 'f1-fixture-folded');
  await page.locator(`[data-fold-row="${CONCEPT}"]`).screenshot({ path: join(runDir, 'f2-fold-row-close.jpg'), type: 'jpeg', quality: 92 });
  if (wantFrames) {
    const r = await page.evaluate((id) => { const b = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: b.left, y: b.bottom - 120, width: b.width, height: 120 }; }, CONCEPT);
    await page.screenshot({ path: join(framesDir, 'fold-row-close-example.jpg'), type: 'jpeg', quality: 92, clip: { x: Math.max(0, r.x - 10), y: Math.max(0, r.y), width: Math.min(r.width + 20, 1440), height: r.height + 10 } });
  }
  console.log(`ok folded (${secs()}s) - 0 of ${total} drawn, rows ${f.rows.map((r) => `"${r.text}"`).join(' and ')} add up to the bar's ${f.bar}, row ${Math.round(rowH)} px high, ${fit0.nodes} nodes all in view`);

  // a click unfolds, the header stays put, the row reads fold, a second click folds
  const h0 = await headerAt(page, CONCEPT);
  await page.locator(`[data-fold-row="${CONCEPT}"]`).click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-inferred]').length >= n, IN_CONCEPT, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  await page.waitForTimeout(400);
  f = await page.evaluate(readFold);
  const h1 = await headerAt(page, CONCEPT);
  const moved = Math.hypot(h1.x - h0.x, h1.y - h0.y);
  if (f.rows.find((r) => r.key === CONCEPT)?.text !== `fold ${IN_CONCEPT} inferred`) await fail(`unfolded row says ${JSON.stringify(f.rows)}`);
  const drawnIds = await page.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((e) => e.getAttribute('data-id')));
  const shownIn = drawnIds.filter((id) => id.startsWith('inferred:inf-c')).length;
  // the canvas draws only what is in view, so the count of drawn ones can be lower than 40 but not 0
  if (shownIn === 0) await fail('a click on the row drew no proposal');
  if (moved > ANCHOR_PX) await fail(`the concept's header moved ${Math.round(moved)} px on unfold`);
  const order = await page.evaluate((id) => {
    const top = (nid) => document.querySelector(`.react-flow__node[data-id="${nid}"]`)?.getBoundingClientRect().top ?? null;
    const declared = ['intent-adds-numbers', 'intent-greets-by-name', 'intent-has-no-checks'].map(top).filter((v) => v !== null);
    const props = [...document.querySelectorAll('.react-flow__node')].filter((e) => e.getAttribute('data-id').startsWith('inferred:inf-c')).map((e) => e.getBoundingClientRect().top);
    return { declaredBottom: Math.max(...declared), propsTop: Math.min(...props), id };
  }, CONCEPT);
  if (!(order.propsTop > order.declaredBottom)) await fail(`unfolded proposals are not below the declared ones: ${JSON.stringify(order)}`);
  await frame(page, 'f3-fixture-unfolded');
  await page.locator(`[data-fold-row="${CONCEPT}"]`).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-inferred]').length === 0, null, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  const h2 = await headerAt(page, CONCEPT);
  if ((await page.evaluate(readFold)).drawnInferred !== 0) await fail('a second click did not fold');
  if (Math.hypot(h2.x - h0.x, h2.y - h0.y) > ANCHOR_PX) await fail(`the header moved ${Math.round(Math.hypot(h2.x - h0.x, h2.y - h0.y))} px on fold`);
  console.log(`ok click (${secs()}s) - unfold drew proposals below the declared ones, row "fold ${IN_CONCEPT} inferred", header moved ${Math.round(moved)} px, a second click folded`);
  if (STEADY) {
    const inConcept = all.filter((p) => p.belongs_under).map((p) => `inferred:${p.id}`);
    const cs = await rowStays(page, CONCEPT, 'fixture', inConcept);
    const bs = await rowStays(page, ROOT_BOX, 'fixture');
    console.log(`ok row stays (${secs()}s) - ${cs}. ${bs}`);
  }

  // keys: Enter and Space on the focused row, and Tab reaches every row with the focus ring
  await page.locator(`[data-fold-row="${CONCEPT}"]`).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction((k) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === 'true', CONCEPT, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  if ((await page.evaluate(readFold)).rows.find((r) => r.key === CONCEPT)?.open !== true) await fail('Enter on the row did not unfold');
  // polish round: with the row open, Tab goes on to its first proposal, the top of its first column
  await settled(page);
  await page.locator(`[data-fold-row="${CONCEPT}"]`).focus();
  await page.keyboard.press('Tab');
  const tabTo = await page.evaluate(() => {
    const at = document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? null;
    const place = (el) => /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.slice(1).map(Number) ?? [NaN, NaN];
    const kids = [...document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-c"]')].map((el) => ({ id: el.getAttribute('data-id'), p: place(el) }));
    kids.sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1]);
    return { at, first: kids[0]?.id ?? null };
  });
  if (!tabTo.first || tabTo.at !== tabTo.first) await fail(`Tab from the open row went to ${tabTo.at}, not its first proposal ${tabTo.first}`);
  // lane 19, step 20: Tab on through the column reaches every proposal, drawn or not, Shift+Tab walks back to the row.
  // a Tab to an undrawn one pans first, the one left behind leaves the page on the way, so the wait is for the next stop
  const focusedId = () => page.evaluate(() => document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? document.activeElement?.getAttribute('data-fold-row') ?? null);
  const stepFocus = async (key) => {
    const was = await focusedId();
    await page.keyboard.press(key);
    await page.waitForFunction((w) => (document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? document.activeElement?.getAttribute('data-fold-row') ?? w) !== w, was, { timeout: 3000 }).catch(() => {});
    return focusedId();
  };
  const walked = [tabTo.at];
  for (let i = 1; i < IN_CONCEPT; i++) walked.push(await stepFocus('Tab'));
  const reachedC = new Set(walked.filter((id) => id && id.startsWith('inferred:inf-c')));
  if (reachedC.size !== IN_CONCEPT) await fail(`Tab through the open column reached ${reachedC.size} of ${IN_CONCEPT} proposals: ${walked.map((w) => (w ?? "none").replace("inferred:inf-", "")).join(" ")}`);
  let back = null;
  const backWalk = [];
  for (let i = 0; i < IN_CONCEPT && back !== CONCEPT; i++) { back = await stepFocus('Shift+Tab'); backWalk.push(back); }
  if (back !== CONCEPT) await fail(`Shift+Tab back from the last proposal did not reach the row ${CONCEPT}: ${backWalk.map((w) => (w ?? 'none').replace('inferred:inf-', '')).join(' ')}`);
  console.log(`ok tab through (${secs()}s) - Tab reached ${reachedC.size} of ${IN_CONCEPT} proposals of the open column, drawn or not, Shift+Tab walked back to its own row`);
  await page.locator(`[data-fold-row="${CONCEPT}"]`).focus();
  // the walk left the view down the column. the row holds the focus, and some of its proposals are drawn beside it
  const kidsDrawn = () => page.evaluate(() => document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-c"]').length);
  const kids0 = await kidsDrawn();
  if (kids0 === 0) await fail(`before Space no proposal of the open column is drawn: ${await dumpFocus(page, runDir, 'fold-before-space', CONCEPT)}`);
  await page.keyboard.press(' ');
  // Space folds the column. the view stays where it was, so the row (it moves up to the concept's foot) can leave the drawn window,
  // and then the proof is that the proposals drawn beside it are gone. while it is drawn its own state must say folded
  await page.waitForFunction((k) => {
    const row = document.querySelector(`[data-fold-row="${k}"]`);
    const kids = document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-c"]').length;
    return row?.getAttribute('data-fold-open') === 'false' || (row === null && kids === 0);
  }, CONCEPT, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  const rowNow = (await page.evaluate(readFold)).rows.find((r) => r.key === CONCEPT);
  if (rowNow ? rowNow.open !== false : (await kidsDrawn()) !== 0) await fail(`Space on the row did not fold: ${await dumpFocus(page, runDir, 'fold-space', CONCEPT)}`);
  await page.locator('[data-state-bar]').click({ position: { x: 2, y: 2 } });
  // the walk left the view down the column and the folded row may be outside the drawn window, the page only draws what is near the view. F fits all, and the row must be drawn before Tab can reach it
  await page.keyboard.press('f');
  await page.waitForFunction((k) => document.querySelector(`[data-fold-row="${k}"]`) !== null, CONCEPT, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  await page.locator('[data-state-bar]').click({ position: { x: 2, y: 2 } });
  const reached = [];
  let ring = false;
  for (let i = 0; i < 80 && reached.length < 2; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      const key = a?.getAttribute('data-fold-row');
      return key ? { key, ring: getComputedStyle(a).outlineStyle !== 'none' } : null;
    });
    if (at && !reached.includes(at.key)) { reached.push(at.key); ring = ring || at.ring; }
  }
  if (reached.length < 2) await fail(`Tab reached ${reached.length} of 2 fold rows: ${reached.join(' ')} ${await dumpFocus(page, runDir, 'fold-tab-rows', CONCEPT)}`);
  if (!ring) await fail('a fold row with the focus shows no ring');
  console.log(`ok keys (${secs()}s) - Enter unfolds, Tab from the open row goes to its first proposal ${tabTo.at}, Space folds, Tab reaches ${reached.join(' then ')} with a ring`);

  // the bar's count unfolds the concept of the next proposal and selects it
  await page.locator('[data-inferred-count] button').click();
  await page.locator('[data-inferred-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
  const picked = await page.evaluate(() => document.querySelector('[data-inferred-panel]').getAttribute('data-inferred-panel'));
  f = await page.evaluate(readFold);
  const pickedKey = picked.startsWith('inf-l') ? ROOT_BOX : CONCEPT;
  if (f.rows.find((r) => r.key === pickedKey)?.open !== true) await fail(`the bar's count picked ${picked} but did not unfold ${pickedKey}`);
  console.log(`ok bar count (${secs()}s) - a click picked ${picked} and unfolded ${pickedKey}`);

  // accept and undo inside the unfolded concept, and the concept stays unfolded through the live updates
  if (pickedKey !== CONCEPT) await page.locator(`[data-fold-row="${CONCEPT}"]`).click();
  await page.waitForFunction((k) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === 'true', CONCEPT, { timeout: SHOW_LIMIT_MS });
  for (let i = 0; i < 6; i++) {
    const shown = await page.evaluate(() => document.querySelector('[data-inferred-panel]')?.getAttribute('data-inferred-panel') ?? null);
    if (shown && shown.startsWith('inf-c')) break;
    await page.locator('[data-inferred-count] button').click();
    await page.waitForTimeout(500);
  }
  const target = await page.evaluate(() => document.querySelector('[data-inferred-panel]')?.getAttribute('data-inferred-panel') ?? null);
  if (!target || !target.startsWith('inf-c')) await fail(`the bar's count never reached a proposal in the concept: ${target}`);
  await page.waitForTimeout(700);
  await page.locator(node(`inferred:${target}`)).click({ position: { x: 30, y: 30 } });
  await page.waitForTimeout(400);
  const beforeAccept = await page.evaluate(pageState, `inferred:${target}`);
  await page.keyboard.press('Enter');
  // lane 19: another proposal of the same concept takes the selection and the focus at the press
  const nextOk = await page.waitForFunction((t) => {
    const sel = (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean);
    return sel.length === 1 && sel[0] !== t && sel[0].startsWith('inferred:inf-c') ? sel[0] : null;
  }, `inferred:${target}`, { timeout: SHOW_LIMIT_MS }).then((h) => h.jsonValue()).catch(() => null);
  if (!nextOk) await fail(`after Enter on ${target} no other proposal of the concept is selected: ${await dumpSelection(page, runDir, 'lane19-accept', null)}`);
  const title = all.find((p) => p.id === target).title;
  const file = join(work, 'spec', 'intents', `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.md`);
  const until = Date.now() + SHOW_LIMIT_MS;
  while (!existsSync(file) && Date.now() < until) await page.waitForTimeout(50);
  if (!existsSync(file)) await fail(`Enter inside the unfolded concept did not write ${basename(file)}`);
  await page.waitForFunction((n) => Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count')) === n, total - 1, { timeout: SHOW_LIMIT_MS });
  await page.waitForTimeout(600);
  const afterAccept = await page.evaluate(pageState, nextOk);
  if (afterAccept.selected.join(' ') !== nextOk) await fail(`after the accept's update the store holds [${afterAccept.selected.join(' ')}], want ${nextOk}: ${await dumpSelection(page, runDir, 'lane19-accept-update', nextOk)}`);
  if (afterAccept.focus !== nextOk) await fail(`after the accept the focus is on ${afterAccept.focus}, want ${nextOk}`);
  const whyAccept = viewProblem(beforeAccept, afterAccept, nextOk);
  if (whyAccept) await fail(`after the accept: ${whyAccept}`);
  // the canvas draws only what is in view, F brings every row back into it
  await page.waitForTimeout(400);
  await page.keyboard.press('f');
  await page.waitForTimeout(500);
  f = await page.evaluate(readFold);
  if (f.rows.find((r) => r.key === CONCEPT)?.open !== true) await fail('the live update after accept folded the concept again');
  if (f.rows.reduce((a, r) => a + r.count, 0) !== f.bar) await fail(`after accept the rows add up to ${f.rows.reduce((a, r) => a + r.count, 0)}, the bar says ${f.bar}`);
  // the notice went with the F key, so the undo is Ctrl+Z
  await page.keyboard.press('Control+z');
  const until2 = Date.now() + SHOW_LIMIT_MS;
  while (existsSync(file) && Date.now() < until2) await page.waitForTimeout(50);
  if (existsSync(file)) await fail('undo did not remove the accepted file');
  await page.waitForFunction((n) => Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count')) === n, total, { timeout: SHOW_LIMIT_MS });
  if ((await page.evaluate(readFold)).rows.find((r) => r.key === CONCEPT)?.open !== true) await fail('the live update after undo folded the concept again');
  // lane 19: the proposal that came back is selected
  if ((await waitSelected(page, `inferred:${target}`, SHOW_LIMIT_MS)) < 0) await fail(`after the undo ${target} is not selected: ${await dumpSelection(page, runDir, 'lane19-undo', `inferred:${target}`)}`);
  console.log(`ok accept and undo (${secs()}s) - Enter accepted ${target} inside the unfolded concept and ${nextOk} took the selection and the focus with the view still, undo took it back and selected it, the concept stayed unfolded, the rows add up`);

  // a new report is a live update too: the concept stays unfolded and the row counts the new one
  reportN += 1;
  writeInfer(work, [...all, row('inf-c99', 'One more proposal for the calculator')], reportN);
  await page.waitForFunction((n) => Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count')) === n, total + 1, { timeout: SHOW_LIMIT_MS });
  await page.waitForTimeout(300);
  await page.keyboard.press('f');
  await page.waitForTimeout(500);
  f = await page.evaluate(readFold);
  const cNow = f.rows.find((r) => r.key === CONCEPT);
  if (!cNow?.open || cNow.count !== IN_CONCEPT + 1) await fail(`after a new report the concept row is ${JSON.stringify(cNow)}`);
  console.log(`ok live update (${secs()}s) - a new report kept the concept unfolded, row "${cNow.text}"`);
  await page.close();

  // ?focus on a folded proposal unfolds its concept and fits to it
  const focusId = 'inferred:inf-c05';
  const pf = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(pf, 'focus');
  await pf.goto(`${srv.url}?focus=${encodeURIComponent(focusId)}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await pf.locator(node(focusId)).waitFor({ timeout: 30000 });
  await pf.waitForTimeout(500);
  const ff = await pf.evaluate(readFold);
  const inView = await pf.evaluate((id) => {
    const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect();
    const c = document.querySelector('.react-flow').getBoundingClientRect();
    return r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom;
  }, focusId);
  if (ff.rows.find((r) => r.key === CONCEPT)?.open !== true || !inView) await fail(`?focus on a folded proposal: open ${JSON.stringify(ff.rows)}, in view ${inView}`);
  console.log(`ok focus (${secs()}s) - ?focus=${focusId} unfolded its concept and the node is in view`);
  await pf.close();

  // the view fits again from 1280 to 480 wide, a pan stops that, F fits
  const pr = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(pr, 'resize');
  await pr.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await pr.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
  await pr.waitForTimeout(500);
  await closeLegend(pr);
  await frame(pr, 'f4-resize-1280');
  await pr.setViewportSize({ width: 480, height: 800 });
  await pr.waitForTimeout(700);
  const fit480 = await pr.evaluate(readFit);
  if (fit480.outside.length) await fail(`after a resize to 480 these are cut off: ${fit480.outside.join(', ')}`);
  if (fit480.docWidth > fit480.winWidth) await fail(`the page scrolls sideways at 480: ${fit480.docWidth} > ${fit480.winWidth}`);
  await frame(pr, 'f5-resize-480');
  if (wantFrames) await pr.screenshot({ path: join(framesDir, 'example-after-resize-1280-to-480.jpg'), type: 'jpeg', quality: 85 });
  const pane = pr.locator('.react-flow__pane');
  // a wheel zoom is a move the person makes, wherever the pointer is
  await pr.mouse.move(240, 400);
  await pr.mouse.wheel(0, -200);
  await pr.waitForTimeout(400);
  const panned = await viewOf(pr);
  await pr.setViewportSize({ width: 900, height: 800 });
  await pr.waitForTimeout(700);
  if ((await viewOf(pr)) !== panned) await fail('a resize after a pan moved the view');
  await pane.click({ position: { x: 5, y: 5 } });
  await pr.keyboard.press('f');
  await pr.waitForTimeout(500);
  const fit900 = await pr.evaluate(readFit);
  if (fit900.outside.length) await fail(`F at 900 left these cut off: ${fit900.outside.join(', ')}`);
  await pr.setViewportSize({ width: 480, height: 800 });
  await pr.waitForTimeout(700);
  if ((await pr.evaluate(readFit)).outside.length) await fail('after F a resize to 480 did not fit again');
  console.log(`ok fit (${secs()}s) - 1280 to 480 fits with ${fit480.nodes} nodes in view, a pan holds the view through a resize, F fits at 900 and the next resize fits again`);
  await pr.close();

  // a first load in a narrow window fits
  const pn = await browser.newPage({ viewport: { width: 480, height: 800 } });
  watch(pn, 'narrow');
  await pn.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await pn.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
  await pn.waitForTimeout(600);
  const fitN = await pn.evaluate(readFit);
  if (fitN.outside.length || fitN.docWidth > fitN.winWidth) await fail(`a first load at 480 cuts off ${fitN.outside.join(', ')} or scrolls sideways ${fitN.docWidth}`);
  console.log(`ok narrow (${secs()}s) - a first load at 480 fits ${fitN.nodes} nodes, no sideways scroll`);
  await pn.close();
  // lane 12 fixes: the legend lies over the canvas, narrow windows, ?focus selects
  // a click on a fold row with the legend open: the header moves 40 px at most and the legend stays
  const pl = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(pl, 'legend-fold');
  await pl.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await pl.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
  if (await pl.locator('[data-legend]').count()) await fail('the legend opened by itself on a first visit at 1440');
  if ((await pl.locator('[data-legend-words]').count()) !== 1) await fail('the "?" has no words on a first visit at 1440');
  await pl.locator('[data-legend-button]').click();
  await pl.locator('[data-legend]').waitFor({ timeout: 3000 }).catch(() => fail('the legend did not open from the ? at 1440'));
  await pl.waitForTimeout(800);
  const canvasBefore = await pl.evaluate(() => { const r = document.querySelector('.react-flow').getBoundingClientRect(); return [r.width, r.height]; });
  const lh0 = await headerAt(pl, CONCEPT);
  await pl.locator(`[data-fold-row="${CONCEPT}"]`).click();
  await pl.waitForFunction((k) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === 'true', CONCEPT, { timeout: SHOW_LIMIT_MS });
  await pl.waitForTimeout(800);
  const lh1 = await headerAt(pl, CONCEPT);
  const lmoved = Math.hypot(lh1.x - lh0.x, lh1.y - lh0.y);
  const canvasAfter = await pl.evaluate(() => { const r = document.querySelector('.react-flow').getBoundingClientRect(); return [r.width, r.height]; });
  if (lmoved > ANCHOR_PX) await fail(`with the legend open the concept's header moved ${Math.round(lmoved)} px on unfold`);
  if ((await pl.locator('[data-legend]').count()) !== 1) await fail('a click on a fold row closed the legend');
  if (canvasBefore.join() !== canvasAfter.join()) await fail(`the legend changed the canvas size ${canvasBefore} to ${canvasAfter}`);
  await pl.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
  await pl.waitForTimeout(300);
  if ((await pl.locator('[data-legend]').count()) !== 1) await fail('a click on the canvas closed the legend');
  console.log(`ok legend over canvas (${secs()}s) - legend open, a click on a fold row moved the header ${Math.round(lmoved)} px, a click on the canvas left it open, canvas stays ${canvasAfter.map(Math.round).join('x')}`);
  await pl.close();

  // narrow windows: no legend by itself at any width, the ? with its words, and the legend opened from "?" fits
  const firstVisit = async (w) => {
    const p = await browser.newPage({ viewport: { width: w, height: 800 } });
    watch(p, `first-${w}`);
    await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    return p;
  };
  const p480 = await firstVisit(480);
  if ((await p480.locator('[data-legend]').count()) !== 0) await fail('the legend opened by itself at 480');
  const p1280 = await firstVisit(1280);
  if ((await p1280.locator('[data-legend]').count()) !== 0) await fail('the legend opened by itself at 1280');
  if ((await p1280.locator('[data-legend-words]').count()) !== 1) await fail('the "?" has no words at 1280');
  await p1280.close();
  const legendFit = () => {
    const l = document.querySelector('[data-legend]');
    const r = l.getBoundingClientRect();
    const bar = document.querySelector('[data-state-bar]').getBoundingClientRect();
    const ctx = document.createElement('canvas').getContext('2d');
    const short = [];
    for (const rowEl of l.querySelectorAll(':scope > div')) {
      const cells = rowEl.children;
      if (cells.length !== 2) continue;
      const text = cells[1];
      const cs = getComputedStyle(text);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const longest = Math.max(...text.textContent.split(/\s+/).map((w) => ctx.measureText(w).width));
      if (text.getBoundingClientRect().width < longest - 0.5) short.push(text.textContent.slice(0, 30));
    }
    return { left: r.left, right: r.right, top: r.top, barBottom: bar.bottom, win: innerWidth, short, sideways: document.documentElement.scrollWidth > innerWidth, scrolls: l.scrollHeight > l.clientHeight };
  };
  for (const w of [480, 280]) {
    const p = w === 480 ? p480 : await browser.newPage({ viewport: { width: w, height: 800 } });
    if (w !== 480) {
      watch(p, `legend-${w}`);
      await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 30000 });
    }
    await p.locator('[data-legend-button]').click();
    await p.locator('[data-legend]').waitFor({ timeout: 3000 });
    await p.waitForTimeout(400);
    const lf = await p.evaluate(legendFit);
    if (lf.left < -0.5 || lf.right > lf.win + 0.5 || lf.sideways) await fail(`at ${w} px the legend spans ${lf.left} to ${lf.right}, sideways scroll ${lf.sideways}`);
    if (lf.top < lf.barBottom - 0.5) await fail(`at ${w} px the legend starts at ${lf.top}, above the bar's end ${lf.barBottom}`);
    if (lf.short.length) await fail(`at ${w} px these legend rows are narrower than their longest word: ${lf.short.slice(0, 3).join(' | ')}`);
    if (!lf.scrolls) await fail(`at ${w} px the legend does not scroll inside itself`);
    await frame(p, `legend-${w}`);
    if (wantFrames) await p.screenshot({ path: join(framesDir, `legend-${w}.jpg`), type: 'jpeg', quality: 85 });
    await p.close();
  }
  console.log(`ok narrow legend (${secs()}s) - no legend by itself at 480 or 1280, opened from "?" at 480 and 280 it stays inside the window, scrolls, no row narrower than its longest word`);

  // ?focus selects the node, a declared one and a folded proposal
  for (const id of ['intent-adds-numbers', 'inferred:inf-c07']) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(p, 'focus-select');
    await p.goto(`${srv.url}?focus=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.locator(node(id)).waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    const sel = await p.evaluate((nid) => document.querySelector(`.react-flow__node[data-id="${nid}"]`)?.classList.contains('selected') === true, id);
    const only = await p.evaluate(() => document.querySelectorAll('.react-flow__node.selected').length);
    if (!sel || only !== 1) await fail(`?focus=${id} selected: ${sel}, ${only} selected in all`);
    await p.close();
  }
  console.log(`ok focus selects (${secs()}s) - ?focus selected a declared node and a folded proposal, one at a time`);
  await p480.close();
  if (!(await stopServer(srv))) await fail('fixture server did not stop');

  // 2 this repo with the real report from the main checkout, when there is one
  // the real report: this folder's own when run in the main checkout, else the main checkout two up from .wt/<lane>
  const mainRoot = existsSync(join(root, '.runs', 'infer', 'latest.json')) ? root : resolve(root, '..', '..');
  const latest = join(mainRoot, '.runs', 'infer', 'latest.json');
  let repoNote = 'repo block skipped, no real report in the main checkout';
  if (existsSync(latest)) {
    const named = String(JSON.parse(readFileSync(latest, 'utf8')).report ?? '');
    const reportPath = isAbsolute(named) ? named : join(mainRoot, named);
    const rwork = mkdtempSync(join(tmpdir(), 'intentgraph-fold-repo-'));
    works.push(rwork);
    const skip = new Set(['node_modules', '.git', '.runs', '.wt', 'dist', '.turbo']);
    cpSync(root, rwork, { recursive: true, filter: (src) => !skip.has(basename(src)) });
    mkdirSync(join(rwork, '.runs', 'infer', 'run-real'), { recursive: true });
    cpSync(reportPath, join(rwork, '.runs', 'infer', 'run-real', 'report.json'));
    writeFileSync(join(rwork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
    // a canned drift report, so the frames show drift marks
    const pair = (node_id, verdict) => ({ commit: 'a1b2c3d', node_id, targets: [], decided_by: 'judge', verdict, confidence: 'inferred', certainty: 'high', evidence: 'canned for the frames', evidence_in_diff: true, suggested_action: 'none', truncated: false, diff_chars: 120, cost_usd: 0, seconds: 0, judge_model: null, error: null });
    const rsrv = await startServer('server-repo', rwork, false);
    const shape = await graphShape(rsrv.url);
    const specIds = shape.graph.nodes.filter((n) => ['intent', 'constraint', 'decision', 'concept'].includes(n.kind) && !n.inferred).map((n) => n.id);
    const dirDrift = join(rwork, '.runs', 'drift', 'run-1');
    mkdirSync(dirDrift, { recursive: true });
    writeFileSync(join(dirDrift, 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', args: [], report: { mode: 'range', pairs: specIds.filter((id) => id.startsWith('intent-')).slice(0, 6).map((id, i) => pair(id, i % 3 === 0 ? 'drift' : 'aligned')) } }));
    writeFileSync(join(rwork, '.runs', 'drift', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: join(dirDrift, 'report.json') }));
    const proposals = shape.graph.nodes.filter((n) => n.inferred).length;
    if (proposals < REPO_MIN || proposals > REPO_MAX) await fail(`stop clause: this repo's copy shows ${proposals} proposals, the lane allows ${REPO_MIN} to ${REPO_MAX}`);
    const rp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // lane 20: the dock takes 380 px of the canvas at 1440, and with the legend open F at the smallest zoom no longer holds this repo's
    // whole graph. these checks are about the folds, so they run with the dock folded to its rail, the canvas as wide as before less 28 px
    await rp.addInitScript(() => localStorage.setItem('intentgraph.dock.folded', '1'));
    watch(rp, 'repo');
    await rp.goto(rsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await rp.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await rp.waitForFunction(() => document.querySelector('[data-drift]'), null, { timeout: 15000 }).catch(() => {});
    await rp.waitForTimeout(800);
    // the legend no longer opens by itself. these repo checks ran with it open (it lies over the canvas and F leaves its width free), so open it with the ? to keep that geometry
    await rp.locator('[data-legend-button]').click();
    await rp.locator('[data-legend]').waitFor({ timeout: 3000 });
    // lane 17: the first view starts readable and may hold part of the graph, F shows all of it
    await rp.keyboard.press('f');
    await rp.waitForTimeout(500);
    const rf = await rp.evaluate(readFold);
    const rfit = await rp.evaluate(readFit);
    const drawn = await rp.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((e) => e.getAttribute('data-id')));
    const missing = specIds.filter((id) => !drawn.includes(id));
    const rc = await rp.evaluate(readCrossing, { parents: shape.parents, ends: shape.ends, samples: SAMPLES });
    if (rf.drawnInferred !== 0) await fail(`repo first view draws ${rf.drawnInferred} proposals`);
    if (rf.rows.reduce((a, r) => a + r.count, 0) !== rf.bar || rf.bar !== proposals) await fail(`repo rows add up to ${rf.rows.reduce((a, r) => a + r.count, 0)}, bar ${rf.bar}, graph ${proposals}`);
    if (missing.length) await fail(`repo first view does not draw ${missing.length} declared nodes: ${missing.slice(0, 4).join(', ')}`);
    if (rfit.outside.length) await fail(`repo first view cuts off ${rfit.outside.slice(0, 4).join(', ')}`);
    if (rc.cross > 0) await fail(`repo first view: ${rc.cross} wire samples cross a box`);
    await frame(rp, 'r1-repo-folded-1440');
    if (wantFrames) await rp.screenshot({ path: join(framesDir, 'repo-folded-1440x900.jpg'), type: 'jpeg', quality: 85 });
    // one concept unfolded
    const biggest = rf.rows.filter((r) => r.key !== ROOT_BOX).sort((a, b) => b.count - a.count)[0];
    // lane 12: the unfold time of the biggest concept, 5 runs, printed, not a gate.
    const rowSel = `[data-fold-row="${biggest.key}"]`;
    const unfoldRuns = [];
    for (let i = 0; i < 5; i++) {
      const t = Date.now();
      await rp.locator(rowSel).click();
      await rp.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('data-fold-open') === 'true', rowSel, { timeout: STOP_LIMIT_MS });
      const total = Date.now() - t;
      unfoldRuns.push(total);
      if (i < 4) {
        await rp.locator(rowSel).click();
        await rp.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('data-fold-open') === 'false', rowSel, { timeout: STOP_LIMIT_MS });
        await rp.waitForTimeout(300);
      }
    }
    console.log(`unfold ${biggest.key} (${biggest.count}) ms from click to open, 5 runs: ${unfoldRuns.join(', ')}`);
    const unfoldMedian = [...unfoldRuns].sort((a, b) => a - b)[2];
    await rp.waitForFunction(() => document.querySelectorAll('[data-inferred]').length > 0, null, { timeout: SHOW_LIMIT_MS }).catch(() => {});
    await rp.waitForTimeout(600);
    const rcOpen = await rp.evaluate(readCrossing, { parents: shape.parents, ends: shape.ends, samples: SAMPLES });
    if (wantFrames) await rp.screenshot({ path: join(framesDir, 'repo-one-concept-unfolded.jpg'), type: 'jpeg', quality: 85 });
    await rp.locator(`[data-fold-row="${biggest.key}"]`).click();
    await rp.waitForTimeout(500);

    // lane 18: unfold the biggest concept and see who moved, then the order of two unfolds, then home again
    let steadyNote = 'steady boxes off, lane 18 checks skipped';
    if (STEADY) {
      const tops = shape.graph.nodes.filter((n) => !n.kind.startsWith('code_') && !n.inferred && !shape.parents[n.id]).map((n) => n.id);
      if (rf.rows.some((r) => r.key === ROOT_BOX)) tops.push(ROOT_BOX);
      const second = rf.rows.filter((r) => r.key !== ROOT_BOX && r.key !== biggest.key).sort((a, b) => b.count - a.count)[0];
      const toggleRow = async (key, open) => {
        await fitAll(rp);
        await rp.locator(`[data-fold-row="${key}"]`).click();
        await rp.waitForFunction(([k, o]) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === o, [key, String(open)], { timeout: STOP_LIMIT_MS });
        await settled(rp);
      };
      const readNow = async () => { await fitAll(rp); return rp.evaluate(readPlaces); };
      // F fits the spec block only, so the code block is not drawn. zoom out about the top left to draw it too
      const readWide = async () => {
        await fitAll(rp);
        const c = await rp.evaluate(() => { const r = document.querySelector('.react-flow').getBoundingClientRect(); return { x: r.left + 4, y: r.top + 4 }; });
        await rp.mouse.move(c.x, c.y);
        for (let i = 0; i < 6; i++) await rp.mouse.wheel(0, 1500);
        await settled(rp);
        return rp.evaluate(readPlaces);
      };
      const home = await readWide();
      const homeSize = home[biggest.key];
      await toggleRow(biggest.key, true);
      const one = await readWide();
      const m = movesOf(home, one, tops, biggest.key);
      const cs = codeShift(home, one);
      const openSize = one[biggest.key];
      console.log(`lane 18 unfold ${biggest.key}: ${m.moved} of ${m.others} other top-level boxes moved, at most ${m.most} px. the concept ${homeSize.w} by ${homeSize.h} to ${openSize.w} by ${openSize.h}. code block: ${cs.n} drawn nodes dropped ${Math.round(cs.min)} to ${Math.round(cs.max)} px, sideways ${Math.round(cs.sideways)}`);
      if (m.bad.length) await fail(`lane 18 unfold of ${biggest.key}: ${m.bad.slice(0, 3).join(' | ')}`);
      // polish round: the gap from one drawn card's foot to the next card's top in a column is rowGapPx, within GAP_SLACK_PX
      const cols = new Map();
      for (const n of shape.graph.nodes) {
        const c = one[n.id];
        if (!n.inferred || shape.parents[n.id] !== biggest.key || !c) continue;
        cols.set(c.x, [...(cols.get(c.x) ?? []), c]);
      }
      const gaps = [];
      for (const list of cols.values()) {
        list.sort((a, b) => a.y - b.y);
        for (let i = 1; i < list.length; i++) gaps.push(Math.round((list[i].y - list[i - 1].y - list[i - 1].h) * 10) / 10);
      }
      const offGap = gaps.filter((g) => Math.abs(g - ROW_GAP_PX) > GAP_SLACK_PX);
      console.log(`lane 18 card gaps in ${biggest.key}: ${cols.size} column(s), ${gaps.length} gaps ${Math.min(...gaps)} to ${Math.max(...gaps)} px, rowGapPx ${ROW_GAP_PX}`);
      if (!Number.isFinite(ROW_GAP_PX) || gaps.length === 0 || offGap.length) await fail(`lane 18: ${offGap.length} of ${gaps.length} card gaps in ${biggest.key} are more than ${GAP_SLACK_PX} px off ${ROW_GAP_PX}: ${offGap.slice(0, 6).join(', ')}`);
      if (cs.n === 0 || cs.max - cs.min > BACK_PX || cs.sideways > BACK_PX || cs.min < -BACK_PX) await fail(`lane 18: the code block did not move as one straight drop: ${JSON.stringify(cs)}`);
      await toggleRow(second.key, true);
      const ab = onlySpec(await readNow());
      await toggleRow(biggest.key, false);
      await toggleRow(second.key, false);
      const back1 = placesDiff(onlySpec(home), onlySpec(await readNow()));
      if (back1.worst > BACK_PX) await fail(`lane 18: folding both left a node ${back1.worst} px off home: ${back1.what}`);
      await toggleRow(second.key, true);
      await toggleRow(biggest.key, true);
      const ba = onlySpec(await readNow());
      const order = placesDiff(ab, ba);
      if (order.worst > BACK_PX) await fail(`lane 18: ${biggest.key} then ${second.key} differs from the other order by ${order.worst} px: ${order.what}`);
      await toggleRow(biggest.key, false);
      await toggleRow(second.key, false);
      const homeNow = await readWide();
      const back2 = placesDiff(onlySpec(home), onlySpec(homeNow));
      const codeBack = codeShift(home, homeNow);
      if (back2.worst > BACK_PX || codeBack.n === 0 || Math.max(Math.abs(codeBack.min), Math.abs(codeBack.max), codeBack.sideways) > BACK_PX) await fail(`lane 18: folding all left a node off home, spec ${back2.worst} px (${back2.what}), code ${JSON.stringify(codeBack)}`);
      // the row stays where it was clicked, for the biggest concept and the root box, from the fitted view
      await fitAll(rp);
      const bigKids = shape.graph.nodes.filter((n) => n.inferred && shape.parents[n.id] === biggest.key).map((n) => n.id);
      const rowNotes = [await rowStays(rp, biggest.key, 'repo', bigKids)];
      if (rf.rows.some((r) => r.key === ROOT_BOX)) rowNotes.push(await rowStays(rp, ROOT_BOX, 'repo'));
      console.log(`ok repo row stays (${secs()}s) - ${rowNotes.join('. ')}`);
      steadyNote = `lane 18 unfold of ${biggest.key} moved ${m.moved} of ${m.others} others, at most ${m.most} px, ${biggest.key} then ${second.key} equals the other order within ${order.worst} px, home back within ${Math.max(back1.worst, back2.worst)} px, unfold median ${unfoldMedian} ms, target ${UNFOLD_TARGET_MS} ${unfoldMedian <= UNFOLD_TARGET_MS ? 'met' : 'not met'}`;
      console.log(`ok steady (${secs()}s) - ${steadyNote}`);
      // the time limit last, so a slow machine still shows every check above
      if (unfoldMedian > UNFOLD_LIMIT_MS) await fail(`lane 18: unfold of ${biggest.key} median ${unfoldMedian} ms of ${unfoldRuns.join(', ')}, limit ${UNFOLD_LIMIT_MS}`);
    }
    // the problems list open, when there is one
    if (wantFrames && (await rp.locator('[data-bar-count="problems"][aria-disabled="false"]').count())) {
      await rp.locator('[data-bar-count="problems"]').click();
      await rp.waitForTimeout(300);
      await rp.screenshot({ path: join(framesDir, 'problems-list-open.jpg'), type: 'jpeg', quality: 85 });
      await rp.keyboard.press('Escape');
    }
    await rp.close();
    // lane 18 frames: the same view and zoom before and after unfolding the biggest concept
    if (wantFrames && STEADY) {
      const pp = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      watch(pp, 'repo-pair');
      await pp.goto(rsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await pp.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
      await pp.waitForTimeout(800);
      await fitAll(pp);
      await pp.screenshot({ path: join(frames18, 'repo-before-unfold.jpg'), type: 'jpeg', quality: 88 });
      const view0 = await viewOf(pp);
      await pp.locator(`[data-fold-row="${biggest.key}"]`).click();
      await pp.waitForFunction((k) => document.querySelector(`[data-fold-row="${k}"]`)?.getAttribute('data-fold-open') === 'true', biggest.key, { timeout: STOP_LIMIT_MS });
      await settled(pp);
      await pp.screenshot({ path: join(frames18, 'repo-after-unfold.jpg'), type: 'jpeg', quality: 88 });
      console.log(`lane 18 frames: view ${view0} before, ${await viewOf(pp)} after`);
      await fitAll(pp);
      await pp.screenshot({ path: join(frames18, 'repo-after-unfold-fit-all.jpg'), type: 'jpeg', quality: 88 });
      await pp.close();
    }
    const r480 = await browser.newPage({ viewport: { width: 480, height: 900 } });
    watch(r480, 'repo480');
    await r480.goto(rsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await r480.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await r480.waitForTimeout(800);
    // lane 17: F shows all of the graph, as the first view did before
    await r480.keyboard.press('f');
    await r480.waitForTimeout(500);
    const fit480r = await r480.evaluate(readFit);
    if (wantFrames) await r480.screenshot({ path: join(framesDir, 'repo-480.jpg'), type: 'jpeg', quality: 85 });
    // new in lane 12 and only held before because the legend shrank the canvas: the first fit shows the declared nodes, code files may lie outside at 480
    const cut480 = fit480r.outside.filter((id) => !id.startsWith('code_'));
    if (cut480.length || fit480r.docWidth > fit480r.winWidth) await fail(`repo at 480 cuts off ${cut480.slice(0, 4).join(', ')} or scrolls sideways ${fit480r.docWidth}`);
    if (wantFrames) await r480.screenshot({ path: join(framesDir, 'repo-480.jpg'), type: 'jpeg', quality: 85 });
    await r480.close();
    if (!(await stopServer(rsrv))) await fail('repo server did not stop');
    repoNote = `repo ${proposals} proposals folded into ${rf.rows.length} rows, ${specIds.length} declared nodes in view, ${rc.cross} crossing samples on ${rc.wires} wires (${biggest.key} unfolded: ${rcOpen.cross}), fits at 480, ${steadyNote}`;
    console.log(`ok repo (${secs()}s) - ${repoNote}`);
  } else console.log(`ok repo (${secs()}s) - ${repoNote}`);

  if (errors.length) await fail(`${errors.length} console error(s): ${errors[0].slice(0, 160)}`);
  await finish(true, `fold, unfold, keys, bar count, focus, accept and undo, live update and fit again on the fixture, ${repoNote}, frames in ${relative(root, runDir).split('\\').join('/')}${wantFrames ? ' and .runs/frames-lane12' : ''}`);
} catch (e) {
  await fail(`crashed: ${String((e && e.message) || e).split('\n')[0]}`);
}
