// lane 22: the render counter counts by kind and id only while the flag is on, and writes nothing when off.
import { describe, expect, it } from 'vitest';

import { countRender, type RenderCountHost } from '../src/graph/render-count.js';

describe('countRender', () => {
  it('writes nothing while the flag is off or unset', () => {
    const unset: RenderCountHost = {};
    countRender('intent', 'a', unset);
    expect(unset).toEqual({});
    const off: RenderCountHost = { __igCountRenders: false };
    countRender('intent', 'a', off);
    expect(off).toEqual({ __igCountRenders: false });
  });

  it('counts by kind and id while the flag is on', () => {
    const host: RenderCountHost = { __igCountRenders: true };
    countRender('intent', 'a', host);
    countRender('intent', 'a', host);
    countRender('intent', 'b', host);
    countRender('wire', 'e1', host);
    // worked by hand: a twice, b once, one wire
    expect(host.__igRenders).toEqual({ intent: { a: 2, b: 1 }, wire: { e1: 1 } });
  });

  it('keeps the counts it has when the flag goes off, and adds to them when it comes back', () => {
    const host: RenderCountHost = { __igCountRenders: true, __igRenders: { concept: { c: 3 } } };
    countRender('concept', 'c', host);
    host.__igCountRenders = false;
    countRender('concept', 'c', host);
    expect(host.__igRenders).toEqual({ concept: { c: 4 } });
  });

  it('uses the global host by default', () => {
    const g = globalThis as RenderCountHost;
    g.__igCountRenders = true;
    g.__igRenders = {};
    countRender('wire', 'w', undefined);
    countRender('wire', 'w');
    g.__igCountRenders = false;
    countRender('wire', 'w');
    expect(g.__igRenders).toEqual({ wire: { w: 2 } });
    delete g.__igCountRenders;
    delete g.__igRenders;
  });
});
