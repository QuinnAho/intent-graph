// lane 22 part d: timing lines for the way from a change on disk to the page.
// off unless the server starts with them on (INTENTGRAPH_TIMING=1 for the cli), then every
// line is "timing <what> <ms> ms at <epoch ms>" or "timing <what> at <epoch ms>", so a script
// can line them up with its own clock. off, a mark is one boolean check.

import { performance } from 'node:perf_hooks';

export interface Timing {
  readonly on: boolean;
  /** a moment: the line carries the wall clock */
  mark(what: string): void;
  /** how long a phase took, the line carries the wall clock at its end */
  span<T>(what: string, run: () => T): T;
  /** a phase measured elsewhere */
  took(what: string, ms: number): void;
}

const OFF: Timing = {
  on: false,
  mark: () => {},
  span: (_what, run) => run(),
  took: () => {},
};

export function timing(on: boolean, log: (line: string) => void): Timing {
  if (!on) return OFF;
  const at = (): number => Math.round(performance.timeOrigin + performance.now());
  const ms = (x: number): string => x.toFixed(1);
  return {
    on: true,
    mark: (what) => log(`timing ${what} at ${at()}`),
    span: (what, run) => {
      const t0 = performance.now();
      const out = run();
      log(`timing ${what} ${ms(performance.now() - t0)} ms at ${at()}`);
      return out;
    },
    took: (what, x) => log(`timing ${what} ${ms(x)} ms at ${at()}`),
  };
}
