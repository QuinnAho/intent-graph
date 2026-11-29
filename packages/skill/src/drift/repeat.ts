// Pure: fold several runs of the seeded cases into per-case verdict lists, flips and accuracy.
// A flip is a case whose verdict was not the same in every run. A judgment is correct when
// the verdict is the one the case expects, so `unclear` on either kind of case is a miss.

import type { DriftVerdict } from '@intentgraph/shared/schemas';

import type { CaseOutcome } from './cases.js';

export interface RepeatCase {
  readonly name: string;
  readonly expect: 'drift' | 'aligned';
  readonly verdicts: DriftVerdict[];
  readonly flipped: boolean;
}

export interface RepeatSummary {
  readonly runs: number;
  readonly cases: RepeatCase[];
  readonly correct: number;
  readonly total: number;
  readonly flips: number;
}

export function summariseRepeats(runs: readonly (readonly CaseOutcome[])[]): RepeatSummary {
  const byName = new Map<string, { expect: 'drift' | 'aligned'; verdicts: DriftVerdict[] }>();
  let correct = 0;
  let total = 0;
  for (const run of runs) {
    for (const o of run) {
      const entry = byName.get(o.name) ?? { expect: o.expect, verdicts: [] };
      entry.verdicts.push(o.verdict);
      byName.set(o.name, entry);
      total += 1;
      if (o.verdict === o.expect) correct += 1;
    }
  }
  const cases = [...byName].map(([name, e]) => ({ name, expect: e.expect, verdicts: e.verdicts, flipped: new Set(e.verdicts).size > 1 }));
  return { runs: runs.length, cases, correct, total, flips: cases.filter((c) => c.flipped).length };
}
