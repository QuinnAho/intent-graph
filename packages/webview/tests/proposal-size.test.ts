// lane 18 polish: a proposal is sized as it draws, so a column of them stacks rowGapPx apart
import { describe, expect, it } from 'vitest';

import { proposalHeight, titleLinesBy } from '../src/graph/layout/title-room.js';

// every character 10 px wide, so the lines can be worked out by hand
const tenEach = (s: string): number => s.length * 10;

describe('titleLinesBy', () => {
  it('breaks after a space, after a hyphen, and inside a word wider than the line', () => {
    // 100 px: "aaaa bbbb" is 40 + 10 + 40 = 90, "cccc" would make 140, so it goes down: 2 lines
    expect(titleLinesBy('aaaa bbbb cccc', 100, tenEach)).toBe(2);
    // "aaaaaa-" 70 then "bbbbbb" 60 with no space: 130 over 100, it breaks after the hyphen: 2 lines
    expect(titleLinesBy('aaaaaa-bbbbbb', 100, tenEach)).toBe(2);
    // 25 x's are 250 px: two whole lines and 50 px on a third, " yy" adds 10 + 20 to 80: 3 lines
    expect(titleLinesBy(`${'x'.repeat(25)} yy`, 100, tenEach)).toBe(3);
    expect(titleLinesBy('', 100, tenEach)).toBe(1);
  });
});

describe('proposalHeight', () => {
  it('is the drawn card: header, row of words, same-as line, border', () => {
    // node 159 wide leaves 159 - 59 = 100 for the title
    // one line: header at least 44, words 31, border 3 = 78
    expect(proposalHeight('aaaa', 159, false, tenEach)).toBe(78);
    // two lines: header 24 + 2 x 18 = 60, + 31 + 3 = 94, the height measured on this repo's two-line cards
    expect(proposalHeight('aaaa bbbb cccc', 159, false, tenEach)).toBe(94);
    // with "same as": 94 + 18 = 112, as measured
    expect(proposalHeight('aaaa bbbb cccc', 159, true, tenEach)).toBe(112);
    // with no canvas the lines are estimated at 7.8 px a character: 100 px holds 12, "aaaa bbbb cccc" is 14, 2 lines
    expect(proposalHeight('aaaa bbbb cccc', 159, false, null)).toBe(94);
  });
});
