#!/usr/bin/env node
// proves a first view you can read (lane 17). usage: node tools/e2e-readable.mjs [--no-build] [--frames]
// 1 a temp copy of this repo with the real inference report from the main checkout, read only, driven
//   headless: at 1440, 700 and 480 px the first view's titles are 9 px or more, the view starts at the
//   top left of the spec block, F shows all, F again goes back, the line at the foot comes and goes,
//   the minimap moves the view, the bar names the folder.
// 2 a temp copy of the example on a --write live server: the legend of a first visit covers no node,
//   closing it fits again, the "?" words under 700 px, the Checks words, pin areas, the toast after
//   accept, the sheet under 600 px and the bar's two lines at 480.
// --frames writes the lane frames to .runs/frames-lane17. no model call: every report is canned or copied.
// prints one line per step, then PASS|FAIL e2e-readable (time) - note. exit 0 only on pass.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { armSelectTimer, cpuLoad, dumpSelection, median, pageState, readSelectTimer, viewProblem } from './e2e-select-probe.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wantFrames = args.includes('--frames');
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-readable', stamp);
const framesDir = join(root, '.runs', 'frames-lane17');
mkdirSync(runDir, { recursive: true });
if (wantFrames) mkdirSync(framesDir, { recursive: true });

// limits from the lane note
const TEXT_MIN_PX = 9;
const FLOOR = 0.7;
const INSET_PX = 24;
const CORNER_TOL_PX = 3;
const SHOW_LIMIT_MS = 6000;
const STOP_LIMIT_MS = 10000;
const PIN_MIN_PX = 12;
const ACCEPT_LIMIT_MS = 2000;
// one row of the bar, from the tuning file. two rows at most means the bar is no higher than two of these.
const BAR_ROW_PX = Number(/barHeight:s*(d+)/.exec(readFileSync(join(root, 'packages', 'webview', 'src', 'app', 'glance-tuning.ts'), 'utf8'))?.[1]);
// the minimap is behind a tuning switch, off by default (owner, 2026-11-29). the script reads the switch, so a switched-on build is still proven.
const MINIMAP_ON = /minimapOn:\s*true/.test(readFileSync(join(root, 'packages', 'webview', 'src', 'graph', 'view-tuning.ts'), 'utf8'));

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
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-readable (${secs()}s) - ${note}`);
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

const frame = async (p, name, opts = {}) => {
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
  if (wantFrames) await p.screenshot({ path: join(framesDir, `${name}.jpg`), type: 'jpeg', quality: 85, ...opts });
};
const viewOf = (p) => p.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);

// runs in the page: the zoom, the drawn title size in px, where the spec block's top left sits, and what is cut off
function readView(specIds) {
  const c = document.querySelector('.react-flow').getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  const zoom = m.a;
  const titles = [...document.querySelectorAll('[data-node-title]')];
  const sizes = titles.map((t) => parseFloat(getComputedStyle(t).fontSize) * (t.getBoundingClientRect().height / Math.max(1, t.offsetHeight)));
  const ids = new Set(specIds);
  let left = Infinity;
  let top = Infinity;
  const outside = [];
  let readable = 0;
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const id = el.getAttribute('data-id');
    if (!ids.has(id)) continue;
    const r = el.getBoundingClientRect();
    left = Math.min(left, r.left - c.left);
    top = Math.min(top, r.top - c.top);
    if (r.left < c.left - 1 || r.top < c.top - 1 || r.right > c.right + 1 || r.bottom > c.bottom + 1) outside.push(id);
  }
  for (const t of titles) {
    const r = t.getBoundingClientRect();
    if (r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom && r.width > 0) readable += 1;
  }
  const drawn = new Set([...document.querySelectorAll('.react-flow__node')].map((e) => e.getAttribute('data-id')));
  return {
    zoom,
    textPx: sizes.length ? Math.min(...sizes) : 0,
    left,
    top,
    outside,
    missing: specIds.filter((id) => !drawn.has(id)),
    titlesInView: readable,
    hint: document.querySelector('[data-partial-hint]')?.textContent ?? null,
    minimap: document.querySelector('.react-flow__minimap') !== null,
    docWidth: document.documentElement.scrollWidth,
    winWidth: innerWidth,
  };
}
// a canned proposal row, every field InferProposalRowSchema asks for (as e2e-fold)
const row = (id, title, over = {}) => ({
  id, folder: 'src', title, body: `${title}. Read from the code in src.`, anchors: ['src/math.ts'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `hash-${id}`, ...over,
});
function writeInfer(work, proposals, n = 1) {
  const dir = join(work, '.runs', 'infer', `run-${n}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: { incomplete: false, stopped: null, proposals } }));
  writeFileSync(join(work, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: `.runs/infer/run-${n}/report.json` }));
}
// lane 19: the second report, five proposals whose titles and bodies differ in length (a body is 400 characters at most), so the panel's buttons are measured across them
const QUEUE_B = [
  ...[1, 10, 3, 6, 2].map((words, i) => row(`inf-b${i}`, `Queue proposal ${i + 1}${' with a longer title'.repeat(i % 3)}`, { body: `${'The code reads numbers and adds them. '.repeat(words)}` })),
  row('inf-plan', 'Keeps a helper for later', { planned: true, belongs_under: null, confidence: 'semantic' }),
];
// the sheet's report: eight proposals, titles 29 to 87 characters and bodies 38 to 380, in an order that does not grow or shrink steadily
const SHEET_TITLES = [29, 87, 44, 71, 33, 80, 52, 62];
const SHEET_BODIES = [380, 38, 200, 90, 330, 60, 380, 140];
const fill = (head, n) => `${head} ${'reads the numbers and adds them up '.repeat(12)}`.slice(0, n).trim();
const QUEUE_C = SHEET_TITLES.map((tl, i) => row(`inf-c${i}`, fill(`Sheet ${i + 1}`, tl), { body: fill('The code', SHEET_BODIES[i]) }));
const SHEET_PICKS = 5;
const lane19Dir =join(root, '.runs', 'frames-lane19');
// runs in the page: the screen boxes of the proposal panel's three buttons
const panelButtons = (p) => p.evaluate(() => ['accept', 'edit', 'dismiss'].map((k) => { const r = document.querySelector(`[data-inferred-${k}]`)?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height] : null; }));
// the most any button's box differs from the first proposal's, px. a missing button is a fail by itself
function buttonsOff(sets) {
  const first = sets[0] ?? [];
  const offs = sets.flatMap((set) => set.map((b, k) => (b && first[k] ? Math.max(...b.map((v, j) => Math.abs(v - first[k][j]))) : 9999)));
  return Math.round(Math.max(0, ...offs) * 10) / 10;
}
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ACCEPT_RUNS = 5;
// wcag contrast in node, from the colours the page computed
const rgbOf = (s) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const lum = (c) => { const l = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
const mix = (a, b, t) => a.map((v, i) => t * v + (1 - t) * b[i]);
const contrast = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// accepts a proposal by its row on the canvas and times click to drawn as declared. returns ms, the toast and whether the new one is selected
async function acceptTimed(p, work, proposalId, title) {
  const sel = `.react-flow__node[data-id="inferred:${proposalId}"]`;
  await p.locator(sel).waitFor({ timeout: SHOW_LIMIT_MS });
  await p.locator(sel).click({ position: { x: 30, y: 30 } });
  await p.waitForTimeout(400);
  const t = Date.now();
  await p.keyboard.press('Enter');
  const id = `intent-${slug(title)}`;
  await p.waitForFunction((nid) => { const el = document.querySelector(`.react-flow__node[data-id="${nid}"]`); return el && !el.querySelector('[data-inferred]'); }, id, { timeout: 30000 });
  const ms = Date.now() - t;
  await p.waitForTimeout(400);
  const after = await p.evaluate((nid) => ({ toast: document.querySelector('[data-notice]')?.textContent ?? '', undo: document.querySelector('[data-notice-undo]') !== null, selected: document.querySelector(`.react-flow__node[data-id="${nid}"]`)?.classList.contains('selected') === true }), id);
  const file = join(work, 'spec', 'intents', `${slug(title)}.md`);
  return { ms, id, file, written: existsSync(file), ...after };
}
// runs in the page: how many lines the bar's children take, by their tops over every child, and its height
function barRows() {
  const bar = document.querySelector('[data-state-bar]');
  const tops = new Set();
  for (const el of bar.querySelectorAll(':scope > *, :scope > * > *')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0) tops.add(Math.round(r.top + r.height / 2));
  }
  const merged = [...tops].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 8);
  return { rows: merged.length, height: bar.getBoundingClientRect().height, sideways: bar.scrollWidth > bar.clientWidth, text: bar.textContent.slice(0, 160) };
}
const overlap = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const rectOf = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null; }, sel);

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

  // 1 this repo with the real report from the main checkout
  // the real report: this folder's own when run in the main checkout, else the main checkout two up from .wt/<lane>
  const mainRoot = existsSync(join(root, '.runs', 'infer', 'latest.json')) ? root : resolve(root, '..', '..');
  const latest = join(mainRoot, '.runs', 'infer', 'latest.json');
  if (!existsSync(latest)) await fail('no real inference report in the main checkout, run node tools/infer.mjs there once');
  const named = String(JSON.parse(readFileSync(latest, 'utf8')).report ?? '');
  const reportPath = isAbsolute(named) ? named : join(mainRoot, named);
  const rwork = mkdtempSync(join(tmpdir(), 'ig-readable-repo-'));
  works.push(rwork);
  const skip = new Set(['node_modules', '.git', '.runs', '.wt', 'dist', '.turbo']);
  cpSync(root, rwork, { recursive: true, filter: (src) => !skip.has(basename(src)) });
  mkdirSync(join(rwork, '.runs', 'infer', 'run-real'), { recursive: true });
  cpSync(reportPath, join(rwork, '.runs', 'infer', 'run-real', 'report.json'));
  writeFileSync(join(rwork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
  const rsrv = await startServer('server-repo', rwork, false);
  const graph = await (await fetch(new URL('graph.json', rsrv.url))).json();
  const specIds = graph.nodes.filter((n) => ['intent', 'constraint', 'decision', 'concept'].includes(n.kind) && !n.inferred).map((n) => n.id);
  const open = async (w, h, url = rsrv.url) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    watch(p, `repo-${w}`);
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    return p;
  };

  const sizes = [[1440, 900], [900, 800], [700, 800], [480, 800]];
  const seen = [];
  for (const [w, h] of sizes) {
    const p = await open(w, h);
    // the legend never opens by itself, so a first visit has none to close
    if (await p.locator('[data-legend]').count()) await fail(`at ${w} the legend opened by itself`);
    if ((await p.locator('[data-legend-words]').count()) !== 1) await fail(`at ${w} the ? has no words on a first visit`);
    if (await p.locator('[data-legend]').count()) {
      await p.locator('[data-legend-button]').click();
      await p.waitForTimeout(500);
    }
    const v = await p.evaluate(readView, specIds);
    // lane 21: nothing in this repo has a check linked, so no node draws a pending mark
    const pendingMarks = await p.locator('.react-flow__node [data-check-status="pending"]').count();
    if (pendingMarks > 0) await fail(`at ${w} ${pendingMarks} nodes of this repo draw a pending mark, no check is linked so want none`);
    if (v.zoom < FLOOR - 1e-6) await fail(`at ${w} the first view is at zoom ${v.zoom.toFixed(3)}, under ${FLOOR}`);
    if (v.textPx < TEXT_MIN_PX) await fail(`at ${w} the smallest title is ${v.textPx.toFixed(1)} px, want ${TEXT_MIN_PX} or more`);
    if (v.titlesInView === 0) await fail(`at ${w} the first view holds no whole title, it starts on empty canvas`);
    if (v.docWidth > v.winWidth) await fail(`at ${w} the page scrolls sideways`);
    const partial = v.outside.length > 0 || v.missing.length > 0;
    if (partial) {
      if (Math.abs(v.left - INSET_PX) > CORNER_TOL_PX || Math.abs(v.top - INSET_PX) > CORNER_TOL_PX) await fail(`at ${w} the spec block's top left is at ${v.left.toFixed(1)}, ${v.top.toFixed(1)}, want ${INSET_PX}, ${INSET_PX}`);
      if (!v.hint || !/F shows all/.test(v.hint)) await fail(`at ${w} the view holds part of the graph but the line says ${JSON.stringify(v.hint)}`);
    } else if (v.hint) await fail(`at ${w} the whole block is in view but the line shows`);
    if ((MINIMAP_ON && w >= 700) !== v.minimap) await fail(`at ${w} the minimap is ${v.minimap ? 'there' : 'missing'}`);
    if (v.minimap && v.hint && overlap(await rectOf(p, '.react-flow__minimap'), await rectOf(p, '[data-partial-hint]'))) await fail(`at ${w} the minimap covers the line`);
    await frame(p, `repo-${w}x${h}-first`);
    // F shows all of the spec block, the line goes
    await p.locator('.react-flow__pane').focus().catch(() => {});
    await p.keyboard.press('f');
    await p.waitForTimeout(400);
    const all = await p.evaluate(readView, specIds);
    if (all.outside.length || all.missing.length) await fail(`at ${w} F left ${all.outside.length + all.missing.length} declared nodes out of view`);
    if (all.hint) await fail(`at ${w} the line is still there after F`);
    await frame(p, `repo-${w}x${h}-after-f`);
    // F again goes back to the readable start
    await p.keyboard.press('f');
    await p.waitForTimeout(400);
    const back = await p.evaluate(readView, specIds);
    if (Math.abs(back.zoom - v.zoom) > 1e-3 || Math.abs(back.left - v.left) > CORNER_TOL_PX || Math.abs(back.top - v.top) > CORNER_TOL_PX) await fail(`at ${w} F again went to zoom ${back.zoom.toFixed(3)} at ${back.left.toFixed(0)}, ${back.top.toFixed(0)}, not the start`);
    if (partial && (!back.hint || !/F shows all/.test(back.hint))) await fail(`at ${w} F again went back to a view of part of the graph but the line did not show`);
    seen.push(`${w}: zoom ${v.zoom.toFixed(2)}, text ${v.textPx.toFixed(1)} px, ${partial ? `starts at ${v.left.toFixed(0)},${v.top.toFixed(0)}` : 'all in view'}, F zoom ${all.zoom.toFixed(2)}`);
    await p.close();
  }
  console.log(`ok floor (${secs()}s) - ${seen.join(' | ')}`);

  // part d on this repo: the bar takes two lines at most at 480, and Tab reaches the line at the foot
  {
    const p = await open(480, 800);
    const rows = await p.evaluate(barRows);
    if (rows.rows > 2 || rows.height > 2 * BAR_ROW_PX) await fail(`at 480 the bar takes ${rows.rows} lines and is ${rows.height} px high, two rows are ${2 * BAR_ROW_PX}: ${rows.text}`);
    if (!(await p.locator('[data-legend-button]').count()) || !(await p.locator('[data-legend-words]').textContent())) await fail('at 480 the bar lost the ? or its word');
    if (rows.sideways) await fail('at 480 the bar scrolls sideways');
    await frame(p, 'bar-480-repo', { clip: { x: 0, y: 0, width: 480, height: 140 } });
    await p.locator('[data-state-bar]').click({ position: { x: 2, y: 2 } });
    let reached = false;
    for (let i = 0; i < 60 && !reached; i++) {
      await p.keyboard.press('Tab');
      reached = await p.evaluate(() => document.activeElement?.hasAttribute('data-partial-hint') === true);
    }
    if (!reached) await fail('Tab never reaches the line at the foot');
    const title = await p.locator('[data-partial-hint]').getAttribute('title');
    if (!title) await fail('the line at the foot has no title');
    await p.close();
    console.log(`ok narrow repo (${secs()}s) - at 480 the bar takes ${rows.rows} lines, Tab reaches the line at the foot`);
  }

  // the line goes when the person moves the view, the minimap moves the view (only when its switch is on)
  {
    const p3 = await open(1440, 900);
    if (await p3.locator('[data-legend]').count()) { await p3.locator('[data-legend-button]').click(); await p3.waitForTimeout(500); }
    await p3.mouse.move(700, 400);
    await p3.mouse.down();
    await p3.mouse.move(600, 350, { steps: 5 });
    await p3.mouse.up();
    await p3.waitForTimeout(300);
    if (await p3.locator('[data-partial-hint]').count()) await fail('the line stayed after a pan');
    await p3.close();
  }
  if (!MINIMAP_ON) {
    for (const w of [1440, 700]) {
      const p = await open(w, 900);
      if (await p.locator('.react-flow__minimap').count()) await fail(`the minimap is drawn at ${w} with its switch off`);
      await p.close();
    }
    console.log(`ok line and minimap (${secs()}s) - the line goes on a pan, the minimap switch is off and nothing is drawn at 1440 and 700`);
  } else {
    const p = await open(1440, 900);
    if (await p.locator('[data-legend]').count()) {
      await p.locator('[data-legend-button]').click();
      await p.waitForTimeout(500);
    }
    if (!(await p.locator('[data-partial-hint]').count())) await fail('no line on the repo at 1440');
    const before = await viewOf(p);
    const mm = await rectOf(p, '.react-flow__minimap');
    await p.mouse.click(mm.left + mm.width * 0.8, mm.top + mm.height * 0.8);
    await p.waitForTimeout(500);
    const after = await viewOf(p);
    if (after === before) await fail('a click on the minimap did not move the view');
    if (await p.locator('[data-partial-hint]').count()) await fail('the line stayed after a click on the minimap');
    const p2 = await open(1440, 900);
    if (await p2.locator('[data-legend]').count()) { await p2.locator('[data-legend-button]').click(); await p2.waitForTimeout(500); }
    const m2 = await rectOf(p2, '.react-flow__minimap');
    const v0 = await viewOf(p2);
    await p2.mouse.move(m2.left + m2.width * 0.2, m2.top + m2.height * 0.2);
    await p2.mouse.down();
    await p2.mouse.move(m2.left + m2.width * 0.6, m2.top + m2.height * 0.7, { steps: 6 });
    await p2.mouse.up();
    await p2.waitForTimeout(300);
    if ((await viewOf(p2)) === v0) await fail('a drag on the minimap did not move the view');
    await p.close();
    await p2.close();
    console.log(`ok line and minimap (${secs()}s) - the line goes on a minimap click and on a pan, a click and a drag on the minimap move the view`);
  }
  if (!(await stopServer(rsrv))) await fail('repo server did not stop');

  // 2 the example on a write server
  const work = mkdtempSync(join(tmpdir(), 'ig-readable-example-'));
  works.push(work);
  cpSync(fixture, work, { recursive: true });
  // a canned report: proposals to accept in the concept, and a planned one with no concept
  writeInfer(work, [
    ...Array.from({ length: ACCEPT_RUNS }, (_, i) => row(`inf-a${i}`, `Readable proposal ${i + 1} for the calculator`)),
    row('inf-plan', 'Keeps a helper for later', { planned: true, belongs_under: null, confidence: 'semantic' }),
  ]);
  const srv = await startServer('server-example', work, true);
  const ex = async (w, h) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    watch(p, `example-${w}`);
    await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    return p;
  };
  {
    const p = await ex(1440, 900);
    if (await p.locator('[data-legend]').count()) await fail('the legend opened by itself on a first visit at 1440');
    const words1440 = await p.locator('[data-legend-words]').textContent().catch(() => null);
    if (words1440 !== 'what the marks mean') await fail(`at 1440 the "?" says ${JSON.stringify(words1440)}`);
    // opened by hand, then F fits with its width left free
    await p.locator('[data-legend-button]').click();
    await p.locator('[data-legend]').waitFor({ timeout: 3000 });
    await p.locator('.react-flow__pane').focus().catch(() => {});
    await p.keyboard.press('f');
    await p.waitForTimeout(500);
    const legend = await rectOf(p, '[data-legend]');
    const under = await p.evaluate((l) => [...document.querySelectorAll('.react-flow__node')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > l.left && r.left < l.right && r.bottom > l.top && r.top < l.bottom; }).map((e) => e.getAttribute('data-id')), legend);
    if (under.length) await fail(`the legend covers ${under.join(', ')}`);
    await frame(p, 'example-legend-open');
    const v0 = await viewOf(p);
    await p.locator('[data-legend-button]').click();
    await p.waitForTimeout(500);
    if ((await viewOf(p)) === v0) await fail('closing the legend did not fit again');
    await p.close();
    console.log(`ok legend (${secs()}s) - opened by hand the legend covers no node after F, closing it fits again`);
  }
  {
    const p = await ex(480, 800);
    const words = await p.locator('[data-legend-words]').textContent().catch(() => null);
    if (words !== 'marks') await fail(`at 480 the "?" says ${JSON.stringify(words)}`);
    const title = await p.locator('[data-legend-button]').getAttribute('title');
    if (!/what the marks and keys mean/.test(title ?? '')) await fail(`at 480 the ? has the title ${JSON.stringify(title)}`);
    await p.locator('[data-legend-button]').click();
    await p.locator('[data-legend]').waitFor({ timeout: 3000 });
    await p.locator('[data-legend-button]').click();
    await p.waitForTimeout(300);
    if (await p.locator('[data-legend-words]').count()) await fail('the "?" keeps its words after the legend was opened');
    await p.close();
    console.log(`ok "?" words (${secs()}s) - at 480 the "?" says "${words}" until the legend was opened once`);
  }
  // part b: the bar names the folder and says it is live, the Checks counts. lane 21: the node with no check
  // linked draws no mark, keeps its status on the node, and its panel says "No check linked" with what to do
  {
    const p = await ex(1440, 900);
    const place = await p.evaluate(() => {
      const f = document.querySelector('[data-bar-folder]');
      const live = document.querySelector('[data-bar-live]');
      const node = document.querySelector('.react-flow__node[data-id="intent-has-no-checks"]');
      return { folder: f?.getAttribute('data-bar-folder') ?? null, folderText: f?.textContent ?? '', live: live?.getAttribute('title') ?? null, noChecks: document.querySelector('[data-bar-no-checks]') !== null, verified: document.querySelector('[data-bar-count="verified"]') !== null, mark: node?.querySelector('[data-check-status]')?.getAttribute('data-check-status') ?? null, status: node?.querySelector('[data-node-check-status]')?.getAttribute('data-node-check-status') ?? null };
    });
    if (place.folder !== basename(work) || /[\\/]/.test(place.folderText)) await fail(`the bar names the folder ${JSON.stringify(place)}, want ${basename(work)}`);
    if (!place.live || place.live.length < 10) await fail('no live mark with a title in the bar');
    if (place.noChecks || !place.verified) await fail('the example has linked checks but the bar does not count them');
    if (place.mark !== null) await fail(`the node with no check linked draws a ${place.mark} mark, want none`);
    if (place.status !== 'pending') await fail(`the node with no check linked has status ${JSON.stringify(place.status)} on it, want pending`);
    await p.locator('.react-flow__node[data-id="intent-has-no-checks"]').click();
    const noCheck = p.locator('[data-edit-panel="intent-has-no-checks"] [data-no-check]');
    await noCheck.waitFor({ timeout: 5000 }).catch(() => {});
    const words = { text: ((await noCheck.textContent({ timeout: 1000 }).catch(() => null)) ?? '').trim(), title: await noCheck.getAttribute('title', { timeout: 1000 }).catch(() => null) };
    if (!/^No check linked/.test(words.text) || !/verified_by/.test(words.text)) await fail(`the panel of the node with no check linked says ${JSON.stringify(words.text)}`);
    if (!words.title || !/verified_by/.test(words.title)) await fail(`the panel's no check words have the title ${JSON.stringify(words.title)}`);
    if (await p.locator('[data-edit-panel="intent-has-no-checks"] [data-check-status]').count()) await fail('the panel of the node with no check linked draws a status mark');
    await p.close();
    console.log(`ok bar words (${secs()}s) - folder "${place.folder}", live mark, counts with linked checks, no mark on the unlinked node, its panel says "${words.text}"`);
  }

  // part c: a planned proposal reads 4.5 to 1, every pin is grabbed in 12 px and has a title, the plus says intent,
  // a right-click ends a rename, a title is no field on hover, accept shows a toast and selects the new intent
  {
    const p = await ex(1440, 900);
    if (await p.locator('[data-legend]').count()) { await p.locator('[data-legend-button]').click(); await p.waitForTimeout(400); }
    await p.locator('[data-fold-row="inferred-fold:root"]').click();
    await p.locator('.react-flow__node[data-id="inferred:inf-plan"]').waitFor({ timeout: SHOW_LIMIT_MS });
    await p.waitForTimeout(500);
    const look = await p.evaluate(() => {
      const el = document.querySelector('.react-flow__node[data-id="inferred:inf-plan"]');
      const body = el.querySelector('[data-inferred]');
      const title = el.querySelector('[data-node-title]');
      const words = [...el.querySelectorAll('[data-inferred-word]')].map((w) => ({ text: w.textContent.trim(), title: w.getAttribute('title') ?? '', opacity: Number(getComputedStyle(w).opacity) }));
      return { opacity: Number(getComputedStyle(body).opacity), color: getComputedStyle(title).color, box: getComputedStyle(body).backgroundColor, canvas: getComputedStyle(document.querySelector('.react-flow')).backgroundColor, words };
    });
    const canvas = rgbOf(look.canvas);
    const ratio = contrast(mix(rgbOf(look.color), canvas, look.opacity), mix(rgbOf(look.box), canvas, look.opacity));
    const wordRatio = Math.min(...look.words.map((w) => contrast(mix(rgbOf(look.color), canvas, look.opacity * w.opacity), mix(rgbOf(look.box), canvas, look.opacity * w.opacity))));
    if (ratio < 4.5 || wordRatio < 4.5) await fail(`a planned proposal's text is ${ratio.toFixed(2)} to 1, its words ${wordRatio.toFixed(2)} to 1, want 4.5 or more`);
    if (!(look.opacity < 1)) await fail('a planned proposal is no fainter than the rest');
    if (look.words.some((w) => w.title.length < 20)) await fail(`a proposal tag has no plain title: ${JSON.stringify(look.words)}`);
    let plan = await rectOf(p, '.react-flow__node[data-id="inferred:inf-plan"]');
    // pan it up from the window's foot for the frame, a drag on empty canvas left of the concept
    if (plan.bottom > 700) {
      await p.mouse.move(60, 820);
      await p.mouse.down();
      await p.mouse.move(60, 820 - (plan.top - 300), { steps: 8 });
      await p.mouse.up();
      await p.waitForTimeout(400);
      plan = await rectOf(p, '.react-flow__node[data-id="inferred:inf-plan"]');
    }
    const clipTop = Math.max(0, plan.top - 30);
    await frame(p, 'planned-proposal-close', { clip: { x: Math.max(0, plan.left - 20), y: clipTop, width: Math.min(plan.width + 40, 1440), height: Math.min(Math.max(plan.height + 60, 180), 900 - clipTop) } });
    // the pan for the frame moved the view, F brings the example back whole
    await p.keyboard.press('f');
    await p.waitForTimeout(500);
    // pins: drawn 10 px at zoom 1, grabbed 6 px out from the centre each way, a title on each
    const pins = await p.evaluate(() => {
      const zoom = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
      const out = { zoom, count: 0, untitled: [], small: [], drawn: [] };
      // lane 20: the canvas, not the window, bounds what can be grabbed. beside the dock a pin at the canvas's edge reaches into the dock
      const edge = document.querySelector('.react-flow').getBoundingClientRect().right;
      for (const h of document.querySelectorAll('.react-flow__handle')) {
        const r = h.getBoundingClientRect();
        if (r.right < 0 || r.left > innerWidth || r.top < 40 || r.bottom > innerHeight) continue;
        if (r.right + 6 > edge) continue;
        out.count += 1;
        const id = `${h.closest('.react-flow__node')?.getAttribute('data-id')}:${h.getAttribute('data-handleid')}`;
        if (!h.getAttribute('title')) out.untitled.push(id);
        out.drawn.push(Math.round((r.width / zoom) * 10) / 10);
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        for (const [dx, dy] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
          const hit = document.elementFromPoint(cx + dx, cy + dy)?.closest('.react-flow__handle');
          if (hit !== h) { out.small.push(id); break; }
        }
      }
      return out;
    });
    if (pins.count === 0) await fail('no pin in view to measure');
    if (pins.untitled.length) await fail(`${pins.untitled.length} pins have no title: ${pins.untitled.slice(0, 3).join(', ')}`);
    if (pins.small.length) await fail(`${pins.small.length} pins are not grabbed 6 px from their centre: ${pins.small.slice(0, 3).join(', ')}`);
    if (pins.drawn.some((d) => Math.abs(d - 10) > 0.5)) await fail(`pins are drawn ${[...new Set(pins.drawn)].join(', ')} px, want 10`);
    // the plus says intent on hover, the concept's menu has Add intent
    const concept = '.react-flow__node[data-id="concept-calculator"]';
    await p.mouse.move(5, 300);
    const wordHidden = await p.evaluate((s) => getComputedStyle(document.querySelector(`${s} [data-add-word]`)).display, concept);
    await p.locator(`${concept} [data-node-title]`).hover();
    await p.waitForTimeout(200);
    const wordShown = await p.evaluate((s) => { const w = document.querySelector(`${s} [data-add-word]`); return getComputedStyle(w).display !== 'none' ? w.textContent : null; }, concept);
    if (wordHidden !== 'none' || wordShown !== 'intent') await fail(`the plus word is ${wordHidden} off hover and ${wordShown} on hover`);
    const titleBg = await p.evaluate((s) => getComputedStyle(document.querySelector(`${s} [data-node-title]`)).backgroundColor, concept);
    if (!/rgba\(0, 0, 0, 0\)|transparent/.test(titleBg)) await fail(`a hovered title looks like a field: ${titleBg}`);
    await p.locator(`${concept} [data-node-title]`).click({ button: 'right' });
    await p.locator('[data-context-menu]').waitFor({ timeout: 3000 });
    const items = await p.locator('[data-context-menu] [role="menuitem"]').allTextContents();
    if (!items.some((t) => /Add intent/.test(t))) await fail(`a concept's menu has ${items.join(', ')}`);
    await p.keyboard.press('Escape');
    // a right-click while a title is a field ends the field
    const intent = '.react-flow__node[data-id="intent-adds-numbers"]';
    await p.locator(`${intent} [data-node-title]`).dblclick();
    await p.locator(`${intent} textarea`).waitFor({ timeout: 3000 });
    await p.locator(intent).click({ button: 'right', position: { x: 30, y: 60 } });
    await p.locator('[data-context-menu]').waitFor({ timeout: 3000 });
    if (await p.locator('.react-flow__node textarea').count()) await fail('a right-click left a title in edit mode behind the menu');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    console.log(`ok proposals and pins (${secs()}s) - planned text ${ratio.toFixed(1)} to 1, words ${wordRatio.toFixed(1)} to 1, opacity ${look.opacity}, ${pins.count} pins drawn 10 px and grabbed 6 px out at zoom ${pins.zoom.toFixed(2)}, all titled, plus says "${wordShown}", menu "${items.join(', ')}", right-click ends a rename`);

    // lane 19 replaces "the accepted intent is selected": Enter settles the concept's queue, the next proposal
    // of the concept is selected at once, the view stays, the last one leaves nothing selected and the focus on the concept
    await p.locator('[data-fold-row="concept-calculator"]').click();
    await p.waitForTimeout(800);
    // F fits the whole graph, so the five stand in the window and their drawn order can be read off the page
    await p.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('f');
    await p.waitForTimeout(800);
    const queue = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-a"]')]
      .map((e) => ({ id: e.getAttribute('data-id'), r: e.getBoundingClientRect() }))
      .sort((a, b) => a.r.left - b.r.left || a.r.top - b.r.top).map((x) => x.id));
    if (queue.length !== ACCEPT_RUNS) await fail(`after the unfold ${queue.length} of ${ACCEPT_RUNS} proposals are drawn: ${queue.join(', ')}`);
    await p.locator(`.react-flow__node[data-id="${queue[0]}"]`).click({ position: { x: 30, y: 30 } });
    await p.locator(`[data-inferred-panel="${queue[0].slice('inferred:'.length)}"]`).waitFor({ timeout: SHOW_LIMIT_MS });
    await p.waitForTimeout(600);
    mkdirSync(lane19Dir, { recursive: true });
    const lane19Frame = (name) => p.screenshot({ path: join(lane19Dir, `${name}.jpg`), type: 'jpeg', quality: 85 });
    await lane19Frame('1-before-first-accept');
    const times = [];
    const goneMs = [];
    const moved = [];
    const loads = [];
    const settled = new Set();
    for (let i = 0; i < ACCEPT_RUNS; i++) {
      const pressed = queue.find((id) => !settled.has(id));
      const left = queue.filter((id) => !settled.has(id));
      const at = left.indexOf(pressed);
      const want = left[at + 1] ?? left[at - 1] ?? null;
      const title = `Readable proposal ${Number(pressed.slice(-1)) + 1} for the calculator`;
      const before = await p.evaluate(pageState, pressed);
      if (!before.drawnSelected) await fail(`before accept ${i + 1} ${pressed} is not drawn selected: ${await dumpSelection(p, runDir, `lane19-before-${i + 1}`, pressed)}`);
      await armSelectTimer(p, want);
      const t = Date.now();
      await p.keyboard.press('Enter');
      const ms = await readSelectTimer(p, 5000);
      const dim = await p.evaluate(pageState, pressed);
      await p.waitForTimeout(60);
      const early = await p.evaluate(pageState, want);
      if (ms < 0) await fail(`after accept ${i + 1} of ${pressed} the selection is not ${want ?? 'empty'}: ${await dumpSelection(p, runDir, `lane19-accept-${i + 1}`, want)}`);
      if (dim.inPage && !dim.settling) await fail(`the accepted ${pressed} is not dimmed while it waits for the update`);
      times.push(Math.round(ms));
      settled.add(pressed);
      const file = join(work, 'spec', 'intents', `${slug(title)}.md`);
      await p.waitForFunction((id) => !document.querySelector(`.react-flow__node[data-id="${id}"]`), pressed, { timeout: 30000 });
      goneMs.push(Date.now() - t);
      if (!existsSync(file)) await fail(`accept did not write ${basename(file)}`);
      await p.waitForTimeout(900);
      const after = await p.evaluate(pageState, want);
      const toast = await p.evaluate(() => ({ text: document.querySelector('[data-notice]')?.textContent ?? '', undo: document.querySelector('[data-notice-undo]') !== null }));
      if (!/Accepted/.test(toast.text) || !toast.text.includes(`${slug(title)}.md`) || !toast.undo) await fail(`after accept the toast says ${JSON.stringify(toast.text)}, undo ${toast.undo}`);
      const sel = after.selected.join(' ');
      if (sel !== (want ?? '')) await fail(`after accept ${i + 1} and the update the store holds [${sel}], want ${want ?? 'none'}: ${await dumpSelection(p, runDir, `lane19-update-${i + 1}`, want)}`);
      if (want === null && after.focus !== 'concept-calculator') await fail(`with the queue empty the focus is on ${after.focus}, want concept-calculator`);
      if (want !== null && after.focus !== want) await fail(`after accept ${i + 1} the focus is on ${after.focus}, want ${want}. right after the press it was on ${early.focus}`);
      const why = viewProblem(before, after, want);
      if (why) await fail(`after accept ${i + 1}: ${why}`);
      if (want !== null && after.node && before.node) moved.push(Math.round(Math.hypot(after.node.left - before.node.left, after.node.top - before.node.top)));
      loads.push(cpuLoad());
      if (i === 0) { await frame(p, 'accept-toast'); await lane19Frame('2-after-first-accept'); }
      if (i === 2) await lane19Frame('3-after-third-accept');
      if (i === ACCEPT_RUNS - 1) await lane19Frame('4-after-last-accept');
    }
    if (Math.max(...goneMs) >= ACCEPT_LIMIT_MS) await fail(`press to the accepted proposal gone took ${goneMs.join(', ')} ms on the example, want under ${ACCEPT_LIMIT_MS}`);
    const worst = Math.max(...times);
    console.log(`ok accept (${secs()}s) - Enter settled ${ACCEPT_RUNS} in drawn order, each time the next one selected and focused, the last left the focus on the concept, the toast names the file with Undo, the view stayed`);
    console.log(`  press to next drawn selected ms ${times.join(', ')}, median ${median(times)}, worst ${worst}, target 100 ${worst <= 100 ? 'met' : 'not met'}, cpu ${loads.map((l) => (l === null ? '?' : `${l}%`)).join(' ')}`);
    console.log(`  press to accepted node gone ms ${goneMs.join(', ')} (measured only, bound ${ACCEPT_LIMIT_MS})`);
    console.log(`  the newly selected stood ${moved.join(', ')} px from where the accepted one stood on screen`);

    // clicks at one spot: five more proposals, Accept stands at the same screen place for each (step 13 at 1440), five clicks 1.5 s apart settle them
    writeInfer(work, QUEUE_B, 2);
    // the bar counts every open proposal, the concept's row may be outside the window and not drawn
    await p.waitForFunction(() => Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count')) === 6, null, { timeout: SHOW_LIMIT_MS }).catch(async () => fail(`the second report did not show: the bar counts ${await p.evaluate(() => document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count'))}, want 6`));
    await p.waitForTimeout(600);
    // step 13 at 480: the sheet, the count in the bar picks each proposal in turn
    const boxes480 = [];
    {
      const q = await ex(480, 800);
      const seen = [];
      for (let k = 0; k < 10 && seen.length < 6; k++) {
        await q.locator('[data-inferred-count] button').click();
        await q.locator('[data-inferred-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
        await q.waitForTimeout(500);
        const shown = await q.evaluate(() => document.querySelector('[data-inferred-panel]')?.getAttribute('data-inferred-panel') ?? null);
        if (shown && !seen.includes(shown)) { seen.push(shown); boxes480.push(await panelButtons(q)); }
      }
      if (seen.length < 5) await fail(`at 480 the count picked ${seen.length} proposals, want 5 or more`);
      await q.close();
    }
    const off480 = buttonsOff(boxes480);
    if (off480 > 1) await fail(`at 480 the panel's buttons moved ${off480} px across ${boxes480.length} proposals, want 1 at most`);
    console.log(`ok one place at 480 (${secs()}s) - Accept, Edit title and Dismiss stood within ${off480} px across ${boxes480.length} proposals in the sheet`);
    const firstB = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-b"]')].map((e) => ({ id: e.getAttribute('data-id'), r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left || a.r.top - b.r.top)[0]?.id ?? null);
    if (!firstB) await fail('no proposal of the second report is drawn');
    await p.locator(`.react-flow__node[data-id="${firstB}"]`).click({ position: { x: 30, y: 30 } });
    await p.locator('[data-inferred-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
    await p.waitForTimeout(600);
    const spot = await rectOf(p, '[data-inferred-accept]');
    const boxes1440 = [];
    const clicked = [];
    for (let i = 0; i < 5; i++) {
      const shown = await p.evaluate(() => document.querySelector('[data-inferred-panel]')?.getAttribute('data-inferred-panel') ?? null);
      if (!shown || !shown.startsWith('inf-b') || clicked.includes(shown)) await fail(`before click ${i + 1} the panel shows ${shown}: ${await dumpSelection(p, runDir, `lane19-click-${i + 1}`, shown ? `inferred:${shown}` : null)}`);
      boxes1440.push(await panelButtons(p));
      clicked.push(shown);
      await p.mouse.click(spot.left + spot.width / 2, spot.top + spot.height / 2);
      await p.waitForTimeout(1500);
    }
    const filesB = QUEUE_B.filter((r) => r.id.startsWith('inf-b')).filter((r) => existsSync(join(work, 'spec', 'intents', `${slug(r.title)}.md`))).length;
    if (filesB !== 5) await fail(`five clicks at one spot wrote ${filesB} of 5 intents`);
    const off1440 = buttonsOff(boxes1440);
    if (off1440 > 1) await fail(`at 1440 the panel's buttons moved ${off1440} px across 5 proposals, want 1 at most`);
    await p.close();
    console.log(`ok one spot (${secs()}s) - five clicks at ${Math.round(spot.left)}, ${Math.round(spot.top)} 1.5 s apart accepted ${clicked.join(', ')}, the buttons stood within ${off1440} px across the 5 at 1440`);
  }

  // step 14: the sheet at 480 with long and short text, the buttons stand at one screen spot and five clicks there accept five
  {
    writeInfer(work, QUEUE_C, 3);
    const q = await ex(480, 800);
    await q.waitForFunction(() => Number(document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count')) === 8, null, { timeout: SHOW_LIMIT_MS }).catch(async () => fail(`the sheet's report did not show: the bar counts ${await q.evaluate(() => document.querySelector('[data-inferred-count]')?.getAttribute('data-inferred-count'))}, want 8`));
    const info = () => q.evaluate(() => {
      const panel = document.querySelector('[data-inferred-panel]');
      const r = (el) => { const b = el?.getBoundingClientRect(); return b ? [Math.round(b.left * 10) / 10, Math.round(b.top * 10) / 10, Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10] : null; };
      return { id: panel?.getAttribute('data-inferred-panel') ?? null, sheet: r(panel), header: r(panel?.firstElementChild), scroll: panel?.scrollTop ?? null, scrollH: panel?.scrollHeight ?? null, titleLen: document.querySelector('[data-inferred-title]')?.textContent?.length ?? 0, bodyLen: document.querySelector('[data-inferred-body]')?.textContent?.length ?? 0 };
    });
    const boxesC = [];
    const dump = [];
    await q.locator('[data-inferred-count] button').click();
    await q.locator('[data-inferred-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
    await q.waitForTimeout(600);
    const seenC = [];
    for (let k = 0; k < 14 && seenC.length < 8; k++) {
      const i = await info();
      if (i.id && !seenC.includes(i.id)) { seenC.push(i.id); boxesC.push(await panelButtons(q)); dump.push(JSON.stringify({ ...i, buttons: boxesC[boxesC.length - 1] })); }
      await q.locator('[data-inferred-count] button').click();
      await q.waitForTimeout(500);
    }
    const offC = buttonsOff(boxesC);
    if (seenC.length < 8 || offC > 1) await fail(`at 480 with long and short text the sheet's buttons moved ${offC} px across ${seenC.length} proposals, want 1 at most:\n${dump.join('\n')}`);
    // five clicks at the spot of the first proposal's Accept
    const filesBefore = readdirSync(join(work, 'spec', 'intents')).length;
    const spotC = await rectOf(q, '[data-inferred-accept]');
    const acceptedC = [];
    for (let i = 0; i < SHEET_PICKS; i++) {
      acceptedC.push((await info()).id);
      await q.mouse.click(spotC.left + spotC.width / 2, spotC.top + spotC.height / 2);
      await q.waitForTimeout(1500);
      dump.push(`after click ${i + 1}: ${JSON.stringify(await q.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const n = document.querySelector('[data-notice]')?.getBoundingClientRect(); return { top: e ? `${e.tagName} ${[...e.attributes].map((a) => a.name).join(' ').slice(0, 60)}` : null, notice: n ? [n.left, n.top, n.width, n.height] : null }; }, [spotC.left + spotC.width / 2, spotC.top + spotC.height / 2]))}`);
    }
    const filesC = readdirSync(join(work, 'spec', 'intents')).length - filesBefore;
    if (filesC !== SHEET_PICKS) await fail(`at 480 five clicks at one spot wrote ${filesC} of ${SHEET_PICKS} intents, the panel showed ${acceptedC.join(', ')}:\n${dump.join('\n')}`);
    await q.close();
    console.log(`ok sheet one spot (${secs()}s) - at 480 the buttons stood within ${offC} px across ${seenC.length} proposals of 29 to 87 characters, five clicks at ${Math.round(spotC.left)}, ${Math.round(spotC.top)} accepted ${acceptedC.join(', ')}`);
  }

  // part d on the example: under 600 px the panel is a sheet at the foot, the selected node above it, the bar two lines
  {
    const p = await ex(480, 800);
    const rows = await p.evaluate(barRows);
    if (rows.rows > 2 || rows.height > 2 * BAR_ROW_PX) await fail(`at 480 the example's bar takes ${rows.rows} lines and is ${rows.height} px high, two rows are ${2 * BAR_ROW_PX}`);
    if (!(await p.locator('[data-legend-button]').count()) || !(await p.locator('[data-legend-words]').textContent())) await fail('at 480 the example bar lost the ? or its word');
    await frame(p, 'bar-480-example', { clip: { x: 0, y: 0, width: 480, height: 140 } });
    const target = '.react-flow__node[data-id="intent-has-no-checks"]';
    await p.locator(target).click({ position: { x: 30, y: 20 } });
    await p.locator('[data-edit-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
    await p.waitForTimeout(900);
    const sheet = await p.evaluate((sel) => {
      const panel = document.querySelector('[data-edit-panel]');
      const pr = panel.getBoundingClientRect();
      const c = document.querySelector('.react-flow').getBoundingClientRect();
      const n = document.querySelector(sel)?.getBoundingClientRect();
      const save = panel.querySelector('[data-edit-save]')?.getBoundingClientRect();
      return { sheet: panel.getAttribute('data-sheet'), top: pr.top, bottom: pr.bottom, left: pr.left, right: pr.right, height: pr.height, cTop: c.top, cBottom: c.bottom, cHeight: c.height, node: n ? { top: n.top, bottom: n.bottom, left: n.left, right: n.right } : null, win: innerWidth, saveBottom: save ? save.bottom : null, scrolled: panel.scrollTop };
    }, target);
    // the save row is reachable without scrolling the sheet
    if (sheet.saveBottom === null || sheet.saveBottom > sheet.bottom || sheet.scrolled !== 0) await fail(`at 480 the sheet's Save is cut off: save bottom ${sheet.saveBottom}, sheet bottom ${Math.round(sheet.bottom)}, scrolled ${sheet.scrolled}`);
    if (sheet.sheet !== 'true') await fail('at 480 the panel is not a sheet');
    if (sheet.height > sheet.cHeight / 2 + 1) await fail(`the sheet is ${Math.round(sheet.height)} px of a ${Math.round(sheet.cHeight)} px canvas, more than half`);
    if (sheet.bottom > sheet.cBottom + 1 || sheet.left < 0 || sheet.right > sheet.win) await fail(`the sheet is not at the foot: ${JSON.stringify(sheet)}`);
    if (!sheet.node || sheet.node.bottom > sheet.top || sheet.node.top < sheet.cTop) await fail(`the selected node is not above the sheet: ${JSON.stringify(sheet)}`);
    await frame(p, 'sheet-480');
    await p.close();
    console.log(`ok sheet (${secs()}s) - at 480 the panel is a sheet of ${Math.round(sheet.height)} px under a ${Math.round(sheet.cHeight)} px canvas, the selected node sits above it, Save shows ${Math.round(sheet.bottom - sheet.saveBottom)} px above its foot, the bar takes ${rows.rows} lines`);
  }
  if (!(await stopServer(srv))) await fail('example server did not stop');
  {
    // a copy with no verified_by anywhere: the Checks group says so in words
    const bare = mkdtempSync(join(tmpdir(), 'ig-readable-bare-'));
    works.push(bare);
    cpSync(fixture, bare, { recursive: true });
    for (const kind of ['intents', 'constraints', 'concepts']) {
      const dir = join(bare, 'spec', kind);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir)) {
        const file = join(dir, f);
        writeFileSync(file, readFileSync(file, 'utf8').replace(/verified_by:\r?\n(?:\s+- .*\r?\n)*/g, ''));
      }
    }
    const bsrv = await startServer('server-bare', bare, false);
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(p, 'bare');
    await p.goto(bsrv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
    await p.waitForTimeout(600);
    const words = await p.evaluate(() => ({ text: document.querySelector('[data-bar-no-checks]')?.textContent ?? null, title: document.querySelector('[data-bar-group="checks"]')?.getAttribute('title') ?? '', counts: document.querySelectorAll('[data-bar-group="checks"] [data-bar-count]').length }));
    if (words.text !== 'no checks linked yet' || words.counts !== 0) await fail(`with no verified_by the Checks group shows ${JSON.stringify(words)}`);
    if (!/verified_by/.test(words.title)) await fail(`the Checks group's title does not say how to link one: ${words.title}`);
    await frame(p, 'bar-no-checks');
    await p.close();
    if (!(await stopServer(bsrv))) await fail('bare server did not stop');
    console.log(`ok no checks (${secs()}s) - with no verified_by the Checks group reads "${words.text}", its title says how to link one`);
  }

  await acceptPlaces(browser, watch);

  // --timings: accept five proposals on a write copy of this repo and print click to drawn, for the lane note. not a gate.
  if (args.includes('--timings')) {
    const twork = mkdtempSync(join(tmpdir(), 'ig-readable-timing-'));
    works.push(twork);
    cpSync(root, twork, { recursive: true, filter: (src) => !skip.has(basename(src)) });
    mkdirSync(join(twork, '.runs', 'infer', 'run-real'), { recursive: true });
    cpSync(reportPath, join(twork, '.runs', 'infer', 'run-real', 'report.json'));
    writeFileSync(join(twork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
    const tsrv = await startServer('server-timing', twork, true);
    const tg = await (await fetch(new URL('graph.json', tsrv.url))).json();
    const titles = new Map(tg.nodes.filter((n) => n.inferred).map((n) => [n.id, n.title]));
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(p, 'timing');
    await p.goto(tsrv.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    if (await p.locator('[data-legend]').count()) { await p.locator('[data-legend-button]').click(); await p.waitForTimeout(400); }
    const runs = [];
    for (let i = 0; i < ACCEPT_RUNS; i++) {
      await p.keyboard.press('Escape');
      await p.locator('[data-inferred-count] button').click();
      await p.locator('[data-inferred-panel]').waitFor({ timeout: SHOW_LIMIT_MS });
      await p.waitForTimeout(800);
      const pid = await p.evaluate(() => document.querySelector('[data-inferred-panel]')?.getAttribute('data-inferred-panel'));
      const title = titles.get(`inferred:${pid}`);
      const a = await acceptTimed(p, twork, pid, title);
      runs.push(a.ms);
    }
    await p.close();
    if (!(await stopServer(tsrv))) await fail('timing server did not stop');
    console.log(`ok timings (${secs()}s) - accept on a copy of this repo, click to drawn: ${runs.join(', ')} ms`);
  }

  if (errors.length) await fail(`${errors.length} console error(s): ${errors[0].slice(0, 160)}`);
  await finish(true, `floor, start corner, F twice, line, minimap, legend on this repo and the example, frames in ${relative(root, runDir).split('\\').join('/')}${wantFrames ? ' and .runs/frames-lane17' : ''}`);
} catch (e) {
  await fail(`crashed: ${String((e && e.message) || e).split('\n')[0]}`);
}

// lane 23: places that stay put through an accept. the sheet's eight proposals, five accepts by Enter at 1440 by 900.
// on each: the view and the zoom equal, the concept as wide, no box changes column, and a box that moved went straight
// down from where the new intent landed or below it. then an undo gives every place of the fourth accept back, and a
// reload gives the same places as live.
async function acceptPlaces(browser, watch) {
  const work = mkdtempSync(join(tmpdir(), 'ig-readable-places-'));
  works.push(work);
  cpSync(fixture, work, { recursive: true });
  writeInfer(work, QUEUE_C);
  const srv = await startServer('server-places', work, true);
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(p, 'places');
  await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
  await p.waitForTimeout(800);
  // runs in the page: every drawn node's flow box, from its transform, and the view
  const read = () => p.evaluate(() => ({
    view: getComputedStyle(document.querySelector('.react-flow__viewport')).transform,
    boxes: [...document.querySelectorAll('.react-flow__node')].map((e) => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(e.style.transform); return { id: e.getAttribute('data-id'), x: m ? Number(m[1]) : NaN, y: m ? Number(m[2]) : NaN, w: e.offsetWidth, h: e.offsetHeight }; }),
  }));
  const proposals = () => p.evaluate(() => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length);
  // the row is drawn once the page has laid out, then it opens unless it already is
  const openRow = async () => {
    await p.locator('[data-fold-row="concept-calculator"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    // the row says whether it is open, its proposals may stand below the window and not be drawn
    const row = '[data-fold-row="concept-calculator"]';
    if ((await p.locator(row).getAttribute('aria-expanded')) === 'true') return;
    await p.locator(row).click();
    await p.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-expanded') === 'true', row, { timeout: 30000 }).catch(async () => fail('places: the row of the concept did not open'));
    await p.waitForTimeout(800);
  };
  // boxes in both reads that stand more than 1 px apart
  const differ = (a, b) => { const was = new Map(a.boxes.map((x) => [x.id, x])); return b.boxes.filter((x) => { const o = was.get(x.id); return o && (Math.abs(o.x - x.x) > 1 || Math.abs(o.y - x.y) > 1); }); };
  const width = (r) => r.boxes.find((x) => x.id === 'concept-calculator')?.w ?? null;
  await openRow();
  await p.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await p.keyboard.press('f');
  await p.waitForTimeout(800);
  const queue = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id^="inferred:inf-c"]')].map((e) => ({ id: e.getAttribute('data-id'), r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left || a.r.top - b.r.top).map((x) => x.id));
  if (queue.length !== QUEUE_C.length) await fail(`places: ${queue.length} of ${QUEUE_C.length} proposals are drawn after the unfold`);
  await p.locator(`.react-flow__node[data-id="${queue[0]}"]`).click({ position: { x: 30, y: 30 } });
  await p.waitForTimeout(1200);
  const reads = [await read()];
  await frame(p, 'places-0-before');
  const moves = [];
  for (let k = 1; k <= ACCEPT_RUNS; k++) {
    const before = reads[reads.length - 1];
    const count = await proposals();
    await p.keyboard.press('Enter');
    await p.waitForFunction((c) => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length < c, count, { timeout: 30000 }).catch(async () => fail(`places: accept ${k} did not take a proposal away`));
    await p.waitForTimeout(1500);
    const after = await read();
    reads.push(after);
    const was = new Set(before.boxes.map((x) => x.id));
    const added = after.boxes.filter((x) => !was.has(x.id) && x.id.startsWith('intent-'));
    if (added.length !== 1) await fail(`places: accept ${k} drew ${added.length} new intents: ${added.map((x) => x.id).join(', ')}`);
    const fresh = added[0];
    const moved = differ(before, after);
    const old = new Map(before.boxes.map((x) => [x.id, x]));
    const sideways = moved.filter((x) => Math.abs(x.x - old.get(x.id).x) > 1);
    const wrong = moved.filter((x) => x.y < old.get(x.id).y || old.get(x.id).y < fresh.y - 1);
    moves.push(`${moved.length} (${moved.map((x) => Math.round(x.y - old.get(x.id).y)).join(' ')})`);
    if (after.view !== before.view) await fail(`places: accept ${k} moved the view from ${before.view} to ${after.view}`);
    if (width(after) !== width(before)) await fail(`places: accept ${k} made the concept ${width(after)} px wide, it was ${width(before)}`);
    if (sideways.length) await fail(`places: accept ${k} moved ${sideways.length} boxes sideways: ${sideways.map((x) => `${x.id} ${old.get(x.id).x} to ${x.x}`).join(', ')}`);
    if (wrong.length) await fail(`places: accept ${k} put the new intent at y ${fresh.y} and moved boxes the rule keeps: ${wrong.map((x) => `${x.id} ${old.get(x.id).y} to ${x.y}`).join(', ')}`);
    if ([2, 4, 5].includes(k)) await frame(p, `places-${k}`);
  }
  // an undo of the last accept: every box back where it stood after the fourth
  await p.locator('[data-notice-undo]').click();
  await p.waitForFunction((c) => document.querySelectorAll('.react-flow__node[data-id^="inferred:"]').length > c, QUEUE_C.length - ACCEPT_RUNS, { timeout: 30000 }).catch(async () => fail('places: the undo did not bring the proposal back'));
  await p.waitForTimeout(1500);
  const undone = await read();
  const notBack = differ(reads[ACCEPT_RUNS - 1], undone);
  if (notBack.length) await fail(`places: after the undo ${notBack.length} boxes stand apart from the fourth accept: ${notBack.map((x) => x.id).join(', ')}`);
  // a reload with the same intents: the same places as live
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
  await p.waitForTimeout(800);
  await openRow();
  // F so every box is drawn, a box outside the window is not (onlyRenderVisibleElements)
  await p.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await p.keyboard.press('f');
  await p.waitForTimeout(800);
  const fresh = await read();
  const off = differ(undone, fresh);
  const both = fresh.boxes.filter((x) => undone.boxes.some((y) => y.id === x.id)).length;
  if (both !== undone.boxes.length) await fail(`places: after a reload ${both} of the ${undone.boxes.length} live boxes are drawn`);
  if (off.length) await fail(`places: after a reload ${off.length} of ${both} boxes differ from live: ${off.map((x) => x.id).join(', ')}`);
  await p.close();
  if (!(await stopServer(srv))) await fail('places server did not stop');
  console.log(`ok places (${secs()}s) - five accepts of the sheet's eight proposals: the view and the concept's width stayed, no box changed column, boxes moved per accept ${moves.join(', ')} px, all down from the new intent. the undo put ${undone.boxes.length} boxes back at 0 px, a reload matched ${both} boxes`);
}
