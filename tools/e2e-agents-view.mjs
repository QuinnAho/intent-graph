#!/usr/bin/env node
// proves "who is working on what" on the page (lane 14). usage: node tools/e2e-agents-view.mjs [--no-build] [--frames]
// copies the fixture to a temp git repo, serves it read-only, and drives the page headless while the script
// makes worktrees and edits files in them: the bar's group, the "at work" marks on the file node, the intent
// and the code row, the list's numbers against /graph.json, pick and clear by click and by keys, two lanes on
// one file, active to idle, a commit, a removal that keeps and then clears a pick, six empty worktrees folded,
// a long task, a lane with 300 files, 900 and 480 px, and no request but GET.
// --frames also writes the lane frames to .runs/frames-lane14, with this repo served read-only for one of them.
// prints one line per step, then PASS|FAIL e2e-agents-view (time) - note. exit 0 only on pass.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const wantFrames = args.includes('--frames');
const t0 = Date.now();
const secs = (from = t0) => Math.round((Date.now() - from) / 100) / 10;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = join(root, '.runs', 'e2e-agents-view', stamp);
const framesDir = join(root, '.runs', 'frames-lane14');
mkdirSync(runDir, { recursive: true });
if (wantFrames) mkdirSync(framesDir, { recursive: true });

// the server polls git every 5 s, a change must reach the page within this
const SHOW_LIMIT_MS = 20000;
const STOP_LIMIT_MS = 10000;
// step 18: a lane with this many files, and how long the page may take to settle after graph.json has it
const BIG_FILES = 300;
const SETTLE_LIMIT_MS = 1500;
// longer than the server's 200 characters and the list's cut, so both cuts show
const LONG_TASK = `Rewrite the adder so it takes any number of operands, keeps the old two operand call working for every caller, and logs nothing. ${'Then tidy the tests. '.repeat(4)}`.trim();
const A = 'lane-a';
const B = 'lane-b';
const MATH = 'code_module:src/math.ts';
const INTENT = 'intent-adds-numbers';

const fixture = join(root, 'tests', 'fixtures', 'live-workspace');
const cli = join(root, 'packages', 'skill', 'src', 'live', 'cli.ts');
const webDir = join(root, 'packages', 'webview', 'dist');
const servers = [];
let base = null;
let work = null;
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
  if (base) rmSync(base, { recursive: true, force: true });
  console.log(`${ok ? 'PASS' : 'FAIL'} e2e-agents-view (${secs()}s) - ${note}`);
  process.exit(ok ? 0 : 1);
}
const fail = (note) => finish(false, note);
process.on('SIGINT', () => void fail('interrupted'));

const ID = ['-c', 'user.name=ig-e2e', '-c', 'user.email=ig-e2e@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false'];
const git = (cwd, ...a) => execFileSync('git', [...ID, ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// the machine is shared, so every timing goes out with the cpu load beside it
function cpuLoad() {
  if (process.platform !== 'win32') return null;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average'], { encoding: 'utf8' });
  const n = Number((r.stdout || '').trim());
  return Number.isFinite(n) ? n : null;
}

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
// read-only: no --write, the page must work without it
async function startServer(name, dir) {
  const port = await freePort();
  const log = createWriteStream(join(runDir, `${name}.log`));
  const proc = spawn(process.execPath, ['--import', 'tsx', cli, '--root', dir, '--port', String(port), '--web', webDir], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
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

const node = (id) => `.react-flow__node[data-id="${id}"]`;
const frame = async (p, name, opts = {}) => {
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 88, ...opts });
  if (wantFrames) await p.screenshot({ path: join(framesDir, `${name}.jpg`), type: 'jpeg', quality: 88, ...opts });
};
const boxOf = (p, id) => p.evaluate((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; }, node(id));
// a close crop around one node, with room above it for the mark. the wheel zooms in on it first and back out after.
const ZOOM_STEPS = 5;
const closeUp = async (p, id, name) => {
  const at = await boxOf(p, id);
  if (!at) return;
  const cx = at.x + at.w / 2;
  const cy = at.y + at.h / 2;
  await p.mouse.move(cx, cy);
  for (let i = 0; i < ZOOM_STEPS; i++) { await p.mouse.wheel(0, -200); await p.waitForTimeout(120); }
  await p.waitForTimeout(400);
  const r = await boxOf(p, id);
  const vp = p.viewportSize();
  const x = Math.max(0, r.x - 40);
  const y = Math.max(0, r.y - 40);
  await frame(p, name, { clip: { x, y, width: Math.max(1, Math.min(vp.width - x, r.w + 80)), height: Math.max(1, Math.min(vp.height - y, r.h + 80)) } });
  await p.mouse.move(cx, cy);
  for (let i = 0; i < ZOOM_STEPS; i++) { await p.mouse.wheel(0, 200); await p.waitForTimeout(120); }
  await p.waitForTimeout(400);
};

// runs in the page: the group, the marks, the rows, the pick
function readView() {
  const g = document.querySelector('[data-bar-count="agents"]');
  const marks = {};
  for (const el of document.querySelectorAll('[data-at-work-place="node"]')) {
    const id = el.closest('.react-flow__node')?.getAttribute('data-id');
    if (id) marks[id] = { state: el.getAttribute('data-at-work'), n: Number(el.getAttribute('data-at-work-count')), text: el.textContent.trim(), title: el.getAttribute('title') ?? '' };
  }
  const looks = {};
  for (const el of document.querySelectorAll('.react-flow__node .ig-node-body[data-pick-look]')) {
    const id = el.closest('.react-flow__node')?.getAttribute('data-id');
    if (id) looks[id] = el.getAttribute('data-pick-look');
  }
  const rows = [...document.querySelectorAll('[data-agent-row]')].map((b) => ({
    lane: b.getAttribute('data-agent-row'),
    state: b.getAttribute('data-agent-state'),
    touched: Number(b.getAttribute('data-agent-touched')),
    pressed: b.getAttribute('aria-pressed') === 'true',
    head: b.querySelector('[data-agent-head]')?.textContent ?? '',
    meta: b.querySelector('[data-agent-meta]')?.textContent ?? '',
    ago: b.querySelector('[data-agent-ago]')?.textContent ?? '',
    files: b.querySelector('[data-agent-files]')?.textContent ?? '',
    touches: b.querySelector('[data-agent-touches]')?.textContent ?? '',
    title: b.getAttribute('title') ?? '',
  }));
  const empty = document.querySelector('[data-agents-list] [data-agents-empty]');
  return {
    group: g ? { tone: g.getAttribute('data-agents-tone'), atWork: Number(g.getAttribute('data-agents-at-work')), text: g.textContent.trim(), expanded: g.getAttribute('aria-expanded') === 'true', title: g.getAttribute('title') ?? '' } : null,
    marks,
    looks,
    rows,
    listOpen: document.querySelector('[data-agents-list]') !== null,
    problemsOpen: document.querySelector('[data-problems-list]') !== null,
    empty: empty ? { n: Number(empty.getAttribute('data-agents-empty')), text: empty.textContent.trim(), names: document.querySelector('[data-agents-empty-names]')?.textContent ?? null } : null,
    view: getComputedStyle(document.querySelector('.react-flow__viewport')).transform,
    active: document.activeElement?.getAttribute('data-agent-row') ?? document.activeElement?.getAttribute('data-bar-count') ?? document.activeElement?.tagName ?? null,
  };
}
// runs in the page: the box of every drawn node
function readSizes() {
  const out = {};
  for (const el of document.querySelectorAll('.react-flow__node')) {
    const b = el.querySelector('.ig-node-body') ?? el;
    out[el.getAttribute('data-id')] = [Math.round(b.offsetWidth), Math.round(b.offsetHeight)];
  }
  return out;
}
// runs in the page: the bar's rows and whether anything is wider than the window
function readFitWidth() {
  const bar = document.querySelector('[data-state-bar]');
  const tops = new Set();
  for (const el of bar.querySelectorAll(':scope > *, :scope > * > *')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0) tops.add(Math.round(r.top + r.height / 2));
  }
  const rows = [...tops].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 8).length;
  const list = document.querySelector('[data-agents-list]')?.getBoundingClientRect();
  const heads = [...document.querySelectorAll('[data-agent-head]')].map((h) => ({ text: h.textContent, cut: h.scrollWidth > h.clientWidth + 1, lines: Math.round(h.getBoundingClientRect().height / 14) }));
  return { rows, barHeight: Math.round(bar.getBoundingClientRect().height), listRight: list ? Math.round(list.right) : null, listWidth: list ? Math.round(list.width) : null, win: innerWidth, docWidth: document.documentElement.scrollWidth, heads };
}

const graph = async (url) => (await fetch(new URL('graph.json', url))).json();
const laneOf = (g, name) => (g.agents ?? []).find((a) => a.lane === name);
// the row words worked out from graph.json alone, the same rules the list must follow
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
function wantFiles(a) {
  if (a.files === 0) return 'no files changed';
  const f = `${a.cut ? 'more than ' : ''}${plural(a.files, 'file')}`;
  return a.uncommitted === 0 ? `${f}, all committed` : `${f}, ${a.uncommitted} not committed`;
}
function wantTouches(g, lane) {
  const hit = g.nodes.filter((n) => (n.activity ?? []).some((t) => t.lane === lane));
  if (hit.length === 0) return 'touches nothing on the graph';
  const words = [['code_module', 'file'], ['intent', 'intent'], ['constraint', 'constraint'], ['decision', 'decision'], ['concept', 'concept']];
  return words.map(([k, w]) => [hit.filter((n) => n.kind === k).length, w]).filter(([n]) => n > 0).map(([n, w]) => plural(n, w)).join(', ');
}

function writeRunLog(lines) {
  mkdirSync(join(work, '.runs', 'run-1'), { recursive: true });
  writeFileSync(join(work, '.runs', 'run-1', 'log.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
}
const addLane = (name) => git(work, 'worktree', 'add', '-q', '-b', name, join(work, '.wt', name));
const laneFile = (name, rel) => join(work, '.wt', name, ...rel.split('/'));
const ago = (min) => new Date(Date.now() - min * 60000);

try {
  if (!args.includes('--no-build')) {
    const b = spawnSync('pnpm --filter @intentgraph/webview build', { cwd: root, shell: true, encoding: 'utf8' });
    writeFileSync(join(runDir, 'webview-build.log'), (b.stdout || '') + (b.stderr || ''));
    if (b.status !== 0) await fail(`webview build failed, see ${join(runDir, 'webview-build.log')}`);
  }
  if (!existsSync(join(webDir, 'index.html'))) await fail('no webview build, drop --no-build');

  base = mkdtempSync(join(tmpdir(), 'intentgraph-agents-view-'));
  work = join(base, 'repo');
  cpSync(fixture, work, { recursive: true });
  writeFileSync(join(work, '.gitignore'), '.wt/\n.runs/\nnode_modules/\n.vite/\n.intentgraph/\n');
  git(work, '-c', 'init.defaultBranch=main', 'init', '-q');
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'start');
  const srv = await startServer('server-fixture', work);
  console.log(`ok server (${secs()}s) - ${srv.url} read-only on a temp git repo`);

  const { chromium } = await import('playwright');
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const methods = new Map();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location().url || '')) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => methods.set(r.method(), (methods.get(r.method()) ?? 0) + 1));
  await page.goto(srv.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-bar-count="agents"]') && document.querySelectorAll('.react-flow__node').length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  // F fits the spec block only, and the canvas draws only what is in view. zoom out with the wheel until
  // the file node below it is drawn too. a click on the empty canvas gives the page the keys afterwards.
  await page.locator('.react-flow__pane').click({ position: { x: 8, y: 8 } });
  await page.mouse.move(720, 450);
  for (let i = 0; i < 12; i++) {
    if (await page.locator(node(MATH)).count()) break;
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(500);
  // the bar's lines at another width, then back to 1440 by 900
  const barAt = async (width) => {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(400);
    const b = await page.evaluate(readFitWidth);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(400);
    return b;
  };
  const waitView = async (what, check, arg) => {
    try {
      await page.waitForFunction(check, arg, { timeout: SHOW_LIMIT_MS, polling: 100 });
    } catch {
      await fail(`${what} did not show within ${SHOW_LIMIT_MS} ms: ${JSON.stringify(await page.evaluate(readView)).slice(0, 600)}`);
    }
    return page.evaluate(readView);
  };

  // 1 no lane: the group says nobody, dimmed, and nothing is marked
  let v = await page.evaluate(readView);
  if (!v.group || v.group.tone !== 'none' || v.group.text !== 'nobody at work' || Object.keys(v.marks).length) await fail(`no lane: ${JSON.stringify(v.group)} marks ${JSON.stringify(v.marks)}`);
  const op = await page.evaluate(() => getComputedStyle(document.querySelector('[data-bar-count="agents"]')).opacity);
  if (!(Number(op) < 1)) await fail(`"nobody at work" is not dimmed, opacity ${op}`);
  const drawn = await page.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((e) => e.getAttribute('data-id')));
  if (!drawn.includes(MATH)) {
    await frame(page, 'debug-first-view');
    await fail(`the file node is not drawn after F: ${drawn.join(', ')}`);
  }
  const bar0 = await page.evaluate(readFitWidth);
  // the older scripts click just under a one-row bar at 1280 on a read-only first visit, so the group must keep it one row
  const bar1280 = await barAt(1280);
  if (bar0.rows !== 1 || bar1280.rows !== 1) await fail(`with nobody at work the bar takes ${bar0.rows} lines at 1440 and ${bar1280.rows} at 1280`);
  console.log(`ok nobody (${secs()}s) - "${v.group.text}" at opacity ${op}, no mark, ${drawn.length} nodes drawn, bar 1 line at 1440 and at 1280`);

  // 2 one active lane changes the file an intent is bound to
  const viewBefore = v.view;
  const sizesBefore = await page.evaluate(readSizes);
  addLane(A);
  writeRunLog([{ lane: A, worktree: `.wt/${A}`, role: 'engineer', model: 'opus', effort: 'high', task: 'make add faster' }]);
  writeFileSync(laneFile(A, 'src/math.ts'), 'export function add(a: number, b: number): number {\n  return b + a;\n}\n');
  v = await waitView('lane a', ([m, i]) => {
    const g = document.querySelector('[data-bar-count="agents"]');
    return g?.getAttribute('data-agents-tone') === 'work' && document.querySelector(`.react-flow__node[data-id="${m}"] [data-at-work-place="node"]`) && document.querySelector(`.react-flow__node[data-id="${i}"] [data-at-work-place="node"]`);
  }, [MATH, INTENT]);
  if (v.group.text !== '1 at work') await fail(`group reads "${v.group.text}", want "1 at work"`);
  if (v.view !== viewBefore) await fail(`the view moved on an update that only brought marks: ${viewBefore} to ${v.view}`);
  const sizesAfter = await page.evaluate(readSizes);
  const grown = Object.keys(sizesBefore).filter((id) => JSON.stringify(sizesBefore[id]) !== JSON.stringify(sizesAfter[id]));
  if (grown.length) await fail(`a mark changed a node's size: ${grown.map((id) => `${id} ${sizesBefore[id]} to ${sizesAfter[id]}`).join(', ')}`);
  const mm = v.marks[MATH];
  const mi = v.marks[INTENT];
  if (mm.state !== 'active' || mm.n !== 1 || mm.text !== 'at work') await fail(`file mark: ${JSON.stringify(mm)}`);
  if (!/^At work: "make add faster" \(lane-a, engineer\) is changing this file, last change (just now|\d+ minutes? ago)\.$/.test(mm.title)) await fail(`file mark title: ${mm.title}`);
  if (!/is changing code this intent is bound to/.test(mi.title)) await fail(`intent mark title: ${mi.title}`);
  if (Object.keys(v.marks).length !== 2) await fail(`marks on ${Object.keys(v.marks).join(', ')}, want the file and the intent`);
  await frame(page, 'f1-one-lane-at-work');
  console.log(`ok one lane (${secs()}s) - "${v.group.text}", marks on ${Object.keys(v.marks).join(' and ')}, view and ${Object.keys(sizesAfter).length} node sizes unchanged, title "${mm.title}"`);

  // 3 the code row of the open intent carries the mark
  await page.locator(`${node(INTENT)} [data-nest-toggle]`).click();
  await page.waitForFunction((i) => document.querySelector(`.react-flow__node[data-id="${i}"] [data-code-rows]`), INTENT, { timeout: SHOW_LIMIT_MS });
  await page.waitForTimeout(400);
  const row = await page.evaluate((i) => [...document.querySelectorAll(`.react-flow__node[data-id="${i}"] [data-code-row]`)].map((r) => ({ raw: r.getAttribute('data-code-raw'), mark: r.querySelector('[data-at-work]')?.textContent ?? null, title: r.querySelector('[data-at-work]')?.getAttribute('title') ?? null })), INTENT);
  const mathRow = row.find((r) => r.raw?.startsWith('src/math.ts'));
  if (!mathRow?.mark || !/is changing this file/.test(mathRow.title ?? '')) await fail(`code row mark: ${JSON.stringify(row)}`);
  await closeUp(page, INTENT, 'f5-open-intent-marked-row');
  await page.locator(`${node(INTENT)} [data-nest-toggle]`).click();
  await page.waitForTimeout(400);
  console.log(`ok code row (${secs()}s) - row ${mathRow.raw} carries "${mathRow.mark}"`);

  // 4 the list: its numbers against graph.json
  await page.locator('[data-bar-count="agents"]').click();
  v = await waitView('the list', () => document.querySelector('[data-agents-list]'));
  let g = await graph(srv.url);
  let la = laneOf(g, A);
  const r0 = v.rows[0];
  if (v.rows.length !== 1 || r0.lane !== A) await fail(`rows: ${JSON.stringify(v.rows)}`);
  if (r0.head !== 'make add faster' || r0.meta !== `${A} · engineer · opus` || r0.files !== wantFiles(la) || r0.touches !== wantTouches(g, A) || r0.state !== 'active') await fail(`row ${JSON.stringify(r0)} against graph.json ${JSON.stringify(la)}, want files "${wantFiles(la)}" touches "${wantTouches(g, A)}"`);
  if (!/^at work, (just now|\d+ minutes? ago)$/.test(r0.ago)) await fail(`row time: "${r0.ago}"`);
  if (!v.group.expanded) await fail('the group does not say it is open');
  await frame(page, 'f2-list-open');
  console.log(`ok list (${secs()}s) - "${r0.head}" "${r0.meta}" "${r0.ago}" "${r0.files}" "${r0.touches}", same as graph.json`);

  // one list at a time: the problems count is 0 here, so its list cannot open. the list must still close on its own.
  // 5 pick and clear by click
  const viewOpen = v.view;
  await page.locator(`[data-agent-row="${A}"]`).click();
  v = await waitView('the pick', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] .ig-node-body`)?.getAttribute('data-pick-look') === 'lit', [MATH]);
  await page.waitForTimeout(500);
  v = await page.evaluate(readView);
  const lit = Object.entries(v.looks).filter(([, l]) => l === 'lit').map(([id]) => id).sort();
  const dim = Object.entries(v.looks).filter(([, l]) => l === 'dim').length;
  if (JSON.stringify(lit) !== JSON.stringify([INTENT, MATH].sort())) await fail(`lit ${lit.join(', ')}, want ${INTENT} and ${MATH}`);
  if (dim === 0) await fail('a pick dimmed nothing');
  if (v.view === viewOpen) await fail('a pick did not move the view to its nodes');
  if (!v.rows[0].pressed) await fail('the picked row does not say so');
  await frame(page, 'f3-lane-picked');
  await page.locator(`[data-agent-row="${A}"]`).click();
  v = await waitView('the clear', () => ![...document.querySelectorAll('.ig-node-body[data-pick-look]')].some((e) => e.getAttribute('data-pick-look') !== 'none'));
  console.log(`ok pick (${secs()}s) - ${lit.length} lit, ${dim} dimmed, the view moved, a second click cleared it`);

  // 15 the keys: Esc closes and the focus goes back, Enter opens with the focus on the first row, Enter picks, Esc clears, Esc closes
  await page.keyboard.press('Escape');
  v = await waitView('Esc close', () => !document.querySelector('[data-agents-list]'));
  if (v.active !== 'agents') await fail(`after Esc the focus is on ${v.active}, want the group`);
  await page.keyboard.press('Enter');
  v = await waitView('Enter open', () => document.querySelector('[data-agents-list]') && document.activeElement?.hasAttribute('data-agent-row'));
  await page.keyboard.press('Enter');
  v = await waitView('Enter pick', () => document.querySelector('[data-agent-row]')?.getAttribute('aria-pressed') === 'true');
  await page.keyboard.press('Escape');
  v = await waitView('Esc clear', () => document.querySelector('[data-agent-row]')?.getAttribute('aria-pressed') === 'false' && document.querySelector('[data-agents-list]'));
  await page.keyboard.press('Escape');
  v = await waitView('Esc close again', () => !document.querySelector('[data-agents-list]'));
  if (v.active !== 'agents') await fail(`after the last Esc the focus is on ${v.active}`);
  console.log(`ok keys (${secs()}s) - Enter opened with the focus on the row, Enter picked, Esc cleared, Esc closed, focus back on the group`);

  // 10 two lanes on one file
  addLane(B);
  writeFileSync(laneFile(B, 'src/math.ts'), 'export function add(a: number, b: number): number {\n  return a + b + 0;\n}\n');
  v = await waitView('two lanes', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] [data-at-work-place="node"]`)?.getAttribute('data-at-work-count') === '2', [MATH]);
  if (v.marks[MATH].text !== '2 at work' || v.group.text !== '2 at work') await fail(`two lanes: mark "${v.marks[MATH].text}", group "${v.group.text}"`);
  if (v.marks[MATH].title.split('\n').length !== 2) await fail(`the mark's title does not name both lanes: ${v.marks[MATH].title}`);
  const bar2 = await barAt(1280);
  if (bar2.rows !== 1) await fail(`with 2 at work the bar takes ${bar2.rows} lines at 1280`);
  await closeUp(page, MATH, 'f4-two-lanes-one-node');
  console.log(`ok two lanes (${secs()}s) - mark "${v.marks[MATH].text}", group "${v.group.text}"`);

  // active to idle: a file time half an hour back makes a lane idle
  utimesSync(laneFile(B, 'src/math.ts'), ago(30), ago(30));
  v = await waitView('b idle', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] [data-at-work-place="node"]`)?.textContent.trim() === '2 lanes', [MATH]);
  if (v.marks[MATH].state !== 'active') await fail(`one of two at work must stay filled: ${JSON.stringify(v.marks[MATH])}`);
  utimesSync(laneFile(A, 'src/math.ts'), ago(30), ago(30));
  v = await waitView('both idle', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] [data-at-work-place="node"]`)?.textContent.trim() === '2 idle', [MATH]);
  if (v.marks[MATH].state !== 'idle' || v.group.text !== '2 idle' || v.group.tone !== 'idle') await fail(`both idle: mark ${JSON.stringify(v.marks[MATH])}, group ${JSON.stringify(v.group)}`);
  const fillOf = (sel) => page.evaluate((s) => { const e = document.querySelector(s); const c = getComputedStyle(e); return { bg: c.backgroundColor, border: c.borderTopStyle }; }, sel);
  const idleLook = await fillOf(`${node(MATH)} [data-at-work-place="node"]`);
  console.log(`ok idle (${secs()}s) - one idle: "2 lanes" filled, both idle: "2 idle" ${idleLook.border} on ${idleLook.bg}, group "${v.group.text}"`);

  // a commit in lane a: at work again, nothing uncommitted
  git(laneFile(A, ''), 'commit', '-q', '-am', 'add the other way round');
  v = await waitView('the commit', () => document.querySelector('[data-bar-count="agents"]')?.textContent.trim() === '1 at work');
  await page.locator('[data-bar-count="agents"]').click();
  v = await waitView('list after commit', () => document.querySelector('[data-agent-row="lane-a"] [data-agent-files]')?.textContent === '1 file, all committed');
  if (v.rows.map((r) => r.lane).join() !== `${A},${B}`) await fail(`after the commit the order is ${v.rows.map((r) => r.lane).join(', ')}, want active ${A} first`);
  console.log(`ok commit (${secs()}s) - "${v.rows[0].files}", ${A} at work first, ${B} idle second`);

  // removal: a pick stays while its lane is there and clears when it is gone
  await page.locator(`[data-agent-row="${A}"]`).click();
  await waitView('pick a', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] .ig-node-body`)?.getAttribute('data-pick-look') === 'lit', [MATH]);
  git(work, 'worktree', 'remove', '--force', join(work, '.wt', B));
  v = await waitView('b removed', ([m]) => document.querySelector(`.react-flow__node[data-id="${m}"] [data-at-work-place="node"]`)?.getAttribute('data-at-work-count') === '1', [MATH]);
  if (v.looks[MATH] !== 'lit') await fail(`the pick did not survive an update while its lane exists: ${JSON.stringify(v.looks)}`);
  git(work, 'worktree', 'remove', '--force', join(work, '.wt', A));
  v = await waitView('a removed', () => document.querySelector('[data-bar-count="agents"]')?.getAttribute('data-agents-tone') === 'none');
  if (Object.values(v.looks).some((l) => l !== 'none') || Object.keys(v.marks).length) await fail(`after the removal: looks ${JSON.stringify(v.looks)} marks ${JSON.stringify(v.marks)}`);
  console.log(`ok removal (${secs()}s) - the pick held while ${A} was there, cleared with it, no mark left`);

  // 8 six empty worktrees fold into one line
  for (let i = 1; i <= 6; i++) addLane(`empty-${i}`);
  await page.waitForFunction(() => document.querySelector('[data-bar-count="agents"]')?.getAttribute('title')?.includes('6 worktrees with no changes'), null, { timeout: SHOW_LIMIT_MS }).catch(() => {});
  v = await page.evaluate(readView);
  if (v.group.text !== 'nobody at work') await fail(`six empty worktrees: group "${v.group.text}"`);
  if (!v.listOpen) await page.locator('[data-bar-count="agents"]').click();
  v = await waitView('the empty line', () => document.querySelector('[data-agents-empty="6"]'));
  if (v.rows.length !== 0 || v.empty.text.indexOf('6 worktrees with no changes') !== 0) await fail(`empty line: ${JSON.stringify(v.empty)} rows ${v.rows.length}`);
  await page.locator('[data-agents-list] [data-agents-empty]').click();
  v = await waitView('the names', () => document.querySelector('[data-agents-empty-names]'));
  if (!['1', '2', '3', '4', '5', '6'].every((n) => v.empty.names.includes(`empty-${n}`))) await fail(`names: ${v.empty.names}`);
  console.log(`ok empty (${secs()}s) - "${v.empty.text}", a click shows ${v.empty.names}`);

  // 7 and 18: a long task, and a lane with 300 files
  addLane('lane-long');
  addLane('lane-big');
  writeRunLog([{ lane: 'lane-long', worktree: '.wt/lane-long', role: 'engineer', model: 'opus', task: LONG_TASK }]);
  writeFileSync(laneFile('lane-long', 'src/greet.ts'), 'export function greet(name: string): string {\n  return `hi ${name}`;\n}\n');
  mkdirSync(laneFile('lane-big', 'src/gen'), { recursive: true });
  for (let i = 0; i < BIG_FILES; i++) writeFileSync(laneFile('lane-big', `src/gen/f${String(i).padStart(3, '0')}.ts`), `export const f${i} = ${i};\n`);
  let seenGraph = null;
  let seenPage = null;
  const from = Date.now();
  while (Date.now() - from < SHOW_LIMIT_MS + 10000 && seenPage === null) {
    if (seenGraph === null && laneOf(await graph(srv.url), 'lane-big')?.files === BIG_FILES) seenGraph = Date.now();
    const shown = await page.evaluate((n) => document.querySelector('[data-agent-row="lane-big"] [data-agent-files]')?.textContent?.startsWith(`${n} files`) ?? false, BIG_FILES);
    if (shown) seenPage = Date.now();
    else await new Promise((r) => setTimeout(r, 50));
  }
  const load = cpuLoad();
  if (seenPage === null) await fail(`the ${BIG_FILES} file lane did not show: ${JSON.stringify((await page.evaluate(readView)).rows)}`);
  // the page can beat the script's own poll of graph.json, then the lag is 0
  const settle = seenGraph === null ? 0 : Math.max(0, seenPage - seenGraph);
  if (settle > SETTLE_LIMIT_MS) await fail(`the page took ${settle} ms after graph.json to show ${BIG_FILES} files, limit ${SETTLE_LIMIT_MS} (cpu ${load}%)`);
  v = await page.evaluate(readView);
  const long = v.rows.find((r) => r.lane === 'lane-long');
  if (!long || !long.head.endsWith('…') || !long.title.startsWith(LONG_TASK.slice(0, 180))) await fail(`long task row: ${JSON.stringify(long)}`);
  let fw = await page.evaluate(readFitWidth);
  const longHead = fw.heads.find((h) => h.text === long.head);
  if (!longHead || longHead.lines > 1) await fail(`the long task takes ${longHead?.lines} lines`);
  if (fw.listRight > fw.win || fw.docWidth > fw.win) await fail(`the list is wider than the window: ${JSON.stringify(fw)}`);
  await frame(page, 'f2b-list-long-task');
  console.log(`ok long and big (${secs()}s) - long task cut to one line ("${long.head.slice(-24)}"), ${BIG_FILES} files shown ${settle} ms after graph.json (cpu ${load}%), list ${fw.listWidth} px in a ${fw.win} px window`);

  // 16 900 and 480 px
  for (const width of [900, 480]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    fw = await page.evaluate(readFitWidth);
    if (fw.listRight > fw.win || fw.docWidth > fw.win) await fail(`at ${width} px the list or the page is wider than the window: ${JSON.stringify(fw)}`);
    if (width === 480 && fw.rows > 2) await fail(`at 480 px the bar takes ${fw.rows} lines`);
    if (fw.heads.some((h) => h.lines > 1)) await fail(`at ${width} px a head wraps: ${JSON.stringify(fw.heads)}`);
    if (width === 480) await frame(page, 'f7-list-480');
    console.log(`ok ${width} px (${secs()}s) - bar ${fw.rows} lines (${fw.barHeight} px), list ${fw.listWidth} px, page ${fw.docWidth} px wide`);
  }

  // 17 the legend has the mark, active and idle, and the bar's words
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-legend-button]').click();
  await page.waitForSelector('[data-legend]', { timeout: SHOW_LIMIT_MS });
  const legend = await page.evaluate(() => ({ marks: [...document.querySelectorAll('[data-legend] [data-at-work]')].map((m) => m.getAttribute('data-at-work')), bar: document.querySelector('[data-legend-agents]')?.textContent ?? '' }));
  if (!legend.marks.includes('active') || !legend.marks.includes('idle') || !legend.bar.includes('at work')) await fail(`legend: ${JSON.stringify(legend)}`);
  await page.locator('[data-legend-button]').click();
  console.log(`ok legend (${secs()}s) - marks ${legend.marks.join(', ')}, bar words "${legend.bar}"`);

  // 19 read only: nothing but GET left the page
  const notGet = [...methods.entries()].filter(([m]) => m !== 'GET');
  if (notGet.length) await fail(`the page sent ${JSON.stringify(notGet)}`);
  if (errors.length) await fail(`page errors: ${errors.slice(0, 3).join(' | ')}`);
  console.log(`ok read only (${secs()}s) - ${methods.get('GET') ?? 0} requests, all GET, no page error`);
  if (!(await stopServer(srv))) await fail('the fixture server did not stop cleanly');

  // 21 this repo, read-only, with its real lanes: frames only, never a write
  if (wantFrames) {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
    const main = dirname(common);
    const rs = await startServer('server-repo', main);
    const rp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    rp.on('request', (r) => methods.set(`repo ${r.method()}`, (methods.get(`repo ${r.method()}`) ?? 0) + 1));
    await rp.goto(rs.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await rp.waitForFunction(() => document.querySelectorAll('.react-flow__node').length > 0 && document.querySelector('[data-bar-count="agents"]'), null, { timeout: 90000 });
    await rp.waitForFunction(() => Number(document.querySelector('[data-bar-count="agents"]')?.getAttribute('data-agents-no-change') ?? 0) + document.querySelectorAll('[data-at-work]').length > 0, null, { timeout: SHOW_LIMIT_MS }).catch(() => {});
    await rp.waitForTimeout(1500);
    await rp.locator('[data-bar-count="agents"]').click();
    await rp.waitForTimeout(600);
    const rv = await rp.evaluate(readView);
    await frame(rp, 'f6-this-repo-list-open');
    const repoNotGet = [...methods.entries()].filter(([m]) => m.startsWith('repo ') && m !== 'repo GET');
    if (repoNotGet.length) await fail(`the repo page sent ${JSON.stringify(repoNotGet)}`);
    console.log(`ok this repo (${secs()}s) - "${rv.group.text}", ${rv.rows.length} rows, ${rv.empty ? rv.empty.text : 'no empty line'}`);
    if (!(await stopServer(rs))) await fail('the repo server did not stop cleanly');
  }

  await finish(true, `group, marks, code row, list, pick, keys, two lanes, idle, commit, removal, empty fold, long task, ${BIG_FILES} files in ${settle} ms (cpu ${load}%), 900 and 480 px, read only. logs in ${relative(root, runDir).split('\\').join('/')}`);
} catch (e) {
  await fail(`crashed: ${String((e && e.message) || e).split('\n')[0]}`);
}
