// shared by the e2e scripts: wait until the page is ready instead of reading it once.
// every wait has an upper bound (10 s unless told otherwise), throws with its label when the bound passes,
// and prints what it waited for when it took long, so a slow run explains itself. no assertion lives here.
const SLOW_MS = 400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// polls test() until it returns something truthy, and returns that value
export async function waitUntil(label, test, { ms = 10000, every = 50 } = {}) {
  const t = Date.now();
  let value = await test();
  while (!value && Date.now() - t < ms) {
    await sleep(every);
    value = await test();
  }
  const took = Date.now() - t;
  if (!value) throw new Error(`waited ${took} ms for ${label} and it never came`);
  if (took >= SLOW_MS) console.log(`  waited ${took} ms for ${label}`);
  return value;
}

const sameBox = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// the box of an element once it is drawn and has not moved between two reads a few frames apart
export async function drawnBox(page, sel, label = sel, ms = 10000) {
  let last = null;
  return waitUntil(`${label} drawn and still`, async () => {
    const b = await page.locator(sel).first().boundingBox({ timeout: 500 }).catch(() => null);
    const still = sameBox(b, last);
    last = b;
    return still ? b : null;
  }, { ms, every: 60 });
}

// the box of an element once it is within tol px of where it was, for a node that snaps back
export async function boxBackAt(page, sel, want, tol, label = sel, ms = 10000) {
  let last = null;
  const t = Date.now();
  try {
    return await waitUntil(`${label} back within ${tol} px`, async () => {
      last = await page.locator(sel).first().boundingBox({ timeout: 500 }).catch(() => null);
      return last && Math.abs(last.x - want.x) <= tol && Math.abs(last.y - want.y) <= tol ? last : null;
    }, { ms, every: 60 });
  } catch {
    // the caller's assertion reads the last box and fails with its own words
    return last ?? { x: NaN, y: NaN, width: NaN, height: NaN, waited: Date.now() - t };
  }
}

export const centreOfBox = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
