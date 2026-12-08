// lane 21: a node shows a status mark only when it says something. a pending node with no check
// linked draws none, the bar, the legend and the panel say it in words.
import { describe, expect, it } from 'vitest';

import { NO_CHECK_HOW, NO_CHECK_WORDS, nodeMark, pendingTitle } from '../src/app/glance-model.js';
import { MARK_TUNING } from '../src/graph/view-tuning.js';

const UNLINKED = ['no verified_by'];
const NOT_RUN = ['tests not run yet'];

describe('nodeMark', () => {
  it('a pending node with no check linked draws no mark', () => {
    expect(nodeMark('pending', UNLINKED, true)).toBeNull();
    // the server's reason can sit beside others
    expect(nodeMark('pending', ['anchor missing', 'no verified_by'], true)).toBeNull();
  });
  it('a pending node with a linked check keeps its mark: there it says something', () => {
    expect(nodeMark('pending', NOT_RUN, true)).toBe('pending');
    expect(nodeMark('pending', ['t.test.ts: skipped'], true)).toBe('pending');
  });
  it('no reasons at all counts as linked, the same as the bar (hasLinkedCheck)', () => {
    expect(nodeMark('pending', undefined, true)).toBe('pending');
    expect(nodeMark('pending', [], true)).toBe('pending');
  });
  it('verified and failed draw their mark with or without a reason', () => {
    for (const quiet of [true, false]) {
      expect(nodeMark('verified', undefined, quiet)).toBe('verified');
      expect(nodeMark('failed', ['t.test.ts: failed'], quiet)).toBe('failed');
      // a stray reason never hides a result
      expect(nodeMark('verified', UNLINKED, quiet)).toBe('verified');
      expect(nodeMark('failed', UNLINKED, quiet)).toBe('failed');
    }
  });
  it('a node with no check status (code, rationale) draws no mark', () => {
    expect(nodeMark(undefined, undefined, true)).toBeNull();
    expect(nodeMark(undefined, UNLINKED, false)).toBeNull();
  });
  it('the switch off brings the mark back on every pending node', () => {
    expect(nodeMark('pending', UNLINKED, false)).toBe('pending');
    expect(nodeMark('pending', NOT_RUN, false)).toBe('pending');
  });
  it('the switch is on by default', () => {
    expect(MARK_TUNING.quietPending).toBe(true);
  });
});

describe('the words for no check linked', () => {
  it('the panel says no check linked, and what would change it, the same as the old hover text', () => {
    expect(NO_CHECK_WORDS).toBe('No check linked');
    expect(NO_CHECK_HOW).toMatch(/verified_by/);
    expect(pendingTitle(UNLINKED)).toContain(NO_CHECK_HOW);
    expect(NO_CHECK_WORDS.toLowerCase()).not.toContain('pending');
  });
});
