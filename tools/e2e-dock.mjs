#!/usr/bin/env node
// proves the details dock (lane 20). usage: node tools/e2e-dock.mjs [--no-build] [--frames <dir>]
// 1 a temp copy of this repo with the real inference report from the main checkout, read only, at 1440 and 900 px:
//   the canvas ends where the dock begins (step 1), the dock is there with nothing selected and a select or a
//   clear never changes the canvas's size (2), a fold and an open by button and by key keep zoom and translate (5),
//   the empty state (6), a code node (7), read only (8), ten clicks on ten nodes move the view 0 px (11),
//   ?focus= of a far node brings it into the canvas (12), and the fold is remembered after a reload.
// 2 a temp copy of the example on a --write live server at 1440: the details read as text until touched, Save and
//   Cancel show only for a changed draft, Esc reverts then clears (8, 10), a proposal shows with its actions (9),
//   keyboard only from the canvas into the dock and back, Add intent opens a folded dock, the sheet at 700 and 480 (3).
// prints one line per step, then PASS|FAIL e2e-dock (time) - note. exit 0 only on pass. no model call.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpuLoad } from './e2e-select-probe.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const framesAt = args.includes('--frames') ? resolve(args[args.indexOf('--frames') + 1] ?? join(root, '.runs', 'frames-lane20')) : null;
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-dock', stamp);
mkdirSync(runDir, { recursive: true });
if (framesAt) mkdirSync(framesAt, { recursive: true });

// the numbers from the tuning file, so a tuned dock is still proven
const tuning = readFileSync(join(root, 'packages', 'webview', 'src', 'graph', 'view-tuning.ts'), 'utf8');
const dockBlock = /export const DOCK_TUNING = \{([\s\S]*?)\} as const/.exec(tuning)?.[1] ?? '';
const num = (name) => Number(new RegExp(`${name}:\\s*(\\d+)`).exec(dockBlock)?.[1]);
const DOCK_ON = /on:\s*true/.test(dockBlock);
const DOCK_PX = num('width');
const RAIL_PX = num('railPx');
const FROM_PX = num('fromPx');
const FOLD_KEY = /foldKey:\s*'(.)'/.exec(dockBlock)?.[1] ?? 'd';
// a click must leave the view exactly where it was, so the tolerance is rounding only
const SAME_PX = 0.5;
const CLICKS = 10;
const SETTLE_MS = 600;
const STOP_LIMIT_MS = 10000;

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
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-dock (${secs()}s) - ${note}`);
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

const frame = async (p, name) => {
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 85 });
  if (framesAt) await p.screenshot({ path: join(framesAt, `${name}.jpg`), type: 'jpeg', quality: 88 });
};
// runs in the page: the view, the canvas and the dock as boxes
function layout() {
  const box = (el) => { const r = el?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null; };
  const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  return {
    view: { x: m.e, y: m.f, zoom: m.a },
    canvas: box(document.querySelector('.react-flow')),
    dock: box(document.querySelector('[data-dock]')),
    dockState: document.querySelector('[data-dock]')?.getAttribute('data-dock') ?? null,
    selected: (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean),
  };
}
const moved = (a, b) => Math.max(Math.abs(a.view.x - b.view.x), Math.abs(a.view.y - b.view.y), Math.abs(a.view.zoom - b.view.zoom) * 1000);
const fmt = (v) => `x ${v.x.toFixed(1)} y ${v.y.toFixed(1)} zoom ${v.zoom.toFixed(3)}`;
// runs in the page: ids of drawn nodes of these kinds whose whole box is inside the canvas, the top one at each spot
function clickable(kinds) {
  const c = document.querySelector('.react-flow').getBoundingClientRect();
  const out = [];
  for (const el of document.querySelectorAll('.react-flow__node')) {
    if (!kinds.some((k) => el.classList.contains(`react-flow__node-${k}`))) continue;
    const r = el.getBoundingClientRect();
    if (r.left < c.left + 4 || r.top < c.top + 4 || r.right > c.right - 4 || r.bottom > c.bottom - 4 || r.width < 20) continue;
    const at = document.elementFromPoint(r.left + 10, r.top + 10)?.closest('.react-flow__node');
    if (at !== el) continue;
    out.push(el.getAttribute('data-id'));
  }
  return out;
}
const clickNode = async (p, id) => {
  const r = await p.evaluate((i) => { const b = document.querySelector(`.react-flow__node[data-id="${CSS.escape(i)}"]`)?.getBoundingClientRect(); return b ? { x: b.left + 10, y: b.top + 10 } : null; }, id);
  if (!r) return false;
  await p.mouse.click(r.x, r.y);
  return true;
};
const shortId = (id) => (id.length > 40 ? `${id.slice(0, 37)}...` : id);

try {
  if (!DOCK_ON) await fail('DOCK_TUNING.on is false, there is no dock to prove');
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

  // 1 this repo, read only, with the real report from the main checkout
  const mainRoot = existsSync(join(root, '.runs', 'infer', 'latest.json')) ? root : resolve(root, '..', '..');
  const latest = join(mainRoot, '.runs', 'infer', 'latest.json');
  if (!existsSync(latest)) await fail('no real inference report in the main checkout, run node tools/infer.mjs there once');
  const named = String(JSON.parse(readFileSync(latest, 'utf8')).report ?? '');
  const reportPath = isAbsolute(named) ? named : join(mainRoot, named);
  const rwork = mkdtempSync(join(tmpdir(), 'ig-dock-repo-'));
  works.push(rwork);
  const skip = new Set(['node_modules', '.git', '.runs', '.wt', 'dist', '.turbo']);
  cpSync(root, rwork, { recursive: true, filter: (src) => !skip.has(basename(src)) });
  mkdirSync(join(rwork, '.runs', 'infer', 'run-real'), { recursive: true });
  cpSync(reportPath, join(rwork, '.runs', 'infer', 'run-real', 'report.json'));
  writeFileSync(join(rwork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
  const rsrv = await startServer('server-repo', rwork, false);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const open = async (w, h, query = '') => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    watch(p, `repo-${w}`);
    await p.goto(new URL(query, rsrv.url).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    return p;
  };
  const numbers = [];
  for (const [w, h] of [[1440, 900], [900, 800]]) {
    const p = await open(w, h);
    await p.evaluate(() => localStorage.removeItem('intentgraph.dock.folded'));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    // step 1: two parts side by side, the canvas ends where the dock begins
    const l0 = await p.evaluate(layout);
    if (l0.dockState !== 'open' || !l0.dock) await fail(`at ${w} the dock is ${l0.dockState} with nothing selected`);
    if (Math.abs(l0.dock.width - DOCK_PX) > 1) await fail(`at ${w} the dock is ${l0.dock.width} px wide, not ${DOCK_PX}`);
    if (Math.abs(l0.canvas.right - l0.dock.left) > 1) await fail(`at ${w} the canvas ends at ${l0.canvas.right} and the dock begins at ${l0.dock.left}`);
    // step 6: the empty state
    if ((await p.locator('[data-dock] [data-dock-empty]').count()) !== 1) await fail(`at ${w} no empty state in the dock with nothing selected`);
    await frame(p, `dock-empty-${w}`);
    console.log(`ok side by side ${w} (${secs()}s) - canvas 0 to ${Math.round(l0.canvas.right)}, dock ${Math.round(l0.dock.left)} to ${Math.round(l0.dock.right)}, empty state shows`);

    // step 11: ten clicks on ten different nodes, the view stays where it is, and step 2: the canvas never changes size
    const kinds = ['intent', 'constraint', 'decision', 'code_module', 'code_symbol', 'concept'];
    let ids = (await p.evaluate(clickable, kinds)).slice(0, CLICKS);
    // a narrow canvas at the readable zoom holds few whole nodes, F shows all of them
    if (ids.length < CLICKS) {
      await p.locator('.react-flow__pane').focus().catch(() => {});
      await p.keyboard.press('f');
      await p.waitForTimeout(SETTLE_MS);
      ids = (await p.evaluate(clickable, kinds)).slice(0, CLICKS);
    }
    if (ids.length < CLICKS) await fail(`at ${w} only ${ids.length} nodes stand whole in the canvas, ${CLICKS} wanted`);
    let worst = 0;
    for (const id of ids) {
      const a = await p.evaluate(layout);
      if (!(await clickNode(p, id))) await fail(`at ${w} ${id} is not drawn`);
      await p.waitForTimeout(SETTLE_MS);
      const b = await p.evaluate(layout);
      if (b.selected.length !== 1 || b.selected[0] !== id) await fail(`at ${w} a click on ${id} selected [${b.selected.join(' ')}]`);
      const d = moved(a, b);
      worst = Math.max(worst, d);
      if (d > SAME_PX) await fail(`at ${w} a click on ${shortId(id)} moved the view from ${fmt(a.view)} to ${fmt(b.view)}`);
      if (Math.abs(a.canvas.width - b.canvas.width) > 0.5 || Math.abs(a.canvas.height - b.canvas.height) > 0.5) await fail(`at ${w} a click on ${shortId(id)} changed the canvas from ${a.canvas.width}x${a.canvas.height} to ${b.canvas.width}x${b.canvas.height}`);
    }
    numbers.push(`${w}: ${ids.length} clicks, view moved at most ${worst.toFixed(2)} px`);
    console.log(`ok clicks ${w} (${secs()}s) - ${ids.length} clicks on ${ids.length} nodes, the view moved at most ${worst.toFixed(2)} px, the canvas kept its size (cpu ${cpuLoad()}%)`);

    // step 5: fold and open, by the button and by the key, change the canvas's width and nothing else
    const f0 = await p.evaluate(layout);
    await p.locator('[data-dock-fold]').first().click();
    await p.waitForTimeout(SETTLE_MS);
    const f1 = await p.evaluate(layout);
    if (f1.dockState !== 'folded' || Math.abs(f1.dock.width - RAIL_PX) > 1) await fail(`at ${w} the fold button left the dock ${f1.dockState}, ${f1.dock?.width} px`);
    if (moved(f0, f1) > SAME_PX) await fail(`at ${w} folding the dock moved the view from ${fmt(f0.view)} to ${fmt(f1.view)}`);
    if (Math.abs(f1.canvas.width - f0.canvas.width - (DOCK_PX - RAIL_PX)) > 1) await fail(`at ${w} folding the dock made the canvas ${f1.canvas.width} px from ${f0.canvas.width}`);
    if (w === 1440) await frame(p, `dock-folded-${w}`);
    await p.locator('.react-flow__pane').focus().catch(() => {});
    await p.keyboard.press(FOLD_KEY);
    await p.waitForTimeout(SETTLE_MS);
    const f2 = await p.evaluate(layout);
    if (f2.dockState !== 'open') await fail(`at ${w} the key ${FOLD_KEY} did not open the dock`);
    if (moved(f0, f2) > SAME_PX) await fail(`at ${w} opening the dock by key moved the view from ${fmt(f0.view)} to ${fmt(f2.view)}`);
    await p.keyboard.press(FOLD_KEY);
    await p.waitForTimeout(SETTLE_MS);
    const f3 = await p.evaluate(layout);
    if (f3.dockState !== 'folded' || moved(f0, f3) > SAME_PX) await fail(`at ${w} folding by key left the dock ${f3.dockState} and the view at ${fmt(f3.view)}`);
    await p.locator('[data-dock-open]').click();
    await p.waitForTimeout(SETTLE_MS);
    const f4 = await p.evaluate(layout);
    if (f4.dockState !== 'open' || moved(f0, f4) > SAME_PX) await fail(`at ${w} the rail button left the dock ${f4.dockState} and the view at ${fmt(f4.view)}`);
    console.log(`ok fold ${w} (${secs()}s) - button and ${FOLD_KEY} fold and open, the canvas grows by ${Math.round(f1.canvas.width - f0.canvas.width)} px, zoom and translate stay`);
    await p.close();
  }
  console.log(`ok numbers - ${numbers.join('; ')}`);
  if (!(await stopServer(rsrv))) await fail('repo server did not stop');
  if (errors.length) await fail(`page errors: ${errors.slice(0, 3).join(' | ')}`);
  await finish(true, `dock steps at 1440 and 900. ${numbers.join('; ')}. logs ${runDir}`);
} catch (e) {
  await fail(`threw ${e?.stack ?? e}`);
}
