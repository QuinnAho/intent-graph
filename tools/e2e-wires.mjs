#!/usr/bin/env node
// measures the wires on the live page. usage: node tools/e2e-wires.mjs [--no-build] [--baseline]
// serves a temp copy of the fixture, then this repo, then the fixture with 40 folded proposals (lane 12)
// through the live server, opens each page
// headless at its first view and samples 40 points along every drawn wire. it counts samples
// inside a node box that is not an end of the wire and not a box holding an end, and wire ends
// farther than 6 px (flow units) from a visible pin. also the share of wires that run left to
// right and the time from page load to a laid-out graph. writes frames under .runs/e2e-wires.
// --baseline only prints the numbers, it never fails on them.
// prints one line per page, then PASS|FAIL e2e-wires (time) - note. exit 0 only on pass.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const baseline = args.includes('--baseline');
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-wires', stamp);
mkdirSync(runDir, { recursive: true });

// the crossing count measured on night-1 before this lane, see the lane note "Results"
const BEFORE = { repoCrossSamples: 105 };
// limits from the lane note's acceptance checks
const SAMPLES = 40;
const LOOSE_PX = 6;
const MAX_CROSS_WIRE_SHARE = 0.05;
const MIN_CROSS_CUT = 0.8;
const MIN_LTR_SHARE = 0.9;
// a generous cap, not a number from another day times 1.5: a busy machine doubled the time and
// failed the gate. measured 1.6 to 2.0 s quiet and up to 4.7 s with every core taken by other
// programs. a ratio to the fixture page of the same run was tried and dropped: it moved from 5 to
// 12 with load, because laying out the repo is cpu work and loading the fixture mostly is not.
const MAX_LOAD_MS = 10000;
const LOAD_RUNS = 3;

const fixture = join(root, 'tests', 'fixtures', 'live-workspace');
const cli = join(root, 'packages', 'skill', 'src', 'live', 'cli.ts');
const webDir = join(root, 'packages', 'webview', 'dist');
let work = null;
let server = null;
let browser = null;
const testPids = new Set();

function killServer() {
  if (!server || server.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' });
  else server.kill('SIGKILL');
}
async function finish(ok, note) {
  if (browser) await browser.close().catch(() => {});
  killServer();
  if (work) rmSync(work, { recursive: true, force: true });
  writeFileSync(join(root, '.runs', 'e2e-wires', 'latest.json'), JSON.stringify({ result: ok ? 'PASS' : 'FAIL', note, seconds: secs(), runDir }, null, 2));
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-wires (${secs()}s) - ${note}`);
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
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function startServer(dir, name) {
  const port = await freePort();
  const log = createWriteStream(join(runDir, `server-${name}.log`));
  const lines = [];
  server = spawn(process.execPath, ['--import', 'tsx', cli, '--root', dir, '--port', String(port), '--web', webDir], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  server.stdout.on('data', (d) => {
    log.write(d);
    buf += d.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    for (const l of parts) {
      lines.push(l);
      const m = /tests started pid (\d+)/.exec(l);
      if (m) testPids.add(Number(m[1]));
    }
  });
  server.stderr.on('data', (d) => log.write(d));
  const until = Date.now() + 90000;
  while (Date.now() < until && server.exitCode === null) {
    const hit = lines.find((l) => l.startsWith('live: '));
    if (hit) return hit.slice('live: '.length).trim();
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}
async function stopServer() {
  if (!server || server.exitCode !== null) return true;
  const exited = new Promise((ok) => server.once('exit', () => ok(true)));
  server.stdin.write('stop\n');
  const ok = await Promise.race([exited, new Promise((r) => setTimeout(() => r(false), 10000))]);
  server = null;
  return ok;
}

// waits for a laid-out, measured graph and returns ms since navigation start
async function loadGraph(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => {
    const nodes = document.querySelectorAll('.react-flow__node');
    if (nodes.length === 0) return false;
    return [...nodes].every((n) => getComputedStyle(n).visibility !== 'hidden');
  }, null, { timeout: 60000, polling: 'raf' });
  return page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now()))))));
}

// runs in the page. everything in screen px, converted to flow units by the zoom.
// overLabel counts samples inside a leaf node or any node's header where the wire, not the node,
// is on top. a box's own padding is left out, the wires of its children run there by design.
// inView counts only ends inside the window, for views where some nodes are off screen.
function measureInPage({ parents, ends, samples, loosePx, inView }) {
  const vp = document.querySelector('.react-flow__viewport');
  const zoom = Number(/scale\(([\d.e-]+)\)/.exec(vp?.style.transform ?? '')?.[1] ?? 1);
  const boxes = [...document.querySelectorAll('.react-flow__node')].map((el) => ({ id: el.getAttribute('data-id'), r: el.getBoundingClientRect() }));
  const pins = [...document.querySelectorAll('.react-flow__handle')]
    .filter((h) => {
      const s = getComputedStyle(h);
      const r = h.getBoundingClientRect();
      return Number(s.opacity) > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0;
    })
    .map((h) => h.getBoundingClientRect());
  const up = (id) => {
    const out = new Set();
    let cur = id;
    for (let i = 0; cur && i < 50; i++) { out.add(cur); cur = parents[cur]; }
    return out;
  };
  const distToRect = (p, r) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
  const inside = (p, r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  const holders = new Set(Object.values(parents));
  const labels = [
    ...boxes.filter((b) => !holders.has(b.id)).map((b) => b.r),
    ...[...document.querySelectorAll('[data-node-header]')].map((h) => h.getBoundingClientRect()),
  ];
  // lane 20: on screen is inside the canvas. beside the dock the canvas ends before the window does
  const cv = document.querySelector('.react-flow').getBoundingClientRect();
  const onScreen = (p) => p.x >= cv.left && p.y >= 0 && p.x <= cv.right && p.y <= innerHeight;
  const res = { wires: 0, crossSamples: 0, crossWires: 0, looseEnds: 0, ltr: 0, overLabel: 0, crossedBy: {}, loose: [] };
  for (const g of document.querySelectorAll('.react-flow__edge')) {
    const id = g.getAttribute('data-id');
    const path = g.querySelector('path.react-flow__edge-path') ?? g.querySelector('path');
    if (!path) continue;
    const m = path.getScreenCTM();
    const len = path.getTotalLength();
    if (!m || !(len > 0)) continue;
    res.wires += 1;
    const at = (l) => { const q = path.getPointAtLength(l); return { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f }; };
    const end = ends[id];
    const skip = new Set([...(end ? up(end[0]) : []), ...(end ? up(end[1]) : [])]);
    let crossed = 0;
    for (let i = 0; i < samples; i++) {
      const p = at((len * i) / (samples - 1));
      if (onScreen(p) && labels.some((r) => inside(p, r))) {
        const top = document.elementFromPoint(p.x, p.y);
        if (top && top.closest('.react-flow__edge')) res.overLabel += 1;
      }
      const hit = boxes.find((b) => !skip.has(b.id) && inside(p, b.r));
      if (hit) {
        crossed += 1;
        res.crossedBy[hit.id] = (res.crossedBy[hit.id] ?? 0) + 1;
      }
    }
    res.crossSamples += crossed;
    if (crossed > 0) res.crossWires += 1;
    const a = at(0);
    const b = at(len);
    if (b.x > a.x) res.ltr += 1;
    for (const p of [a, b]) {
      if (inView && !onScreen(p)) continue;
      const d = pins.length ? Math.min(...pins.map((r) => distToRect(p, r))) / zoom : Infinity;
      if (d > loosePx) {
        res.looseEnds += 1;
        if (res.loose.length < 5) res.loose.push(`${id} ${Math.round(d)}`);
      }
    }
  }
  res.zoom = zoom;
  res.nodes = boxes.length;
  res.pins = pins.length;
  return res;
}

async function measurePage(browser, url, name, errors) {
  const graph = await (await fetch(new URL('graph.json', url))).json();
  const kindOf = new Map(graph.nodes.map((n) => [n.id, n.kind]));
  const parents = {};
  for (const n of graph.nodes) if (n.parent_id && kindOf.get(n.parent_id) === 'concept') parents[n.id] = n.parent_id;
  const ends = {};
  for (const e of graph.edges) ends[e.id] = [e.src, e.dst];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // lane 20: the details dock takes 380 px of a 1280 px window, and these counts are of the wires drawn in view.
  // they are about the layout, so they run with the dock folded to its rail, the canvas as wide as before less 28 px
  await page.addInitScript(() => localStorage.setItem('intentgraph.dock.folded', '1'));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url || '')) errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`));
  const loads = [];
  for (let i = 0; i < (name === 'repo' ? LOAD_RUNS : 1); i++) loads.push(await loadGraph(page, url));
  loads.sort((a, b) => a - b);
  const loadMs = loads[Math.floor(loads.length / 2)];
  // lane 17: the first view starts readable and may hold part of the graph, F shows all of it
  await page.keyboard.press('f');
  await page.waitForTimeout(600);
  const m = await page.evaluate(measureInPage, { parents, ends, samples: SAMPLES, loosePx: LOOSE_PX, inView: false });
  m.loadMs = loadMs;
  m.graphEdges = graph.edges.length;
  return { page, m, parents, ends };
}

function describe(name, m) {
  const ltr = m.wires ? Math.round((100 * m.ltr) / m.wires) : 100;
  const crossShare = m.wires ? Math.round((1000 * m.crossWires) / m.wires) / 10 : 0;
  const top = Object.entries(m.crossedBy).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}:${v}`).join(' ');
  return `${name}: ${m.wires} wires drawn of ${m.graphEdges}, ${m.crossSamples} crossing samples on ${m.crossWires} wires (${crossShare}%), ${m.looseEnds} loose ends, ${m.overLabel} samples over a node, ${ltr}% left to right, laid out in ${m.loadMs} ms, ${m.nodes} nodes, ${m.pins} pins, zoom ${m.zoom.toFixed(2)}${top ? `, most crossed ${top}` : ''}${m.loose.length ? `, loose ${m.loose.join(' ')}` : ''}`;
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
  const problems = [];

  // 1 the fixture: its marks frame and one node selected
  work = mkdtempSync(join(tmpdir(), 'intentgraph-wires-'));
  cpSync(fixture, work, { recursive: true });
  let url = await startServer(work, 'fixture');
  if (!url) await fail(`fixture server did not start, see ${runDir}`);
  const fx = await measurePage(browser, url, 'fixture', errors);
  await fx.page.waitForFunction(() => document.querySelector('[data-check-status="verified"]'), null, { timeout: 30000 }).catch(() => {});
  await fx.page.waitForTimeout(400);
  await fx.page.screenshot({ path: join(runDir, 'c-fixture-marks.jpg'), type: 'jpeg', quality: 85 });
  const pick = fx.page.locator('.react-flow__node[data-id="intent-adds-numbers"]');
  if (await pick.count()) {
    await pick.click();
    await fx.page.waitForTimeout(500);
    await fx.page.screenshot({ path: join(runDir, 'd-fixture-selected.jpg'), type: 'jpeg', quality: 85 });
  }
  console.log(`ok ${describe('fixture', fx.m)}`);
  if (fx.m.crossSamples > 0) problems.push(`fixture has ${fx.m.crossSamples} crossing samples`);
  if (fx.m.looseEnds > 0) problems.push(`fixture has ${fx.m.looseEnds} loose ends`);
  if (fx.m.overLabel > 0) problems.push(`fixture has ${fx.m.overLabel} wire samples drawn over a node`);
  if (fx.m.wires && fx.m.ltr / fx.m.wires < MIN_LTR_SHARE) problems.push(`fixture ${fx.m.ltr}/${fx.m.wires} left to right`);
  await fx.page.close();
  if (!(await stopServer())) await fail('fixture server did not stop');

  // 2 this repo, read only. its first view and a zoomed view.
  url = await startServer(root, 'repo');
  if (!url) await fail(`repo server did not start, see ${runDir}`);
  const rp = await measurePage(browser, url, 'repo', errors);
  await rp.page.screenshot({ path: join(runDir, 'a-repo-fit.jpg'), type: 'jpeg', quality: 85 });
  const vp = rp.page.viewportSize();
  await rp.page.mouse.move(vp.width * 0.35, vp.height * 0.4);
  for (let i = 0; i < 4; i++) { await rp.page.mouse.wheel(0, -200); await rp.page.waitForTimeout(120); }
  await rp.page.waitForTimeout(500);
  await rp.page.screenshot({ path: join(runDir, 'b-repo-zoomed.jpg'), type: 'jpeg', quality: 85 });
  const zm = await rp.page.evaluate(measureInPage, { parents: rp.parents, ends: rp.ends, samples: SAMPLES, loosePx: LOOSE_PX, inView: true });
  console.log(`ok ${describe('repo', rp.m)}`);
  console.log(`ok repo zoomed: ${zm.wires} wires, ${zm.looseEnds} loose ends on screen, ${zm.overLabel} samples over a node at zoom ${zm.zoom.toFixed(2)}`);
  if (zm.looseEnds > 0) problems.push(`zoomed repo has ${zm.looseEnds} loose ends on screen`);
  if (zm.overLabel > 0) problems.push(`zoomed repo has ${zm.overLabel} wire samples drawn over a node`);

  // back at the first view: hovering, then selecting, the source of a drawn wire lights its wires and no other
  await loadGraph(rp.page, url);
  // lane 17: F shows all of the graph, as the first view did before
  await rp.page.keyboard.press('f');
  await rp.page.waitForTimeout(400);
  const lit = () => rp.page.evaluate(() => [...document.querySelectorAll('.react-flow__edge')].map((g) => `${g.getAttribute('data-id')}=${g.querySelector('[data-wire-lit]')?.getAttribute('data-wire-lit')}`));
  const firstWire = await rp.page.evaluate(() => document.querySelector('.react-flow__edge')?.getAttribute('data-id') ?? null);
  if (firstWire && rp.ends[firstWire]) {
    const src = rp.ends[firstWire][0];
    const own = new Set(Object.entries(rp.ends).filter(([, v]) => v[0] === src || v[1] === src).map(([k]) => k));
    const check = (list, how) => {
      const wrong = list.filter((s) => { const [id, v] = s.split('='); return (v === 'true') !== own.has(id); });
      if (wrong.length) problems.push(`${how} ${src}: wires lit wrong ${wrong.slice(0, 3).join(' ')}`);
    };
    const idle = (await lit()).filter((s) => s.endsWith('=true'));
    if (idle.length) problems.push(`${idle.length} wires lit with nothing hovered`);
    const node = rp.page.locator(`.react-flow__node[data-id="${src}"]`);
    await node.hover();
    await rp.page.waitForTimeout(200);
    check(await lit(), 'hover');
    await node.click();
    await rp.page.mouse.move(2, 2);
    await rp.page.waitForTimeout(400);
    check(await lit(), 'select');
    await rp.page.screenshot({ path: join(runDir, 'e-repo-selected.jpg'), type: 'jpeg', quality: 85 });
    console.log(`ok repo highlight: hover and select on ${src} light its ${own.size} wire(s) and no other`);
  } else problems.push('no drawn wire on the repo page to check the highlight');
  await rp.page.close();
  if (!(await stopServer())) await fail('repo server did not stop');

  // 3 lane 12: the fixture with a canned report of 40 proposals in its one concept, which the wires of
  // its intents come into. folded, no wire may cross a box. unfolded, the number is only printed.
  const foldWork = mkdtempSync(join(tmpdir(), 'intentgraph-wires-fold-'));
  cpSync(fixture, foldWork, { recursive: true });
  const proposals = Array.from({ length: 40 }, (_, i) => ({ id: `inf-w${i}`, folder: 'src', title: `Proposal ${i + 1} for the calculator`, body: 'Canned.', anchors: ['src/math.ts'], belongs_under: 'concept-calculator', restates: null, confidence: 'inferred', planned: false, code_hash: `hash-w${i}` }));
  mkdirSync(join(foldWork, '.runs', 'infer', 'run-1'), { recursive: true });
  writeFileSync(join(foldWork, '.runs', 'infer', 'run-1', 'report.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: { incomplete: false, stopped: null, proposals } }));
  writeFileSync(join(foldWork, '.runs', 'infer', 'latest.json'), JSON.stringify({ result: 'PASS', seconds: 0, note: 'canned', report: '.runs/infer/run-1/report.json' }));
  url = await startServer(foldWork, 'fold');
  if (!url) await fail(`fold server did not start, see ${runDir}`);
  const fd = await measurePage(browser, url, 'fold', errors);
  await fd.page.screenshot({ path: join(runDir, 'f-fold-folded.jpg'), type: 'jpeg', quality: 85 });
  const inferredShown = await fd.page.evaluate(() => document.querySelectorAll('[data-inferred]').length);
  console.log(`ok ${describe('40 folded', fd.m)}, ${inferredShown} proposals drawn`);
  if (fd.m.crossSamples > 0) problems.push(`40 folded has ${fd.m.crossSamples} crossing samples`);
  if (inferredShown > 0) problems.push(`40 folded draws ${inferredShown} proposals`);
  if (await fd.page.locator('[data-legend]').count()) { await fd.page.locator('[data-legend-button]').click(); await fd.page.waitForTimeout(400); }
  await fd.page.locator('[data-fold-row="concept-calculator"]').click();
  await fd.page.waitForFunction(() => document.querySelectorAll('[data-inferred]').length > 0, null, { timeout: 10000 }).catch(() => {});
  await fd.page.keyboard.press('f');
  await fd.page.waitForTimeout(700);
  const un = await fd.page.evaluate(measureInPage, { parents: fd.parents, ends: fd.ends, samples: SAMPLES, loosePx: LOOSE_PX, inView: false });
  un.loadMs = 0;
  un.graphEdges = fd.m.graphEdges;
  await fd.page.screenshot({ path: join(runDir, 'g-fold-unfolded.jpg'), type: 'jpeg', quality: 85 });
  console.log(`measured ${describe('40 unfolded', un)} (no pass or fail)`);
  await fd.page.close();
  if (!(await stopServer())) await fail('fold server did not stop');
  rmSync(foldWork, { recursive: true, force: true });

  const m = rp.m;
  if (m.looseEnds > 0) problems.push(`repo has ${m.looseEnds} loose ends`);
  if (m.overLabel > 0) problems.push(`repo has ${m.overLabel} wire samples drawn over a node`);
  if (m.wires && m.crossWires / m.wires > MAX_CROSS_WIRE_SHARE) problems.push(`repo ${m.crossWires}/${m.wires} wires cross a box`);
  if (BEFORE.repoCrossSamples > 0 && m.crossSamples > BEFORE.repoCrossSamples * (1 - MIN_CROSS_CUT)) problems.push(`repo crossing samples ${m.crossSamples}, before ${BEFORE.repoCrossSamples}`);
  if (m.wires && m.ltr / m.wires < MIN_LTR_SHARE) problems.push(`repo ${m.ltr}/${m.wires} left to right`);
  if (m.loadMs > MAX_LOAD_MS) problems.push(`repo laid out in ${m.loadMs} ms, cap ${MAX_LOAD_MS}`);
  if (BEFORE.repoCrossSamples === 0 && !baseline) problems.push('no before numbers in the script');
  if (errors.length) problems.push(`${errors.length} console error(s): ${errors[0].slice(0, 160)}`);

  // nothing left behind: a killed tree takes a moment to go on windows, so wait up to 5 s
  let left = [...testPids].filter(alive);
  for (let i = 0; i < 25 && left.length; i++) {
    await new Promise((r) => setTimeout(r, 200));
    left = left.filter(alive);
  }
  if (left.length) problems.push(`test processes left after 5 s: ${left.join(', ')}`);

  const summary = `fixture ${fx.m.crossSamples} crossing ${fx.m.looseEnds} loose, 40 folded ${fd.m.crossSamples} crossing, 40 unfolded ${un.crossSamples} measured, repo ${m.crossSamples} crossing on ${m.crossWires}/${m.wires} wires ${m.looseEnds} loose ${m.loadMs} ms, frames in ${runDir}`;
  if (baseline) await finish(true, `baseline only, ${problems.length} problem(s): ${problems.join('; ') || 'none'}. ${summary}`);
  if (problems.length) await fail(`${problems.join('; ')}. ${summary}`);
  await finish(true, summary);
} catch (e) {
  await fail(`crashed: ${String((e && e.message) || e).split('\n')[0]}`);
}
