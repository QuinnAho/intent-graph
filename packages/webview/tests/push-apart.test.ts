// lane 18: the push apart. expected places are worked out by hand in the comments and printed.
import { describe, expect, it } from 'vitest';

import { pushApart, wayOf, type HomeBox } from '../src/graph/layout/push-apart.js';

// a box at home, w by h, that is now nw by nh
const box = (id: string, x: number, y: number, w: number, h: number, nw = w, nh = h): HomeBox => ({ id, x, y, width: w, height: h, nowWidth: nw, nowHeight: nh });
const GAP = 64;
const show = (label: string, out: Map<string, { x: number; y: number }>): void => {
  // warn is the print the lint allows
  console.warn(`${label}: ${[...out].map(([id, p]) => `${id} ${p.x},${p.y}`).join(' | ')}`);
};

describe('wayOf', () => {
  it('below goes down, beside goes right, above or left never moves', () => {
    const a = box('a', 0, 0, 100, 100);
    expect(wayOf(a, box('b', 0, 164, 100, 50))).toBe('down');
    // below and to the right: below wins, one direction only
    expect(wayOf(a, box('b', 300, 164, 100, 50))).toBe('down');
    expect(wayOf(a, box('b', 164, 20, 100, 50))).toBe('right');
    expect(wayOf(a, box('b', -200, 0, 100, 50))).toBeNull();
    expect(wayOf(a, box('b', 0, -200, 100, 50))).toBeNull();
  });
});

describe('pushApart', () => {
  it('gives home back when nothing grew', () => {
    const boxes = [box('a', 30, 30, 498, 470), box('b', 30, 564, 400, 200), box('c', 650, 30, 300, 300)];
    const out = pushApart(boxes, GAP);
    show('home', out);
    for (const b of boxes) expect(out.get(b.id)).toEqual({ x: b.x, y: b.y });
  });

  it('pushes the box below down by the least it must, keeping 64 px', () => {
    // a grows from 470 to 1000 tall: its foot is at 30 + 1000 = 1030, so b goes to 1030 + 64 = 1094.
    // c sits beside a and a did not get wider, so c stays.
    const out = pushApart([box('a', 30, 30, 498, 470, 498, 1000), box('b', 30, 564, 400, 200), box('c', 650, 30, 300, 300)], GAP);
    show('a taller', out);
    expect(out.get('a')).toEqual({ x: 30, y: 30 });
    expect(out.get('b')).toEqual({ x: 30, y: 1094 });
    expect(out.get('c')).toEqual({ x: 650, y: 30 });
  });

  it('a pushed box pushes the next one on', () => {
    // a grows to 600 tall, foot 600: b to 664, b's foot 664 + 100 = 764, so c to 764 + 64 = 828.
    const out = pushApart([box('a', 0, 0, 100, 100, 100, 600), box('b', 0, 164, 100, 100), box('c', 0, 328, 100, 100)], GAP);
    show('chain', out);
    expect(out.get('b')).toEqual({ x: 0, y: 664 });
    expect(out.get('c')).toEqual({ x: 0, y: 828 });
  });

  it('pushes a box beside it to the right when it grows wider', () => {
    // a grows from 100 to 500 wide: its right edge is 500, so b goes to 500 + 64 = 564. b is not moved down.
    const out = pushApart([box('a', 0, 0, 100, 100, 500, 100), box('b', 164, 0, 100, 100)], GAP);
    show('wider', out);
    expect(out.get('b')).toEqual({ x: 564, y: 0 });
  });

  it('keeps a smaller home gap instead of opening it to 64', () => {
    // b sat 20 px under a at home. a grows by 100, so b moves by exactly 100, to 220.
    const out = pushApart([box('a', 0, 0, 100, 100, 100, 200), box('b', 0, 120, 100, 100)], GAP);
    show('small home gap', out);
    expect(out.get('b')).toEqual({ x: 0, y: 220 });
  });

  it('never moves a box above or to the left of the one that grew', () => {
    // b grows to 900 by 900. a is above it, l to its left, both stay. d is below b and goes to 200 + 900 + 64 = 1164.
    const out = pushApart([box('a', 200, 0, 100, 100), box('l', 0, 200, 100, 100), box('b', 200, 200, 100, 100, 900, 900), box('d', 200, 400, 100, 100)], GAP);
    show('above and left', out);
    expect(out.get('a')).toEqual({ x: 200, y: 0 });
    expect(out.get('l')).toEqual({ x: 0, y: 200 });
    expect(out.get('d')).toEqual({ x: 200, y: 1164 });
  });

  it('keeps the whole gap to a box it only met because of the push', () => {
    // the measured case: a concept unfolds in two columns and gets 484 px wider (498 to 982). b stood 64 px right of it,
    // c stood 20 px under b's foot but off to the right, a diagonal, so they never faced each other at home.
    // a: 0..498 wide, 150 tall. b: x 562, 300 by 200. c: x 900, y 220, 300 by 100.
    // c lies below a (220 >= 150) but a's foot plus 64 is 214, above c, so a moves nothing down.
    // b is pushed right to 982 + 64 = 1046 and now spans 1046..1346, across c's 900..1200.
    // before: c kept the home gap of 20 and stayed at 220. now: b's foot 200 + 64 = 264.
    const out = pushApart([box('a', 0, 0, 498, 150, 982, 150), box('b', 562, 0, 300, 200), box('c', 900, 220, 300, 100)], GAP);
    show('met by the push', out);
    expect(out.get('a')).toEqual({ x: 0, y: 0 });
    expect(out.get('b')).toEqual({ x: 1046, y: 0 });
    expect(out.get('c')).toEqual({ x: 900, y: 264 });
    // the same boxes with nothing grown are home to the pixel
    const home = pushApart([box('a', 0, 0, 498, 150), box('b', 562, 0, 300, 200), box('c', 900, 220, 300, 100)], GAP);
    expect(home.get('c')).toEqual({ x: 900, y: 220 });
  });

  it('does not depend on the order the boxes come in', () => {
    const boxes = [box('a', 0, 0, 100, 100, 300, 600), box('b', 0, 164, 100, 100, 100, 300), box('c', 164, 0, 100, 100), box('d', 0, 500, 200, 100)];
    const one = pushApart(boxes, GAP);
    const two = pushApart([...boxes].reverse(), GAP);
    show('order', one);
    // a: foot 600, right 300. b below a: 664, foot 964. c beside a: 364. d below b: 964 + min(64, 500 - 264) = 1028
    expect(one.get('b')).toEqual({ x: 0, y: 664 });
    expect(one.get('c')).toEqual({ x: 364, y: 0 });
    expect(one.get('d')).toEqual({ x: 0, y: 1028 });
    expect([...two].sort()).toEqual([...one].sort());
  });
});
