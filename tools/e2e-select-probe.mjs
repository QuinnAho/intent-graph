// lane 19: what is selected after an accept, a dismiss or an undo, and whether the view moved.
// shared by e2e-readable, e2e-fold and e2e-inferred. every check that fails here explains itself:
// a dump of the node, the view, the store's selection and the focus, and a frame beside the run.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

/** runs in the page: the store's selection (html data-selected), the focus, the view and where a node is */
export function pageState(id) {
  const c = document.querySelector('.react-flow')?.getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
  const el = id ? document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`) : null;
  const r = el?.getBoundingClientRect();
  const panel = document.querySelector('[data-edit-panel]')?.getBoundingClientRect();
  return {
    selected: (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean),
    focus: document.activeElement?.closest('.react-flow__node')?.getAttribute('data-id') ?? document.activeElement?.getAttribute('data-fold-row') ?? document.activeElement?.tagName ?? null,
    view: { x: m.e, y: m.f, zoom: m.a },
    canvas: c ? { left: c.left, top: c.top, right: c.right, bottom: c.bottom } : null,
    inPage: el !== null,
    drawnSelected: el?.classList.contains('selected') === true,
    settling: el?.querySelector('[data-settling]') !== null && el !== null,
    node: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null,
    panel: panel ? { left: panel.left, top: panel.top, right: panel.right, bottom: panel.bottom } : null,
  };
}

/** a node's box at another view: the box drawn at view a, moved to where view b would draw it */
export function boxAtView(box, a, b) {
  const map = (x, y) => ({ x: ((x - a.x) / a.zoom) * b.zoom + b.x, y: ((y - a.y) / a.zoom) * b.zoom + b.y });
  const p = map(box.left, box.top);
  const q = map(box.right, box.bottom);
  return { left: p.x, top: p.y, right: q.x, bottom: q.y };
}

/** at least half of the box inside the canvas and none of it under the panel */
export function standsClear(box, canvas, panel) {
  if (!box || !canvas) return false;
  const w = Math.max(0, Math.min(box.right, canvas.right) - Math.max(box.left, canvas.left));
  const h = Math.max(0, Math.min(box.bottom, canvas.bottom) - Math.max(box.top, canvas.top));
  const half = w * h >= 0.5 * (box.right - box.left) * (box.bottom - box.top);
  const under = panel !== null && box.right > panel.left && box.left < panel.right && box.bottom > panel.top && box.top < panel.bottom;
  return half && !under;
}

/** the CPU load in percent now, or null where it cannot be read */
export function cpuLoad() {
  if (process.platform !== 'win32') return null;
  const r = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average'], { encoding: 'utf8' });
  const n = Number(String(r.stdout).trim());
  return Number.isFinite(n) ? n : null;
}

/** writes the dump and a frame beside the run, returns one line for the fail message */
export async function dumpSelection(p, runDir, name, id) {
  const s = await p.evaluate(pageState, id).catch((e) => ({ error: String(e) }));
  writeFileSync(join(runDir, `${name}.json`), JSON.stringify({ expected: id, ...s }, null, 2));
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 80 }).catch(() => {});
  return `in page ${s.inPage}, drawn selected ${s.drawnSelected}, store selected [${(s.selected ?? []).join(' ')}], focus ${s.focus}, view ${JSON.stringify(s.view)}, node ${JSON.stringify(s.node)}. dump ${name}.json and .jpg in ${runDir}`;
}

/**
 * waits for the store to hold exactly the expected selection (null: none). resolves to the ms from now,
 * or -1 after the limit. the page reads it each frame, so the time is from the call to the frame that had it
 */
export async function waitSelected(p, expected, limitMs) {
  return p.evaluate(([want, limit]) => new Promise((done) => {
    const t0 = performance.now();
    const tick = () => {
      const sel = (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean);
      const el = want ? document.querySelector(`.react-flow__node[data-id="${CSS.escape(want)}"]`) : null;
      // a drawn node must also be drawn as selected, an undrawn one counts by the store
      const ok = want === null ? sel.length === 0 : sel.length === 1 && sel[0] === want && (el === null || el.classList.contains('selected'));
      if (ok) done(performance.now() - t0);
      else if (performance.now() - t0 > limit) done(-1);
      else requestAnimationFrame(tick);
    };
    tick();
  }), [expected, limitMs]);
}

/**
 * the view after a settle: it may only have moved when the newly selected node, at the old view, did not stand clear.
 * returns null when that holds, else the reason
 */
export function viewProblem(before, after, id) {
  const same = Math.abs(before.view.x - after.view.x) < 0.5 && Math.abs(before.view.y - after.view.y) < 0.5 && Math.abs(before.view.zoom - after.view.zoom) < 1e-6;
  if (same) return null;
  if (!after.node) return null;
  const atOld = boxAtView(after.node, after.view, before.view);
  if (!standsClear(atOld, after.canvas, after.panel)) return null;
  return `the view moved ${Math.round(after.view.x - before.view.x)}, ${Math.round(after.view.y - before.view.y)} px (zoom ${before.view.zoom.toFixed(3)} to ${after.view.zoom.toFixed(3)}) although ${id} stood clear at the old view`;
}

/**
 * arms a timer in the page that starts at the next key or pointer press (its event time) and stops at the
 * first frame where the store holds exactly the expected selection, drawn as selected when the node is drawn
 */
export async function armSelectTimer(p, expected) {
  await p.evaluate((want) => {
    window.__selectMs = undefined;
    const start = (e) => {
      window.removeEventListener('keydown', start, true);
      window.removeEventListener('pointerdown', start, true);
      const t0 = e.timeStamp;
      const tick = () => {
        const sel = (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean);
        const el = want ? document.querySelector(`.react-flow__node[data-id="${CSS.escape(want)}"]`) : null;
        const ok = want === null ? sel.length === 0 : sel.length === 1 && sel[0] === want && (el === null || el.classList.contains('selected'));
        if (ok) window.__selectMs = performance.now() - t0;
        else if (performance.now() - t0 > 10000) window.__selectMs = -1;
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    window.addEventListener('keydown', start, true);
    window.addEventListener('pointerdown', start, true);
  }, expected);
}

/** the armed timer's ms, or -1 when the selection never came */
export async function readSelectTimer(p, limitMs) {
  try {
    await p.waitForFunction(() => window.__selectMs !== undefined, null, { timeout: limitMs });
  } catch {
    return -1;
  }
  return p.evaluate(() => window.__selectMs);
}

export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };

/** runs in the page: what holds the keyboard focus (tag, data attributes) and the state of a fold row */
export function focusState(key) {
  const a = document.activeElement;
  const row = document.querySelector(`[data-fold-row="${CSS.escape(key)}"]`);
  return {
    active: a ? { tag: a.tagName, cls: String(a.className).slice(0, 80), data: Object.fromEntries([...a.attributes].filter((x) => x.name.startsWith('data-')).map((x) => [x.name, x.value])), node: a.closest('.react-flow__node')?.getAttribute('data-id') ?? null } : null,
    rowInPage: row !== null,
    rowOpen: row?.getAttribute('data-fold-open') ?? null,
    rowIsActive: row !== null && row === a,
    selected: (document.documentElement.dataset.selected ?? '').split(' ').filter(Boolean),
    view: getComputedStyle(document.querySelector('.react-flow__viewport')).transform,
    drawnNodes: document.querySelectorAll('.react-flow__node').length,
  };
}

/** saves the focus state and a frame beside the run, returns one line for a fail message */
export async function dumpFocus(p, runDir, name, key) {
  const s = await p.evaluate(focusState, key).catch((e) => ({ error: String(e) }));
  await p.waitForTimeout(700);
  const later = await p.evaluate(focusState, key).catch((e) => ({ error: String(e) }));
  writeFileSync(join(runDir, `${name}.json`), JSON.stringify({ key, ...s, viewLater: later.view, rowInPageLater: later.rowInPage }, null, 2));
  await p.screenshot({ path: join(runDir, `${name}.jpg`), type: 'jpeg', quality: 80 }).catch(() => {});
  return `focus ${JSON.stringify(s.active)}, row in page ${s.rowInPage}, open ${s.rowOpen}, row focused ${s.rowIsActive}, view ${s.view} then ${later.view}, row later ${later.rowInPage}, selected [${(s.selected ?? []).join(' ')}]. dump ${name}.json and .jpg in ${runDir}`;
}
