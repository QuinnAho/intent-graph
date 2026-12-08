// lane 19: the next proposal of a concept after an accept or a dismiss, the guards, the dim set.
// expected values worked out by hand from the places below: drawn order is by x, then y.
import type { Node } from '@xyflow/react';
import { describe, expect, it } from 'vitest';

import { nextInConcept, pressTooSoon, proposalTab, pruneSettling, settleFailedNotice, settleStep, sheetTopPx } from '../src/app/next-proposal-model.js';
import { inferredKey } from '../src/app/inferred-model.js';
import { FOLD_BOX_ID } from '../src/graph/fold-model.js';

const concept = (id: string): Node => ({ id, type: 'concept', position: { x: 0, y: 0 }, data: { label: id, kind: 'concept' } });
const proposal = (id: string, parent: string | undefined, x: number, y: number, hidden = false): Node => ({
  id,
  type: 'intent',
  position: { x, y },
  ...(parent !== undefined ? { parentId: parent } : {}),
  ...(hidden ? { hidden: true } : {}),
  data: { label: id, kind: 'intent', inferred: { proposal_id: id, folder: 'src', anchors: [], confidence: 'inferred', planned: false, restates: null, restates_title: null, belongs_under: parent ?? null, code_hash: 'h' } },
});
const declared = (id: string, parent: string, y: number): Node => ({ id, type: 'intent', position: { x: 0, y }, parentId: parent, data: { label: id, kind: 'intent' } });

// concept c: a declared intent on top, then three proposals in one column. concept d holds one
const oneColumn: Node[] = [
  concept('c'),
  concept('d'),
  declared('intent-x', 'c', 0),
  proposal('inferred:p3', 'c', 0, 400),
  proposal('inferred:p1', 'c', 0, 200),
  proposal('inferred:p2', 'c', 0, 300),
  proposal('inferred:q1', 'd', 0, 200),
];

describe('nextInConcept', () => {
  it('goes from the first to the second, from a middle one to the one after it, from the last back to the one before', () => {
    const got = ['inferred:p1', 'inferred:p2', 'inferred:p3'].map((id) => nextInConcept(oneColumn, id));
    console.warn(`one column p1 p2 p3 at y 200 300 400, next of each: ${got.join(', ')}`);
    expect(got).toEqual(['inferred:p2', 'inferred:p3', 'inferred:p2']);
  });
  it('gives null for the only proposal of a concept and for a node that is not a proposal', () => {
    expect(nextInConcept(oneColumn, 'inferred:q1')).toBeNull();
    expect(nextInConcept(oneColumn, 'intent-x')).toBeNull();
    expect(nextInConcept(oneColumn, 'missing')).toBeNull();
  });
  it('goes from the foot of the first column to the top of the second', () => {
    const two = [concept('c'), proposal('inferred:a1', 'c', 0, 0), proposal('inferred:a2', 'c', 0, 100), proposal('inferred:b1', 'c', 500, 0), proposal('inferred:b2', 'c', 500, 100)];
    const got = ['inferred:a1', 'inferred:a2', 'inferred:b1', 'inferred:b2'].map((id) => nextInConcept(two, id));
    console.warn(`two columns x 0 and 500, next of each: ${got.join(', ')}`);
    expect(got).toEqual(['inferred:a2', 'inferred:b1', 'inferred:b2', 'inferred:b1']);
  });
  it('passes over a proposal of another concept that sorts in between by id', () => {
    const mixed = [concept('c'), concept('d'), proposal('inferred:a', 'c', 0, 0), proposal('inferred:b', 'd', 0, 50), proposal('inferred:c', 'c', 0, 100)];
    expect(nextInConcept(mixed, 'inferred:a')).toBe('inferred:c');
    expect(nextInConcept(mixed, 'inferred:b')).toBeNull();
  });
  it('passes over proposals already settled and still drawn, and folded ones', () => {
    expect(nextInConcept(oneColumn, 'inferred:p1', new Set(['inferred:p2']))).toBe('inferred:p3');
    expect(nextInConcept(oneColumn, 'inferred:p3', new Set(['inferred:p2']))).toBe('inferred:p1');
    expect(nextInConcept(oneColumn, 'inferred:p2', new Set(['inferred:p1', 'inferred:p3']))).toBeNull();
    const folded = [concept('c'), proposal('inferred:a', 'c', 0, 0), proposal('inferred:b', 'c', 0, 100, true)];
    expect(nextInConcept(folded, 'inferred:a')).toBeNull();
  });
  it('treats proposals with no concept as the root box', () => {
    const root = [proposal('inferred:r1', undefined, 900, 0), proposal('inferred:r2', undefined, 900, 120)];
    expect(nextInConcept(root, 'inferred:r1')).toBe('inferred:r2');
    expect(settleStep(root, 'inferred:r2', new Set(['inferred:r1']))).toEqual({ select: null, focus: FOLD_BOX_ID });
  });
});

describe('settleStep', () => {
  it('selects and focuses the next one, or selects nothing and focuses the concept when none is left', () => {
    expect(settleStep(oneColumn, 'inferred:p1')).toEqual({ select: 'inferred:p2', focus: 'inferred:p2' });
    expect(settleStep(oneColumn, 'inferred:q1')).toEqual({ select: null, focus: 'd' });
  });
});

describe('guards', () => {
  it('takes a second panel click within the window as the same press, and one after it as a new one', () => {
    expect(pressTooSoon(null, 1000, 250)).toBe(false);
    expect(pressTooSoon(1000, 1100, 250)).toBe(true);
    expect(pressTooSoon(1000, 1249, 250)).toBe(true);
    expect(pressTooSoon(1000, 1250, 250)).toBe(false);
    expect(pressTooSoon(1000, 2500, 250)).toBe(false);
  });
  it('ignores a held key after its first press, Enter and Delete alike', () => {
    const s = { typing: false, menuOpen: false, renameOpen: false, inferredSelected: true };
    expect(inferredKey(s, { key: 'Enter', repeat: true })).toBe('ignore');
    expect(inferredKey(s, { key: 'Delete', repeat: true })).toBe('ignore');
    expect(inferredKey(s, { key: 'Enter', repeat: false })).toBe('accept');
    expect(inferredKey({ ...s, inferredSelected: false }, { key: 'Enter', repeat: true })).toBeNull();
  });
});

describe('the dim set and the toast', () => {
  it('drops ids the graph no longer has and keeps the same set when nothing went', () => {
    const s = new Set(['inferred:p1', 'inferred:gone']);
    expect([...pruneSettling(s, oneColumn)]).toEqual(['inferred:p1']);
    const same = new Set(['inferred:p1']);
    expect(pruneSettling(same, oneColumn)).toBe(same);
  });
  it('says what failed and that the proposal is selected again', () => {
    expect(settleFailedNotice('accept', 'Adds numbers', 'The server is busy.')).toBe('Could not accept "Adds numbers", it is selected again. The server is busy.');
  });
});

describe('proposalTab', () => {
  it('goes on through the column, back from the first to its row, and leaves the last to the page', () => {
    expect(proposalTab(oneColumn, 'inferred:p1', false)).toEqual({ kind: 'node', id: 'inferred:p2' });
    expect(proposalTab(oneColumn, 'inferred:p3', false)).toBeNull();
    expect(proposalTab(oneColumn, 'inferred:p2', true)).toEqual({ kind: 'node', id: 'inferred:p1' });
    expect(proposalTab(oneColumn, 'inferred:p1', true)).toEqual({ kind: 'row', key: 'c' });
    expect(proposalTab(oneColumn, 'intent-x', false)).toBeNull();
  });
});

describe('sheetTopPx', () => {
  // canvas area 600 px with no strip, half the share: top at 300. a 86 px strip makes the area 514, the sum is the same
  it('stays put whatever the strip takes', () => {
    expect(sheetTopPx(600, 0, 0.5)).toBe(300);
    expect(sheetTopPx(514, 86, 0.5)).toBe(300);
    expect(sheetTopPx(550, 50, 0.5)).toBe(300);
  });
});
