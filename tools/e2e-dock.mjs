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
// --pair <label>: only the same click at 1440 on the example, before and after, for frames side by side with the switch on and off
const pairLabel = args.includes('--pair') ? args[args.indexOf('--pair') + 1] : null;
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
  if (!DOCK_ON && !pairLabel) await fail('DOCK_TUNING.on is false, there is no dock to prove');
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

  if (pairLabel) {
    const work = mkdtempSync(join(tmpdir(), 'ig-dock-pair-'));
    works.push(work);
    cpSync(fixture, work, { recursive: true });
    const srv = await startServer('server-pair', work, true);
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(p, 'pair');
    await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    // park the intent so its right edge is 1050 px from the left: inside the canvas beside the dock, under the floating panel without it
    const id = 'intent-adds-numbers';
    const r = await p.evaluate((i) => document.querySelector(`.react-flow__node[data-id="${i}"]`).getBoundingClientRect().toJSON(), id);
    const grab = await p.evaluate(() => { const c = document.querySelector('.react-flow').getBoundingClientRect(); for (let y = c.bottom - 20; y > c.top + 60; y -= 20) { const e = document.elementFromPoint(c.left + 20, y); if (e?.closest('.react-flow__pane') && !e.closest('.react-flow__node')) return { x: c.left + 20, y }; } return null; });
    if (!grab) await fail('no empty canvas to drag the view by');
    await p.mouse.move(grab.x, grab.y);
    await p.mouse.down();
    await p.mouse.move(grab.x + (1050 - r.right), grab.y + (450 - r.top), { steps: 10 });
    await p.mouse.up();
    await p.waitForTimeout(600);
    const a = await p.evaluate(layout);
    await p.mouse.move(0, 0);
    await frame(p, `same-click-1440-${pairLabel}-before`);
    await clickNode(p, id);
    await p.waitForTimeout(1200);
    const b = await p.evaluate(layout);
    await p.mouse.move(0, 0);
    await frame(p, `same-click-1440-${pairLabel}-after`);
    console.log(`ok pair ${pairLabel} (${secs()}s) - a click on ${id} moved the view ${moved(a, b).toFixed(1)} px, ${fmt(a.view)} to ${fmt(b.view)}`);
    await stopServer(srv);
    await finish(true, `pair ${pairLabel}, the view moved ${moved(a, b).toFixed(1)} px. frames in ${framesAt ?? runDir}`);
  }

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

    // step 13: at 900 with the legend open, what of the graph shows beside it, before and after F
    if (w === 900) {
      await p.locator('[data-legend-button]').click();
      await p.locator('[data-legend]').waitFor({ timeout: 3000 });
      await p.waitForTimeout(300);
      const seen = () => p.evaluate(() => { const l = document.querySelector('[data-legend]').getBoundingClientRect(); const c = document.querySelector('.react-flow').getBoundingClientRect(); const ids = [...document.querySelectorAll('.react-flow__node')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > c.left && r.left < l.left && r.bottom > c.top && r.top < c.bottom; }); return { free: Math.round(l.left - c.left), legend: Math.round(l.width), nodes: ids.length, titles: ids.filter((e) => e.matches('.react-flow__node-intent, .react-flow__node-constraint')).length }; });
      const before = await seen();
      await frame(p, 'legend-open-900');
      await p.locator('.react-flow__pane').focus().catch(() => {});
      await p.keyboard.press('f');
      await p.waitForTimeout(SETTLE_MS);
      const after = await seen();
      await frame(p, 'legend-open-after-f-900');
      if (before.nodes === 0 || after.nodes === 0) await fail(`at 900 with the legend open no node shows beside it: ${JSON.stringify({ before, after })}`);
      console.log(`ok legend 900 (${secs()}s) - the legend takes ${before.legend} px of the ${before.free + before.legend} px canvas, ${before.free} px of graph show beside it with ${before.nodes} nodes in part or whole, after F ${after.nodes}`);
      await p.locator('[data-legend-button]').click();
      await p.waitForTimeout(400);
    }

    // step 8 read only: a spec node shows the read-only line and no field, step 7: a code node by name, kind and path
    const spec = (await p.evaluate(clickable, ['intent']))[0];
    if (!spec) await fail(`at ${w} no intent stands whole in the canvas`);
    await clickNode(p, spec);
    await p.locator('[data-dock] [data-edit-panel] [data-read-only]').waitFor({ timeout: 5000 }).catch(() => {});
    if ((await p.locator('[data-dock] [data-edit-panel] [data-read-only]').count()) !== 1) await fail(`at ${w} no read-only line in the dock for ${spec}`);
    if ((await p.locator('[data-dock] input, [data-dock] textarea, [data-dock] [data-edit-save]').count()) !== 0) await fail(`at ${w} a field or Save in the dock on a read-only server`);
    if ((await p.locator('[data-dock] button[aria-label="Close panel"]').count()) !== 0) await fail(`at ${w} the X is still in the dock`);
    if ((await p.locator('[data-dock] [data-dock-fold]').count()) !== 1) await fail(`at ${w} no fold button in the dock's header`);
    await p.waitForTimeout(300);
    await frame(p, `intent-selected-readonly-${w}`);
    console.log(`ok read only ${w} (${secs()}s) - ${shortId(spec)} shows the read-only line, no field, the fold button where the X was`);

    // the fold is remembered after a reload, a selection while folded does not open it, Esc still clears it
    await p.keyboard.press('Escape');
    await p.locator('[data-dock-fold]').first().click();
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    if ((await p.evaluate(layout)).dockState !== 'folded') await fail(`at ${w} the fold was not remembered after a reload`);
    const any = (await p.evaluate(clickable, ['intent', 'concept']))[0];
    await clickNode(p, any);
    await p.waitForTimeout(SETTLE_MS);
    const r1 = await p.evaluate(layout);
    if (r1.dockState !== 'folded' || r1.selected[0] !== any) await fail(`at ${w} a click while folded left the dock ${r1.dockState}, selected [${r1.selected.join(' ')}]`);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    if ((await p.evaluate(layout)).selected.length !== 0) await fail(`at ${w} Esc did not clear the selection while folded`);
    await p.locator('[data-dock-open]').click();
    await p.evaluate(() => localStorage.removeItem('intentgraph.dock.folded'));
    console.log(`ok remembered ${w} (${secs()}s) - folded after a reload, a click selects and leaves it folded, Esc clears`);
    await p.close();
  }

  // step 12: a node the page picks from outside the canvas comes into it, ?focus= of the node farthest from the start view
  {
    const p = await open(1440, 900);
    await p.locator('.react-flow__pane').focus().catch(() => {});
    await p.keyboard.press('f');
    await p.waitForTimeout(SETTLE_MS);
    const far = await p.evaluate(() => {
      let best = null;
      for (const el of document.querySelectorAll('.react-flow__node-intent')) {
        const r = el.getBoundingClientRect();
        if (!best || r.right + r.bottom > best.d) best = { id: el.getAttribute('data-id'), d: r.right + r.bottom };
      }
      return best?.id ?? null;
    });
    await p.close();
    if (!far) await fail('no intent to focus');
    const q = await open(1440, 900, `?focus=${encodeURIComponent(far)}`);
    await q.waitForTimeout(SETTLE_MS);
    const st = await q.evaluate((id) => { const c = document.querySelector('.react-flow').getBoundingClientRect(); const r = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect(); return { inside: !!r && r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom, selected: (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean), dock: document.querySelector('[data-dock] [data-edit-panel]')?.getAttribute('data-edit-panel') ?? null }; }, far);
    if (!st.inside || st.selected[0] !== far || st.dock !== far) await fail(`?focus=${far} gave ${JSON.stringify(st)}`);
    console.log(`ok focus (${secs()}s) - ?focus= of ${shortId(far)} shows it inside the canvas, selected, its details in the dock`);
    await q.close();
    // step 7: a code node, picked by ?focus= since the start view and F hold the spec block
    const graph = await (await fetch(new URL('graph.json', rsrv.url))).json();
    const codeId = graph.nodes.find((n) => n.kind === 'code_module')?.id;
    if (!codeId) await fail('the repo graph has no code node');
    const c = await open(1440, 900, `?focus=${encodeURIComponent(codeId)}`);
    await c.locator('[data-dock] [data-dock-code]').waitFor({ timeout: 5000 }).catch(() => {});
    const facts = await c.evaluate(() => ({ name: document.querySelector('[data-dock-code-name]')?.textContent ?? null, kind: document.querySelector('[data-dock-code-kind]')?.textContent ?? null, path: document.querySelector('[data-dock-code-path]')?.textContent ?? null }));
    if (!facts.name || !facts.kind || !facts.path) await fail(`the code node ${codeId} shows ${JSON.stringify(facts)} in the dock`);
    await c.mouse.move(0, 0);
    await frame(c, 'code-node-selected-1440');
    console.log(`ok code node (${secs()}s) - ${facts.kind} "${facts.name}" at ${facts.path}, read only`);
    await c.close();
  }
  console.log(`ok numbers - ${numbers.join('; ')}`);
  if (!(await stopServer(rsrv))) await fail('repo server did not stop');

  // 2 the example on a write server
  const work = mkdtempSync(join(tmpdir(), 'ig-dock-example-'));
  works.push(work);
  cpSync(fixture, work, { recursive: true });
  const prow = (id, title) => ({ id, folder: 'src', title, body: `${title}. Read from the code in src.`, anchors: ['src/math.ts'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `hash-${id}` });
  mkdirSync(join(work, '.runs', 'infer', 'run-1'), { recursive: true });
  writeFileSync(join(work, '.runs', 'infer', 'run-1', 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: { incomplete: false, stopped: null, proposals: [prow('inf-d0', 'Adds two numbers and gives back the sum'), prow('inf-d1', 'Keeps the sum of a list')] } }));
  writeFileSync(join(work, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: '.runs/infer/run-1/report.json' }));
  const srv = await startServer('server-example', work, true);
  const ex = async (w, h) => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: w, height: h });
    watch(p, `example-${w}`);
    await p.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await p.locator('.react-flow__node').first().waitFor({ timeout: 30000 });
    await p.waitForTimeout(800);
    return p;
  };
  const INTENT = 'intent-has-no-checks';
  {
    const p = await ex(1440, 900);
    // step 8: the details read as text until touched, no Save or Cancel for a clean draft
    const l0 = await p.evaluate(layout);
    await clickNode(p, INTENT);
    await p.locator('[data-dock] [data-edit-title]').waitFor({ timeout: 5000 });
    await p.waitForTimeout(300);
    const quiet = await p.evaluate(() => { const t = document.querySelector('[data-dock] [data-edit-title]'); return getComputedStyle(t).borderTopColor; });
    if ((await p.locator('[data-dock] [data-edit-save], [data-dock] [data-edit-cancel]').count()) !== 0) await fail('Save or Cancel show for a clean draft in the dock');
    if (moved(l0, await p.evaluate(layout)) > SAME_PX) await fail('selecting the intent in the example moved the view');
    await p.mouse.move(0, 0);
    await frame(p, 'intent-selected-1440');
    await p.locator('[data-dock] [data-edit-title]').hover();
    await p.waitForTimeout(250);
    const hovered = await p.evaluate(() => getComputedStyle(document.querySelector('[data-dock] [data-edit-title]')).borderTopColor);
    if (!/rgba\(0, 0, 0, 0\)|transparent/.test(quiet) || hovered === quiet) await fail(`the title does not read as text until hovered: border ${quiet}, hovered ${hovered}`);
    // a changed draft shows Save and Cancel, Esc reverts it, Esc again clears the selection
    const was = await p.locator('[data-dock] [data-edit-title]').inputValue();
    await p.locator('[data-dock] [data-edit-title]').fill(`${was} and more`);
    await p.locator('[data-dock] [data-edit-save]').waitFor({ timeout: 2000 }).catch(() => {});
    if ((await p.locator('[data-dock] [data-edit-save]').count()) !== 1 || (await p.locator('[data-dock] [data-edit-cancel]').count()) !== 1) await fail('a changed draft shows no Save and Cancel in the dock');
    await frame(p, 'draft-changed-1440');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    if ((await p.locator('[data-dock] [data-edit-title]').inputValue()) !== was || (await p.locator('[data-dock] [data-edit-save]').count()) !== 0) await fail('Esc did not revert the draft in the dock');
    await p.keyboard.press('Escape');
    await p.locator('[data-dock] [data-dock-empty]').waitFor({ timeout: 3000 }).catch(() => {});
    if ((await p.evaluate(layout)).selected.length !== 0 || (await p.locator('[data-dock] [data-dock-empty]').count()) !== 1) await fail('the second Esc did not clear the selection to the empty state');
    console.log(`ok draft (${secs()}s) - the title reads as text (border ${quiet}, hovered ${hovered}), Save and Cancel only for a change, Esc reverts then clears`);

    // keyboard only: a focused node, Enter selects, Enter puts the cursor in the dock, Esc comes back to the node
    await p.locator(`.react-flow__node[data-id="${INTENT}"]`).focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement?.closest('[data-dock]') !== null, null, { timeout: 3000 }).catch(() => {});
    const inDock = await p.evaluate(() => document.activeElement?.getAttribute('data-edit-title') !== null && document.activeElement?.closest('[data-dock]') !== null);
    if (!inDock) await fail(`Enter did not put the cursor in the dock's title, focus on ${await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))}`);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    const back = await p.evaluate(() => document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? null);
    if (back !== INTENT) await fail(`Esc from the dock left the focus on ${back}`);
    console.log(`ok keyboard (${secs()}s) - Enter, Enter puts the cursor in the dock's title, Esc brings the focus back to ${INTENT}`);

    // step 9: a proposal shows with its actions at the top of the dock
    await p.locator('[data-fold-row="concept-calculator"]').click();
    await p.locator('.react-flow__node[data-id="inferred:inf-d0"]').waitFor({ timeout: 5000 });
    await p.waitForTimeout(400);
    const l1 = await p.evaluate(layout);
    await clickNode(p, 'inferred:inf-d0');
    await p.locator('[data-dock] [data-inferred-panel] [data-inferred-accept]').waitFor({ timeout: 5000 }).catch(() => {});
    if ((await p.locator('[data-dock] [data-inferred-panel] [data-inferred-accept]').count()) !== 1) await fail('a proposal shows no Accept in the dock');
    await p.waitForTimeout(SETTLE_MS);
    if (moved(l1, await p.evaluate(layout)) > SAME_PX) await fail('selecting a proposal moved the view');
    await p.mouse.move(0, 0);
    await frame(p, 'proposal-selected-1440');
    console.log(`ok proposal (${secs()}s) - its panel and its three actions in the dock, the view stayed`);

    // step 4: Add intent opens a folded dock with its form
    await p.keyboard.press('Escape');
    await p.locator('[data-dock-fold]').first().click();
    await p.waitForTimeout(300);
    await p.locator('[data-add-intent="concept-calculator"]').click();
    await p.locator('[data-dock] [data-create-form]').waitFor({ timeout: 3000 }).catch(() => {});
    if ((await p.evaluate(layout)).dockState !== 'open' || (await p.locator('[data-dock] [data-create-form]').count()) !== 1) await fail('Add intent did not open the folded dock with its form');
    await p.keyboard.press('Escape');
    console.log(`ok add intent (${secs()}s) - Add intent opens the folded dock with the form`);
    await p.evaluate(() => localStorage.removeItem('intentgraph.dock.folded'));
    await p.close();
  }
  // a changed draft lives through the switch between the dock and the sheet, both ways, and Save and Esc work after it
  {
    const file = join(work, 'spec', 'intents', 'has-no-checks.md');
    let p0 = null;
    const field = (sel) => p0.locator(`[data-edit-panel] ${sel}`);
    const state = async () => ({ title: await field('[data-edit-title]').inputValue(), body: await field('[data-edit-body]').inputValue(), save: await p0.locator('[data-edit-panel] [data-edit-save]').count(), cancel: await p0.locator('[data-edit-panel] [data-edit-cancel]').count() });
    const resize = async (w) => { await p0.setViewportSize({ width: w, height: 900 }); await p0.waitForTimeout(SETTLE_MS); await p0.locator('[data-edit-panel] [data-edit-title]').waitFor({ timeout: 5000 }); };
    const expectDraft = async (label, want) => {
      const s = await state();
      if (s.title !== want.title || s.body !== want.body || s.save !== 1 || s.cancel !== 1) await fail(`draft switch: ${label}, the panel shows ${JSON.stringify(s)}, wanted ${JSON.stringify(want)} with Save and Cancel`);
    };
    for (const how of ['save', 'escape']) {
      p0 = await ex(1000, 900);
      await clickNode(p0, INTENT);
      await p0.locator('[data-dock] [data-edit-title]').waitFor({ timeout: 5000 });
      await p0.waitForTimeout(300);
      const saved = { title: await field('[data-edit-title]').inputValue(), body: await field('[data-edit-body]').inputValue() };
      const want = { title: `${saved.title} x`, body: `${saved.body}\nmore words` };
      await field('[data-edit-title]').fill(want.title);
      await field('[data-edit-body]').fill(want.body);
      await expectDraft('in the dock at 1000', want);
      await resize(800);
      if ((await p0.locator('[data-dock]').count()) !== 0 || (await p0.locator('[data-edit-panel]').getAttribute('data-sheet')) !== 'true') await fail('at 800 the panel is not the sheet');
      await expectDraft('in the sheet at 800', want);
      await resize(1000);
      if ((await p0.locator('[data-dock] [data-edit-panel]').count()) !== 1) await fail('at 1000 again the panel is not in the dock');
      await expectDraft('back in the dock at 1000', want);
      if (how === 'save') {
        await p0.locator('[data-dock] [data-edit-save]').click();
        await p0.locator('[data-dock] [data-edit-save]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
        const disk = readFileSync(file, 'utf8');
        if (!disk.includes(`title: ${want.title}`) || !disk.includes('more words')) await fail(`draft switch: Save wrote ${JSON.stringify(disk.slice(0, 200))} to disk`);
        console.log(`ok draft switch save (${secs()}s) - the title and body drafts live through 1000, 800, 1000 and Save writes both to the file`);
      } else {
        await p0.keyboard.press('Escape');
        await p0.waitForTimeout(300);
        const s = await state();
        if (s.title !== saved.title || s.body !== saved.body || s.save !== 0 || s.cancel !== 0) await fail(`draft switch: Esc left ${JSON.stringify(s)}, wanted the saved text and no Save`);
        console.log(`ok draft switch escape (${secs()}s) - after the switch Esc brings the saved text back and Save goes`);
      }
      await p0.close();
    }
  }
  // with the dock folded to its rail, Rename and Edit details from a node's menu each open it
  for (const item of ['rename', 'edit-details']) {
    const p = await ex(1440, 900);
    await p.locator('[data-dock-fold]').first().click();
    await p.waitForTimeout(300);
    if ((await p.evaluate(layout)).dockState !== 'folded') await fail('the dock did not fold before the menu step');
    await p.locator(`.react-flow__node[data-id="${INTENT}"]`).click({ button: 'right', position: { x: 60, y: 16 } });
    await p.locator(`[data-menu-item="${item}"]`).click();
    await p.waitForTimeout(500);
    const st = (await p.evaluate(layout)).dockState;
    if (st !== 'open') await fail(`the menu item ${item} left the dock ${st}`);
    console.log(`ok menu ${item} (${secs()}s) - from the folded rail it opens the dock`);
    await p.evaluate(() => localStorage.removeItem('intentgraph.dock.folded'));
    await p.close();
  }
  // an intent at 900 in the dock, and step 3: at 700 and 480 the sheet at the foot opened by a selection
  for (const [w, h] of [[900, 900], [700, 900], [480, 900]]) {
    const p = await ex(w, h);
    const docked = w >= FROM_PX;
    if ((await p.locator('[data-dock]').count()) !== (docked ? 1 : 0)) await fail(`at ${w} the dock is ${docked ? 'missing' : 'there'}`);
    if (!(await clickNode(p, INTENT))) await fail(`at ${w} ${INTENT} is not drawn`);
    await p.locator('[data-edit-panel]').waitFor({ timeout: 5000 });
    await p.waitForTimeout(SETTLE_MS);
    const sheet = await p.locator('[data-edit-panel]').getAttribute('data-sheet');
    if (docked ? (await p.locator('[data-dock] [data-edit-panel]').count()) !== 1 : sheet !== 'true') await fail(`at ${w} the panel is not ${docked ? 'in the dock' : 'the sheet'} (data-sheet ${sheet})`);
    await p.mouse.move(0, 0);
    await frame(p, `intent-selected-${w}`);
    console.log(`ok ${docked ? 'dock' : 'sheet'} ${w} (${secs()}s) - a selection shows ${docked ? 'in the dock' : 'the sheet at the foot'}`);
    await p.close();
  }
  if (!(await stopServer(srv))) await fail('example server did not stop');
  if (errors.length) await fail(`page errors: ${errors.slice(0, 3).join(' | ')}`);
  await finish(true, `dock steps at 1440 and 900. ${numbers.join('; ')}. logs ${runDir}`);
} catch (e) {
  await fail(`threw ${e?.stack ?? e}`);
}
