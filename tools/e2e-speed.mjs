#!/usr/bin/env node
// lane 22: how fast a click answers and how much draws again. usage: node tools/e2e-speed.mjs [--budget] [--no-build] [--only repo|example]
// two graphs: this repo as it was at REPO_AT (git archive) with the main checkout's proposals report, and the calculator example
// (the live-workspace fixture with 40 canned proposals in its concept). on each, driven headless with real clicks:
//   a select: pointer down on a node to the first frame that draws it selected, 10 different nodes
//   b settle after that select: the page quiet (no DOM change for 150 ms, the 150 taken off)
//   c unfold the biggest concept and fold it again, click to settled, 5 times each
//   d open an intent in place and close it, click to settled, 5 times each
//   e a live update: one title changed on disk, from the graph event in the page to the label drawn, 5 times,
//     with the write to the event (the server's side), the bytes per update (the event and any fetch of graph.json),
//     the fetch and the parse when there was one, then a reload that must draw the same nodes the same way
//   f a pan: the canvas dragged 600 px in 1 s, frames over 50 ms and the longest frame
//   s on the repo: a spec node retitled on disk while outside the window, brought back, its box grown and its wire ends on its pins
//   g for a to e: node and wire component renders (packages/webview/src/graph/render-count.ts) beside what is drawn
// times come from the page's clock. every row prints the cpu load before and after, the machine is shared.
// --budget checks the counts against LIMITS and the times against TARGETS: a count over its limit fails, a time
// fails only when it is over 3 times its target with the cpu load under 50 percent. every time says met or not met.
// prints one line per row, a table, then PASS|FAIL e2e-speed (time) - note. exit 0 only on pass. no model call.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { armSelectTimer, cpuLoad, median, readSelectTimer } from './e2e-select-probe.mjs';

// the owner's targets (lane note, Targets). printed met or not met, a fail only at 3 times with the load under 50
const TARGETS = [
  { row: 'a', what: 'select median ms', ms: 100 },
  { row: 'c', what: 'unfold median ms', ms: 400 },
  { row: 'c', what: 'fold median ms', ms: 400 },
  { row: 'd', what: 'open median ms', ms: 400 },
  { row: 'd', what: 'close median ms', ms: 400 },
  { row: 'e', what: 'update median ms', ms: 200 },
  { row: 'e', what: 'write to label median ms', ms: 500 },
  { row: 'f', what: 'longest frame ms', ms: 50 },
];
const TIME_FAIL_TIMES = 3;
const TIME_FAIL_BELOW_LOAD = 50;
// count limits, the most renders in one action of the row, the repo graph pinned to REPO_AT. part b measured on the lane after
// part b, unfold, fold, open and close after part b round 2 (what was measured plus 10 percent, rounded up).
// the rule of the lane note (scope 10): a select renders the node selected, the one deselected and their wires, at most 6 node
// components. a one-label update at most 3. an unfold, a fold, an open and a close the nodes whose data changed: on the
// repo every code node moves when the spec block changes size, and since round 2 a node that only moved keeps its measured size,
// so outside the window it is not mounted. part a's numbers, for the record: select 2861, unfold 2879, fold 2861, open and close
// 2863, update 2863 on the repo. after part b: unfold 2834, fold 2816, open and close 2822
const LIMITS = [
  { graph: 'repo', row: 'a', what: 'node renders per select', max: 6 },
  { graph: 'repo', row: 'a', what: 'wire renders per select', max: 5 },
  { graph: 'repo', row: 'c', what: 'node renders per unfold', max: 21 },
  { graph: 'repo', row: 'c', what: 'wire renders per unfold', max: 0 },
  { graph: 'repo', row: 'c', what: 'node renders per fold', max: 2 },
  { graph: 'repo', row: 'c', what: 'wire renders per fold', max: 0 },
  { graph: 'repo', row: 'd', what: 'node renders per open', max: 6 },
  { graph: 'repo', row: 'd', what: 'wire renders per open', max: 1 },
  { graph: 'repo', row: 'd', what: 'node renders per close', max: 6 },
  { graph: 'repo', row: 'd', what: 'wire renders per close', max: 1 },
  { graph: 'repo', row: 'e', what: 'node renders per update', max: 3 },
  { graph: 'repo', row: 'e', what: 'wire renders per update', max: 4 },
  // part d: the bytes the page takes in for a one-title update, the graph event and any fetch. measured 2034 (621 on the example), plus 50 percent
  { graph: 'repo', row: 'e', what: 'bytes per update', max: 3051 },
  { graph: 'example', row: 'a', what: 'node renders per select', max: 6 },
  { graph: 'example', row: 'a', what: 'wire renders per select', max: 0 },
  { graph: 'example', row: 'c', what: 'node renders per unfold', max: 50 },
  { graph: 'example', row: 'c', what: 'wire renders per unfold', max: 0 },
  { graph: 'example', row: 'c', what: 'node renders per fold', max: 3 },
  { graph: 'example', row: 'c', what: 'wire renders per fold', max: 0 },
  { graph: 'example', row: 'd', what: 'node renders per open', max: 8 },
  { graph: 'example', row: 'd', what: 'wire renders per open', max: 0 },
  { graph: 'example', row: 'd', what: 'node renders per close', max: 8 },
  { graph: 'example', row: 'd', what: 'wire renders per close', max: 0 },
  { graph: 'example', row: 'e', what: 'node renders per update', max: 3 },
  { graph: 'example', row: 'e', what: 'wire renders per update', max: 0 },
  { graph: 'example', row: 'e', what: 'bytes per update', max: 932 },
];
// how the rows run
const QUIET_MS = 150;
const SETTLE_CAP_MS = 15000;
const SELECTS = 10;
const TOGGLES = 5;
const UPDATES = 5;
const PAN_PX = 600;
const PAN_MS = 1000;
const PAN_STEPS = 60;
const LONG_FRAME_MS = 50;
const VIEW = { width: 1440, height: 900 };
const STOP_LIMIT_MS = 10000;
const IN_CONCEPT = 40;
const NO_CONCEPT = 2;
// the repo graph is this repo as it was at this commit, so a later part measures the same graph.
// a copy of the checkout itself would grow with every change, and the counts with it
const REPO_AT = '5e236d4';
const SELECT_KINDS = ['intent', 'constraint', 'decision', 'code_module', 'code_symbol'];

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const budget = args.includes('--budget');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-speed', stamp);
mkdirSync(runDir, { recursive: true });
const cli = join(root, 'packages', 'skill', 'src', 'live', 'cli.ts');
const webDir = join(root, 'packages', 'webview', 'dist');
const fixture = join(root, 'tests', 'fixtures', 'live-workspace');
const works = [];
const servers = [];
let browser = null;
// what the script was doing, for a crash line that says where
let stage = 'start';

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
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-speed (${secs()}s) - ${note}`);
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

// a canned proposal row, the same shape e2e-fold writes
const row = (id, title, over = {}) => ({
  id, folder: 'src', title, body: `${title}. Read from the code in src.`, anchors: ['src/math.ts'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `hash-${id}`, ...over,
});
function writeInfer(work, proposals) {
  const dir = join(work, '.runs', 'infer', 'run-1');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: { incomplete: false, stopped: null, proposals } }));
  writeFileSync(join(work, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: '.runs/infer/run-1/report.json' }));
}

// runs before the page's own code: stamps each graph event as it arrives and times the json parse of graph.json
function pageHooks() {
  window.__speedParse = [];
  const json = Response.prototype.json;
  Response.prototype.json = async function speedJson() {
    const at = performance.now();
    const v = await json.call(this);
    if (this.url.includes('graph.json')) { window.__speedParse.push({ at, ms: performance.now() - at }); window.__graphPulls -= 1; }
    return v;
  };
  // graph.json pulls still running, so the script can wait for the page to catch up with the server
  window.__graphPulls = 0;
  const pull = window.fetch;
  window.fetch = function speedFetch(input, init) {
    if (String(input?.url ?? input).includes('graph.json')) window.__graphPulls += 1;
    return pull.call(this, input, init);
  };
  const Base = window.EventSource;
  window.EventSource = class extends Base {
    addEventListener(type, fn, opts) {
      if (type !== 'graph') return super.addEventListener(type, fn, opts);
      return super.addEventListener(type, (ev) => {
        window.__graphEvents = (window.__graphEvents ?? 0) + 1;
        window.__graphSeen = Math.max(window.__graphSeen ?? 0, Number(JSON.parse(ev.data).version) || 0);
        // row e: the bytes of the event itself, it carries what changed when the server sends a patch (part d)
        window.__graphEventBytes = new TextEncoder().encode(ev.data).length;
        window.__onGraphEvent?.(performance.now());
        return fn.call(this, ev);
      }, opts);
    }
  };
}

// in the page: counts on, from zero
const countOn = (p) => p.evaluate(() => { window.__igRenders = {}; window.__igCountRenders = true; window.__countFrom = { events: window.__graphEvents ?? 0, version: document.documentElement.dataset.graphVersion ?? '' }; });
// in the page: counts off, and what was counted beside what is drawn now
const countOff = (p) => p.evaluate(() => {
  window.__igCountRenders = false;
  const all = window.__igRenders ?? {};
  const drawnNodes = [...document.querySelectorAll('.react-flow__node')].map((e) => e.getAttribute('data-id'));
  const drawnWires = [...document.querySelectorAll('.react-flow__edge')].map((e) => e.getAttribute('data-id'));
  let nodes = 0;
  let wires = 0;
  const nodeIds = new Set();
  const wireIds = new Set();
  for (const [kind, byId] of Object.entries(all)) {
    for (const [id, n] of Object.entries(byId)) {
      if (kind === 'wire') { wires += n; wireIds.add(id); } else { nodes += n; nodeIds.add(id); }
    }
  }
  const dn = new Set([...drawnNodes, ...(window.__settle?.seen ?? [])]);
  return {
    nodes, wires, nodeIds: nodeIds.size, wireIds: wireIds.size, drawnNodes: drawnNodes.length, drawnWires: drawnWires.length,
    renderedNotDrawn: [...nodeIds].filter((id) => !dn.has(id)).length,
    notDrawnIds: [...nodeIds].filter((id) => !dn.has(id)),
    cameAndWent: (window.__settle?.seen ?? []).length,
    // a graph event or a new version inside the window would add renders that the action did not cause
    graphEvents: (window.__graphEvents ?? 0) - (window.__countFrom?.events ?? 0),
    versionFrom: window.__countFrom?.version, versionTo: document.documentElement.dataset.graphVersion ?? '',
    raw: all,
    drawnNotRendered: drawnNodes.filter((id) => !nodeIds.has(id)).length,
  };
});

// in the page: a settle clock. starts at the next pointer down (its event time), or at the next graph event,
// and stops when the DOM has not changed for QUIET_MS. the result is the last change, the quiet taken off
const armSettle = (p, on) => p.evaluate(([mode, quiet, cap]) => {
  const s = { t0: null, last: null, ms: undefined, seen: [] };
  window.__settle = s;
  // also the node elements that came and went, so a render of a node not drawn at the end is explained
  const obs = new MutationObserver((list) => {
    if (s.t0 !== null) s.last = performance.now();
    for (const m of list) for (const el of m.addedNodes) if (el.classList?.contains('react-flow__node')) s.seen.push(el.getAttribute('data-id'));
  });
  obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  const begin = (t) => {
    s.t0 = t;
    const tick = () => {
      const now = performance.now();
      const ref = s.last ?? s.t0;
      // a live update is quiet while it fetches, so its clock waits for the label first
      const ready = mode !== 'graph' || window.__labelAt !== undefined;
      if (ready && now - ref >= quiet) { obs.disconnect(); s.ms = Math.max(0, ref - s.t0); } else if (now - s.t0 > cap) { obs.disconnect(); s.ms = -1; } else setTimeout(tick, 10);
    };
    setTimeout(tick, 10);
  };
  if (mode === 'pointer') {
    const down = (e) => { window.removeEventListener('pointerdown', down, true); begin(e.timeStamp); };
    window.addEventListener('pointerdown', down, true);
  } else {
    window.__onGraphEvent = (t) => { window.__onGraphEvent = undefined; begin(t); };
  }
}, [on, QUIET_MS, SETTLE_CAP_MS]);
const readSettle = async (p) => {
  await p.waitForFunction(() => window.__settle?.ms !== undefined, null, { timeout: SETTLE_CAP_MS + 20000 });
  return p.evaluate(() => window.__settle);
};

const node = (id) => `.react-flow__node[data-id="${id}"]`;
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
const fitAll = async (p) => {
  await p.keyboard.press('f');
  await settled(p);
  if (await p.locator('[data-partial-hint]').count()) {
    await p.keyboard.press('f');
    await settled(p);
  }
};
const closeLegend = async (p) => {
  if (await p.locator('[data-legend]').count()) {
    await p.locator('[data-legend-button]').click();
    await p.waitForTimeout(400);
  }
};
// an empty spot of the pane, with room to its right for the pan
const emptySpot = (p, room) => p.evaluate((w) => {
  const c = document.querySelector('.react-flow').getBoundingClientRect();
  for (let y = c.top + 40; y < c.bottom - 40; y += 20) {
    for (let x = c.left + 20; x < c.right - w - 20; x += 20) {
      if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
    }
  }
  return null;
}, room);
// a quiet start: nothing selected, everything fitted
async function home(p) {
  const at = await emptySpot(p, 0);
  if (at) await p.mouse.click(at.x, at.y);
  await fitAll(p);
  await p.waitForTimeout(300);
}

const load = () => cpuLoad();
const loadText = (a, b) => `cpu ${a ?? '?'}% to ${b ?? '?'}%`;
const spread = (xs) => (xs.length ? (Math.min(...xs) === Math.max(...xs) ? `${xs[0]}` : `${Math.min(...xs)}-${Math.max(...xs)}`) : '-');
const r0 = (x) => Math.round(x);

// one measured action: counts on, the settle clock armed, the action, then the settle and the counts
async function measured(p, mode, act) {
  await countOn(p);
  await armSettle(p, mode);
  const extra = await act();
  const s = await readSettle(p);
  const c = await countOff(p);
  return { settle: r0(s.ms), ...c, ...(extra ?? {}) };
}

// the server does work of its own after start (the tests of linked files) and sends a new version when done.
// a version that lands inside a measured click adds renders the click did not cause, and when it lands
// depends on the load, so every row waits until the page holds the server's latest version and is still
async function serverQuiet(srv, p) {
  const end = Date.now() + 120000;
  const pending = () => srv.lines.findLastIndex((l) => l.startsWith('tests started')) > srv.lines.findLastIndex((l) => l.startsWith('tests done'));
  while (pending() && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
  const latest = Math.max(0, ...srv.lines.map((l) => Number(/^(?:rebuild|tests done) v(d+)/.exec(l)?.[1] ?? 0)));
  await p.waitForFunction((v) => (window.__graphSeen ?? 1) >= v && window.__graphPulls === 0, latest, { timeout: 60000 });
  await settled(p);
  await p.waitForTimeout(300);
}

async function runGraph(name, srv, work, pick) {
  const url = srv.url;
  const out = { graph: name, rows: {} };
  const page = await browser.newPage({ viewport: VIEW });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pageHooks);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await closeLegend(page);
  await home(page);
  await serverQuiet(srv, page);

  // a and b: 10 different nodes, in id order, each drawn when its turn comes
  let la = load();
  const candidates = await page.evaluate((kinds) => [...document.querySelectorAll('.react-flow__node')].filter((e) => kinds.some((k) => e.classList.contains(`react-flow__node-${k}`)) && !e.getAttribute('data-id').startsWith('inferred:')).map((e) => e.getAttribute('data-id')).sort(), SELECT_KINDS);
  const selects = [];
  // a small graph has fewer than 10, so the list goes round again: each click still moves the selection
  for (let k = 0; k < candidates.length * SELECTS && selects.length < SELECTS; k++) {
    const id = candidates[k % candidates.length];
    if (candidates.length > 1 && selects.at(-1)?.id === id) continue;
    // the middle of its title, when that spot is the node's own and not under a panel or another node
    const at = await page.evaluate((nid) => {
      const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nid)}"]`);
      const t = el?.querySelector('[data-node-title]');
      if (!t) return null;
      const r = t.getBoundingClientRect();
      const p = { x: r.left + Math.min(r.width / 2, 30), y: r.top + r.height / 2 };
      return document.elementFromPoint(p.x, p.y)?.closest('.react-flow__node') === el ? p : null;
    }, id);
    if (!at) continue;
    stage = `${name} row a select ${id}`;
    await armSelectTimer(page, id);
    const m = await measured(page, 'pointer', async () => {
      await page.mouse.click(at.x, at.y);
      return { select: r0(await readSelectTimer(page, STOP_LIMIT_MS)) };
    });
    selects.push({ id, ...m });
    await page.waitForTimeout(200);
  }
  let lb = load();
  if (selects.length < SELECTS) await fail(`${name}: only ${selects.length} of ${SELECTS} nodes could be selected`);
  if (selects.some((s) => s.select < 0)) await fail(`${name}: a select never drew: ${JSON.stringify(selects.find((s) => s.select < 0))}`);
  out.rows.a = { load: [la, lb], selects };
  const honest = selects[0];
  console.log(`row a ${name} (${secs()}s) - select median ${median(selects.map((s) => s.select))} ms, worst ${Math.max(...selects.map((s) => s.select))} ms, ${loadText(la, lb)}. renders per select: nodes ${spread(selects.map((s) => s.nodes))}, wires ${spread(selects.map((s) => s.wires))}, drawn nodes ${spread(selects.map((s) => s.drawnNodes))}, wires ${spread(selects.map((s) => s.drawnWires))}`);
  console.log(`  honest ${name}: select ${honest.id} drew ${honest.drawnNodes} node elements at the end and ${honest.cameAndWent} more that came and went during the click, and rendered ${honest.nodes} node components over ${honest.nodeIds} ids (${honest.renderedNotDrawn} rendered and never drawn, ${honest.drawnNotRendered} drawn and not rendered)`);
  console.log(`row b ${name} - settle after select median ${median(selects.map((s) => s.settle))} ms, worst ${Math.max(...selects.map((s) => s.settle))} ms`);
  await home(page);
  await serverQuiet(srv, page);

  // c: the biggest concept, unfold and fold, 5 times each
  la = load();
  const big = await page.evaluate(() => [...document.querySelectorAll('[data-fold-row]')].map((b) => ({ key: b.getAttribute('data-fold-row'), count: Number(b.getAttribute('data-fold-count')) })).filter((r) => r.key !== 'inferred-fold:root').sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))[0]);
  if (!big) await fail(`${name}: no concept fold row drawn`);
  const rowSel = `[data-fold-row="${big.key}"]`;
  stage = `${name} row c ${big.key}`;
  const unfolds = [];
  const folds = [];
  for (let i = 0; i < TOGGLES * 2; i++) {
    const open = i % 2 === 0;
    const m = await measured(page, 'pointer', async () => {
      await page.locator(rowSel).click();
      await page.waitForFunction(([sel, o]) => document.querySelector(sel)?.getAttribute('data-fold-open') === o, [rowSel, String(open)], { timeout: STOP_LIMIT_MS });
    });
    (open ? unfolds : folds).push(m);
    await page.waitForTimeout(200);
  }
  lb = load();
  out.rows.c = { load: [la, lb], key: big.key, count: big.count, unfolds, folds };
  console.log(`row c ${name} (${secs()}s) - ${big.key} (${big.count}) unfold median ${median(unfolds.map((s) => s.settle))} ms, fold median ${median(folds.map((s) => s.settle))} ms, click to settled, ${loadText(la, lb)}. renders unfold nodes ${spread(unfolds.map((s) => s.nodes))} wires ${spread(unfolds.map((s) => s.wires))}, fold nodes ${spread(folds.map((s) => s.nodes))} wires ${spread(folds.map((s) => s.wires))}, drawn open ${spread(unfolds.map((s) => s.drawnNodes))}, folded ${spread(folds.map((s) => s.drawnNodes))}`);
  await home(page);
  await serverQuiet(srv, page);

  // d: an intent opens in place to list its code
  la = load();
  const iid = await pick.intentWithCode(page);
  const toggle = `${node(iid)} [data-nest-toggle]`;
  stage = `${name} row d ${iid}`;
  const opens = [];
  const closes = [];
  for (let i = 0; i < TOGGLES * 2; i++) {
    const open = i % 2 === 0;
    const m = await measured(page, 'pointer', async () => {
      await page.locator(toggle).click();
      await page.waitForFunction(([sel, o]) => document.querySelector(sel)?.getAttribute('data-nest-open') === o, [toggle, String(open)], { timeout: STOP_LIMIT_MS });
    });
    (open ? opens : closes).push(m);
    await page.waitForTimeout(200);
  }
  lb = load();
  out.rows.d = { load: [la, lb], id: iid, opens, closes };
  console.log(`row d ${name} (${secs()}s) - ${iid} open median ${median(opens.map((s) => s.settle))} ms, close median ${median(closes.map((s) => s.settle))} ms, click to settled, ${loadText(la, lb)}. renders open nodes ${spread(opens.map((s) => s.nodes))} wires ${spread(opens.map((s) => s.wires))}, close nodes ${spread(closes.map((s) => s.nodes))} wires ${spread(closes.map((s) => s.wires))}`);
  await home(page);
  await serverQuiet(srv, page);

  // e: one title changed on disk, the graph event to the label drawn
  la = load();
  const target = await pick.labelTarget(page);
  const file = join(work, target.file);
  const original = readFileSync(file, 'utf8');
  stage = `${name} row e ${target.id}`;
  const updates = [];
  for (let i = 0; i < UPDATES; i++) {
    const title = `Speed probe title number ${i + 1}`;
    const m = await measured(page, 'graph', async () => {
      await page.evaluate(([id, want]) => {
        window.__labelAt = undefined;
        window.__eventAt = undefined;
        const prev = window.__onGraphEvent;
        window.__onGraphEvent = (t) => { window.__eventAt = t; prev?.(t); };
        const tick = () => {
          const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] [data-node-title]`);
          if (el && el.textContent.includes(want)) window.__labelAt = performance.now();
          else requestAnimationFrame(tick);
        };
        performance.clearResourceTimings();
        requestAnimationFrame(tick);
      }, [target.id, title]);
      // the wall clock of the write, the page's clock is put on the same one with its time origin
      const writeAt = Date.now();
      writeFileSync(file, original.replace(/^title: .*$/m, `title: ${title}`));
      await page.waitForFunction(() => window.__labelAt !== undefined && window.__eventAt !== undefined, null, { timeout: 30000 });
      return page.evaluate((w) => {
        const ev = window.__eventAt;
        const res = performance.getEntriesByType('resource').filter((r) => r.name.includes('graph.json') && r.startTime >= ev)[0];
        const parse = window.__speedParse.filter((x) => x.at >= ev)[0];
        // no fetch is a patch applied by id (part d): its bytes are the event's, fetch and parse print -1
        const fetched = res ? res.decodedBodySize : 0;
        return {
          update: Math.round(window.__labelAt - ev), server: Math.round(performance.timeOrigin + ev - w), whole: Math.round(performance.timeOrigin + window.__labelAt - w),
          fetch: res ? Math.round(res.responseEnd - res.startTime) : -1, bytes: (window.__graphEventBytes ?? 0) + fetched, eventBytes: window.__graphEventBytes ?? 0, parse: parse ? Math.round(parse.ms) : -1,
        };
      }, writeAt);
    });
    updates.push(m);
    await page.waitForTimeout(300);
  }
  // part d: after the updates by id a reload shows the same nodes, labels and marks. nodes drawn in both views compare,
  // what a node shows is its text and the data, aria-label and title attributes inside it
  const facts = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map((el) => [
    el.getAttribute('data-id'),
    `${el.innerText}|${[el, ...el.querySelectorAll('*')].flatMap((x) => [...x.attributes].filter((a) => (a.name.startsWith('data-') && a.name !== 'data-id' && a.name !== 'data-testid') || a.name === 'aria-label' || a.name === 'title').map((a) => `${a.name}=${a.value}`)).sort().join(' ')}`,
  ])));
  stage = `${name} row e reload`;
  await home(page);
  const byId = await facts(page);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-fold-row]').length > 0, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await closeLegend(page);
  await home(page);
  await serverQuiet(srv, page);
  const fresh = await facts(page);
  const both = Object.keys(byId).filter((id) => id in fresh);
  const differ = both.filter((id) => byId[id] !== fresh[id]);
  console.log(`  reload ${name}: ${both.length} nodes drawn before and after the reload (${Object.keys(byId).length} before, ${Object.keys(fresh).length} after), ${differ.length} differ, updates by patch ${updates.filter((u) => u.fetch < 0).length} of ${updates.length}`);
  if (!both.includes(target.id) || both.length < Math.min(10, Object.keys(byId).length)) await fail(`${name}: after the reload too few of the same nodes are drawn to compare (${both.length}), ${target.id} ${both.includes(target.id) ? 'among them' : 'not among them'}`);
  if (differ.length) await fail(`${name}: after updates by id a reload shows ${differ.length} nodes differently, first ${differ[0]}: ${byId[differ[0]]} then ${fresh[differ[0]]}`);
  writeFileSync(file, original);
  await page.waitForFunction((id) => !document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] [data-node-title]`)?.textContent.includes('Speed probe'), target.id, { timeout: 30000 }).catch(() => {});
  lb = load();
  out.rows.e = { load: [la, lb], id: target.id, updates };
  console.log(`row e ${name} (${secs()}s) - ${target.id} event to label median ${median(updates.map((s) => s.update))} ms, write to event (the server) ${median(updates.map((s) => s.server))} ms, write to label ${median(updates.map((s) => s.whole))} ms, ${spread(updates.map((s) => s.bytes))} bytes per update (event ${spread(updates.map((s) => s.eventBytes))}), fetch ${median(updates.map((s) => s.fetch))} ms, parse ${median(updates.map((s) => s.parse))} ms, settle ${median(updates.map((s) => s.settle))} ms, ${loadText(la, lb)}. renders nodes ${spread(updates.map((s) => s.nodes))} wires ${spread(updates.map((s) => s.wires))}`);
  await home(page);
  await serverQuiet(srv, page);

  // f: a pan of 600 px in 1 s
  la = load();
  const at = await emptySpot(page, PAN_PX);
  if (!at) await fail(`${name}: no empty spot of the pane with ${PAN_PX} px of room`);
  const view0 = await page.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  await page.mouse.move(at.x, at.y);
  await page.evaluate(() => {
    window.__frames = [];
    window.__framesOn = true;
    let last = performance.now();
    const tick = (t) => { window.__frames.push(t - last); last = t; if (window.__framesOn) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.mouse.down();
  for (let i = 1; i <= PAN_STEPS; i++) {
    await page.mouse.move(at.x + (PAN_PX * i) / PAN_STEPS, at.y);
    await page.waitForTimeout(PAN_MS / PAN_STEPS);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  const frames = await page.evaluate(() => { window.__framesOn = false; return window.__frames.slice(1); });
  const view1 = await page.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  lb = load();
  const pan = { frames: frames.length, long: frames.filter((f) => f > LONG_FRAME_MS).length, longest: r0(Math.max(...frames)), moved: view0 !== view1 };
  if (!pan.moved) await fail(`${name}: the drag did not pan the view`);
  out.rows.f = { load: [la, lb], ...pan };
  console.log(`row f ${name} (${secs()}s) - pan ${PAN_PX} px: ${pan.frames} frames, ${pan.long} over ${LONG_FRAME_MS} ms, longest ${pan.longest} ms, ${loadText(la, lb)}`);

  if (pick.fileOf) await staleStep(name, srv, work, page, pick.fileOf);

  if (errors.length) await fail(`${name}: page errors: ${errors.slice(0, 2).join(' | ')}`);
  await page.close();
  return out;
}

// in the page: a node's height, and for each drawn wire on it where the wire ends against its pin, in flow units.
// react flow draws a wire end from the pin boxes it measured, so a stale size shows as an end that moved off its pin
const pinsOf = (p, id) => p.evaluate((nid) => {
  const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nid)}"]`);
  if (!el) return null;
  const c = document.querySelector('.react-flow').getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  const toFlow = (x, y) => ({ x: (x - c.left - m.e) / m.a, y: (y - c.top - m.f) / m.a });
  const pin = (cls) => {
    const r = el.querySelector(`.react-flow__handle.${cls}`)?.getBoundingClientRect();
    return r ? toFlow(r.left + r.width / 2, r.top + r.height / 2) : null;
  };
  const ends = [];
  for (const g of document.querySelectorAll(`[data-wire-src="${CSS.escape(nid)}"], [data-wire-dst="${CSS.escape(nid)}"]`)) {
    const path = g.querySelector('.react-flow__edge-path');
    if (!path) continue;
    const src = g.getAttribute('data-wire-src') === nid;
    const at = src ? path.getPointAtLength(0) : path.getPointAtLength(path.getTotalLength());
    const pc = pin(src ? 'source' : 'target');
    if (pc) ends.push({ wire: `${g.getAttribute('data-wire-src')}>${g.getAttribute('data-wire-dst')}`, end: src ? 'src' : 'dst', dx: Math.round((at.x - pc.x) * 10) / 10, dy: Math.round((at.y - pc.y) * 10) / 10 });
  }
  const t = el.querySelector('[data-node-title]');
  return { height: Math.round(el.getBoundingClientRect().height / m.a), titleHeight: t ? Math.round(t.getBoundingClientRect().height / m.a) : -1, style: el.getAttribute('style'), title: t?.textContent ?? '', ends };
}, id);

// round 2 of part b: a node that only moved keeps the size react flow measured. a node whose title changed while it
// was outside the window must still be measured again: brought into view, its box has grown and its wire ends sit on its pins
const STALE_TITLE = `Stale probe, a title long enough to wrap onto more lines than the one it replaces, so the box of this node grows${', and grows'.repeat(16)}`;
const STALE_END_PX = 1.5;
async function staleStep(name, srv, work, page, fileOf) {
  stage = `${name} row s`;
  await home(page);
  await serverQuiet(srv, page);
  // a node whose height the layout did not fix, so a longer title grows its box
  const cands = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-wire-src], [data-wire-dst]')].flatMap((g) => [g.getAttribute('data-wire-src'), g.getAttribute('data-wire-dst')]))]
    .map((x) => ({ id: x, el: document.querySelector(`.react-flow__node-intent[data-id="${CSS.escape(x)}"], .react-flow__node-constraint[data-id="${CSS.escape(x)}"], .react-flow__node-decision[data-id="${CSS.escape(x)}"]`) }))
    .filter((c) => c.el).map((c) => ({ id: c.id, fixed: c.el.style.height !== '' })).sort((a, b) => a.id.localeCompare(b.id)), null);
  const id = cands.find((c) => !c.fixed && fileOf(c.id) !== undefined)?.id;
  if (!id) await fail(`${name} row s: no drawn spec node with a drawn wire, a spec file and a height of its own: ${JSON.stringify(cands)}`);
  const before = await pinsOf(page, id);
  if (!before || before.ends.length === 0) await fail(`${name} row s: ${id} has no wire end against a pin: ${JSON.stringify(before)}`);
  // the view moves right until the node is outside the window and not drawn, and back the same way after
  const drag = async (dx) => {
    const at = await page.evaluate((w) => {
      const c = document.querySelector('.react-flow').getBoundingClientRect();
      for (let y = c.top + 40; y < c.bottom - 40; y += 20) {
        for (let x = c.left + 20 + Math.max(0, -w); x < c.right - Math.max(0, w) - 20; x += 20) {
          if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
        }
      }
      return null;
    }, dx);
    if (!at) await fail(`${name} row s: no empty spot of the pane to drag ${dx} px from`);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + dx, at.y, { steps: 10 });
    await page.mouse.up();
    await settled(page);
  };
  const viewNow = () => page.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  const v0 = await viewNow();
  let drags = 0;
  for (; drags < 8 && (await page.locator(node(id)).count()) > 0; drags++) await drag(PAN_PX);
  if ((await page.locator(node(id)).count()) > 0) await fail(`${name} row s: ${id} could not be moved outside the window`);
  const file = join(work, fileOf(id));
  const original = readFileSync(file, 'utf8');
  const seen = await page.evaluate(() => window.__graphSeen ?? 0);
  writeFileSync(file, original.replace(/^title: .*$/m, `title: ${STALE_TITLE}`));
  try {
    await page.waitForFunction((v) => (window.__graphSeen ?? 0) > v && window.__graphPulls === 0, seen, { timeout: 30000 });
    await settled(page);
    await page.waitForTimeout(300);
    const offscreen = (await page.locator(node(id)).count()) === 0;
    if (!offscreen) await fail(`${name} row s: ${id} was drawn when the update had landed, so the step proves nothing`);
    const v1 = await viewNow();
    for (let i = 0; i < drags; i++) await drag(-PAN_PX);
    const back = await page.locator(node(id)).waitFor({ timeout: 10000 }).then(() => true, () => false);
    if (!back) await fail(`${name} row s: ${id} not drawn after the view came back. ${drags} drags, view ${v0} to ${v1} to ${await viewNow()}, ${await page.locator('.react-flow__node').count()} nodes drawn`);
    await settled(page);
    const after = await pinsOf(page, id);
    const moved = after.ends.map((e) => {
      const b = before.ends.find((x) => x.wire === e.wire && x.end === e.end);
      return { ...e, off: b ? Math.round(Math.hypot(e.dx - b.dx, e.dy - b.dy) * 10) / 10 : null };
    });
    console.log(`row s ${name} - ${id} retitled outside the window: height ${before.height} to ${after.height}, wire ends against pins before ${JSON.stringify(before.ends)}, after ${JSON.stringify(moved)}`);
    if (!after.title.includes(STALE_TITLE.slice(0, 30))) await fail(`${name} row s: ${id} does not show the new title: ${after.title}`);
    if (after.height <= before.height) await fail(`${name} row s: the new title did not grow the box of ${id} (${before.height} to ${after.height}), so the step proves nothing. title ${before.titleHeight} to ${after.titleHeight}, style ${before.style} to ${after.style}`);
    if (moved.length !== before.ends.length || moved.some((e) => e.off === null || e.off > STALE_END_PX)) await fail(`${name} row s: a wire end of ${id} is off its pin after the update: ${JSON.stringify(moved)}`);
    console.log(`  ok stale size ${name}: the box grew and ${moved.length} wire ends sit on the pins as before (within ${STALE_END_PX})`);
  } finally {
    writeFileSync(file, original);
  }
  await page.waitForFunction((nid) => !document.querySelector(`.react-flow__node[data-id="${CSS.escape(nid)}"] [data-node-title]`)?.textContent.includes('Stale probe'), id, { timeout: 30000 }).catch(() => {});
  await serverQuiet(srv, page);
}

// the table, the values the budget reads, and the budget's verdicts
function valuesOf(g) {
  const { a, c, d, e, f } = g.rows;
  const most = (xs, k) => Math.max(...xs.map((x) => x[k]));
  return {
    times: {
      'select median ms': [median(a.selects.map((s) => s.select)), a.load],
      'unfold median ms': [median(c.unfolds.map((s) => s.settle)), c.load],
      'fold median ms': [median(c.folds.map((s) => s.settle)), c.load],
      'open median ms': [median(d.opens.map((s) => s.settle)), d.load],
      'close median ms': [median(d.closes.map((s) => s.settle)), d.load],
      'update median ms': [median(e.updates.map((s) => s.update)), e.load],
      'write to label median ms': [median(e.updates.map((s) => s.whole)), e.load],
      'longest frame ms': [f.longest, f.load],
    },
    counts: {
      'node renders per select': most(a.selects, 'nodes'),
      'wire renders per select': most(a.selects, 'wires'),
      'node renders per unfold': most(c.unfolds, 'nodes'),
      'wire renders per unfold': most(c.unfolds, 'wires'),
      'node renders per fold': most(c.folds, 'nodes'),
      'wire renders per fold': most(c.folds, 'wires'),
      'node renders per open': most(d.opens, 'nodes'),
      'wire renders per open': most(d.opens, 'wires'),
      'node renders per close': most(d.closes, 'nodes'),
      'wire renders per close': most(d.closes, 'wires'),
      'node renders per update': most(e.updates, 'nodes'),
      'wire renders per update': most(e.updates, 'wires'),
      'bytes per update': most(e.updates, 'bytes'),
    },
  };
}
function table(g) {
  const { a, c, d, e, f } = g.rows;
  const l = (x) => `${x.load[0] ?? '?'}/${x.load[1] ?? '?'}`;
  const rows = [
    ['row', 'median ms', 'worst ms', 'node renders', 'wire renders', 'drawn nodes', 'drawn wires', 'cpu %'],
    ['a select', median(a.selects.map((s) => s.select)), Math.max(...a.selects.map((s) => s.select)), spread(a.selects.map((s) => s.nodes)), spread(a.selects.map((s) => s.wires)), spread(a.selects.map((s) => s.drawnNodes)), spread(a.selects.map((s) => s.drawnWires)), l(a)],
    ['b settle after select', median(a.selects.map((s) => s.settle)), Math.max(...a.selects.map((s) => s.settle)), '', '', '', '', l(a)],
    ['c unfold', median(c.unfolds.map((s) => s.settle)), Math.max(...c.unfolds.map((s) => s.settle)), spread(c.unfolds.map((s) => s.nodes)), spread(c.unfolds.map((s) => s.wires)), spread(c.unfolds.map((s) => s.drawnNodes)), spread(c.unfolds.map((s) => s.drawnWires)), l(c)],
    ['c fold', median(c.folds.map((s) => s.settle)), Math.max(...c.folds.map((s) => s.settle)), spread(c.folds.map((s) => s.nodes)), spread(c.folds.map((s) => s.wires)), spread(c.folds.map((s) => s.drawnNodes)), spread(c.folds.map((s) => s.drawnWires)), l(c)],
    ['d open', median(d.opens.map((s) => s.settle)), Math.max(...d.opens.map((s) => s.settle)), spread(d.opens.map((s) => s.nodes)), spread(d.opens.map((s) => s.wires)), spread(d.opens.map((s) => s.drawnNodes)), spread(d.opens.map((s) => s.drawnWires)), l(d)],
    ['d close', median(d.closes.map((s) => s.settle)), Math.max(...d.closes.map((s) => s.settle)), spread(d.closes.map((s) => s.nodes)), spread(d.closes.map((s) => s.wires)), spread(d.closes.map((s) => s.drawnNodes)), spread(d.closes.map((s) => s.drawnWires)), l(d)],
    [`e update (server ${median(e.updates.map((s) => s.server))}, write to label ${median(e.updates.map((s) => s.whole))}, ${spread(e.updates.map((s) => s.bytes))} B per update, fetch ${median(e.updates.map((s) => s.fetch))}, parse ${median(e.updates.map((s) => s.parse))})`, median(e.updates.map((s) => s.update)), Math.max(...e.updates.map((s) => s.update)), spread(e.updates.map((s) => s.nodes)), spread(e.updates.map((s) => s.wires)), spread(e.updates.map((s) => s.drawnNodes)), spread(e.updates.map((s) => s.drawnWires)), l(e)],
    [`f pan (${f.long} of ${f.frames} frames over ${LONG_FRAME_MS})`, '', f.longest, '', '', '', '', l(f)],
  ];
  return rows.map((r) => `| ${r.join(' | ')} |`).join('\n').replace(/\n/, `\n|${rows[0].map(() => ' --- ').join('|')}|\n`);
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
  const results = [];

  // the calculator example with 40 canned proposals in its concept and 2 with none
  if (only !== 'repo') {
    const work = mkdtempSync(join(tmpdir(), 'intentgraph-speed-'));
    works.push(work);
    cpSync(fixture, work, { recursive: true });
    writeInfer(work, [
      ...Array.from({ length: IN_CONCEPT }, (_, i) => row(`inf-c${String(i).padStart(2, '0')}`, `Proposal ${i + 1} for the calculator`)),
      ...Array.from({ length: NO_CONCEPT }, (_, i) => row(`inf-l${i}`, `Loose proposal ${i + 1}`, { belongs_under: null })),
    ]);
    const srv = await startServer('server-example', work, false);
    results.push(await runGraph('example', srv, work, {
      // the intent with the most code that is drawn
      intentWithCode: async (p) => {
        const id = await p.evaluate(() => [...document.querySelectorAll('[data-nest-toggle]')].map((t) => ({ id: t.closest('.react-flow__node').getAttribute('data-id'), n: Number(t.getAttribute('data-nest-count')) })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))[0]?.id ?? null);
        if (!id) await fail('example: no intent with code drawn');
        return id;
      },
      labelTarget: async () => ({ id: 'intent-adds-numbers', file: 'spec/intents/adds-numbers.md' }),
    }));
    if (!(await stopServer(srv))) await fail('example server did not stop');
  }

  // a copy of this repo with the main checkout's proposals report
  if (only !== 'example') {
    const mainRoot = existsSync(join(root, '.runs', 'infer', 'latest.json')) ? root : resolve(root, '..', '..');
    const latest = join(mainRoot, '.runs', 'infer', 'latest.json');
    if (!existsSync(latest)) await fail('no proposals report in the main checkout, the repo graph cannot run');
    const named = String(JSON.parse(readFileSync(latest, 'utf8')).report ?? '');
    const reportPath = isAbsolute(named) ? named : join(mainRoot, named);
    const rwork = mkdtempSync(join(tmpdir(), 'intentgraph-speed-repo-'));
    works.push(rwork);
    const tarFile = join(rwork, '..', `${basename(rwork)}.tar`);
    works.push(tarFile);
    const arch = spawnSync('git', ['archive', '--format=tar', '-o', tarFile, REPO_AT], { cwd: root, encoding: 'utf8' });
    if (arch.status !== 0) await fail(`git archive ${REPO_AT} failed: ${arch.stderr}`);
    // windows' own tar, a unix tar from git takes C: for a host
    const tarExe = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : 'tar';
    const untar = spawnSync(tarExe, ['-xf', tarFile, '-C', rwork], { encoding: 'utf8' });
    if (untar.status !== 0) await fail(`tar of ${REPO_AT} failed: ${untar.stderr}`);
    mkdirSync(join(rwork, '.runs', 'infer', 'run-real'), { recursive: true });
    cpSync(reportPath, join(rwork, '.runs', 'infer', 'run-real', 'report.json'));
    writeFileSync(join(rwork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'copied', report: '.runs/infer/run-real/report.json' }));
    // --write for the accept that row d may need
    const rsrv = await startServer('server-repo', rwork, true);
    // spec files by id, to change one title on disk
    const fileOf = new Map();
    for (const dir of ['intents', 'constraints', 'decisions']) {
      for (const f of readdirSync(join(rwork, 'spec', dir)).filter((x) => x.endsWith('.md'))) {
        const id = /^id: (.+)$/m.exec(readFileSync(join(rwork, 'spec', dir, f), 'utf8'))?.[1]?.trim();
        if (id) fileOf.set(id, `spec/${dir}/${f}`);
      }
    }
    results.push(await runGraph('repo', rsrv, rwork, {
      intentWithCode: async (p) => {
        const id = await p.evaluate(() => [...document.querySelectorAll('[data-nest-toggle]')].map((t) => ({ id: t.closest('.react-flow__node').getAttribute('data-id'), n: Number(t.getAttribute('data-nest-count')) })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))[0]?.id ?? null);
        if (id) return id;
        // no declared intent of this repo lists code yet: accept the proposal that cites the most code, as e2e-nested does
        const graph = await (await fetch(new URL('graph.json', rsrv.url))).json();
        const found = new Map();
        for (const e of graph.edges) if (e.kind === 'realizes') found.set(e.dst, (found.get(e.dst) ?? 0) + 1);
        const pick = graph.nodes.filter((n) => n.inferred && (found.get(n.id) ?? 0) > 0).sort((a, b) => (found.get(b.id) ?? 0) - (found.get(a.id) ?? 0) || a.id.localeCompare(b.id))[0];
        if (!pick) await fail('repo: no intent with code and no proposal that cites code');
        const acc = await p.evaluate(async (pid) => { const r = await fetch(`/api/inferred/accept?id=${encodeURIComponent(pid)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-intentgraph-token': window.__INTENTGRAPH_LIVE__.token }, body: '{}' }); return { status: r.status, body: await r.json() }; }, pick.id);
        if (acc.status !== 201) await fail(`repo: accept of ${pick.id} answered ${acc.status}`);
        await p.locator(`${node(acc.body.id)} [data-nest-toggle]`).waitFor({ timeout: 60000 });
        await home(p);
        await serverQuiet(rsrv, p);
        return acc.body.id;
      },
      fileOf: (id) => fileOf.get(id),
      // the first drawn intent, in id order, with a spec file
      labelTarget: async (p) => {
        const ids = await p.evaluate(() => [...document.querySelectorAll('.react-flow__node.react-flow__node-intent')].map((e) => e.getAttribute('data-id')).sort());
        const id = ids.find((x) => fileOf.has(x));
        if (!id) await fail('repo: no drawn intent with a spec file');
        return { id, file: fileOf.get(id) };
      },
    }));
    if (!(await stopServer(rsrv))) await fail('repo server did not stop');
  }

  writeFileSync(join(runDir, 'result.json'), JSON.stringify(results, null, 2));
  const bad = [];
  for (const g of results) {
    console.log(`\n${g.graph}\n${table(g)}`);
    const v = valuesOf(g);
    for (const t of TARGETS) {
      const [ms, ld] = v.times[t.what];
      const most = Math.max(...ld.map((x) => x ?? 0));
      const met = ms <= t.ms;
      console.log(`  ${g.graph} ${t.row} ${t.what} ${ms}, target ${t.ms}: ${met ? 'met' : 'not met'} (cpu up to ${most}%)`);
      if (budget && ms > TIME_FAIL_TIMES * t.ms && most < TIME_FAIL_BELOW_LOAD) bad.push(`${g.graph} ${t.what} ${ms} over ${TIME_FAIL_TIMES} times ${t.ms} at cpu ${most}%`);
    }
    for (const lim of LIMITS.filter((x) => x.graph === g.graph)) {
      const n = v.counts[lim.what];
      console.log(`  ${g.graph} ${lim.row} ${lim.what} ${n}, limit ${lim.max ?? 'none yet'}`);
      if (budget && (lim.max === null || n > lim.max)) bad.push(`${g.graph} ${lim.what} ${n} over limit ${lim.max}`);
    }
  }
  // a live update inside a measured click would add renders the click did not cause
  for (const g of results) {
    const { a, c, d } = g.rows;
    const hit = [...a.selects, ...c.unfolds, ...c.folds, ...d.opens, ...d.closes].filter((x) => x.graphEvents > 0).length;
    if (hit) { console.log(`  ${g.graph}: ${hit} click(s) had a live update inside the window`); if (budget) bad.push(`${g.graph} ${hit} click(s) had a live update inside the window, their counts are not the click's`); }
  }
  const note = `${results.map((g) => g.graph).join(' and ')}, ${budget ? `${bad.length} over budget` : 'measured, no budget'}, results in ${relative(root, runDir).split('\\').join('/')}`;
  if (bad.length) await fail(`${note}: ${bad.slice(0, 3).join(' | ')}`);
  await finish(true, note);
} catch (e) {
  await fail(`crashed at ${stage}: ${String((e && e.message) || e).split('\n')[0]}`);
}
