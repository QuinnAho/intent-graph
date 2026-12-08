// lane 22 part d: marks for each phase of a live update on the page, for tools/e2e-speed.mjs and
// the part d measure. the script sets the flag before the page loads and reads the list.
// off it is one boolean check and writes nothing, so it stays in the built page.

export interface LiveMark {
  readonly what: string;
  /** wall clock in ms, so it lines up with the server's timing lines */
  readonly at: number;
}

export interface LiveTimingHost {
  __igTiming?: boolean;
  __igLive?: LiveMark[];
}

export function liveMark(what: string, host: LiveTimingHost = globalThis as LiveTimingHost): void {
  if (host.__igTiming !== true) return;
  (host.__igLive ??= []).push({ what, at: performance.timeOrigin + performance.now() });
}
