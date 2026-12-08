// design numbers for the live server. change them here, not in code.
export const LIVE_TUNING = {
  // a lone save rebuilds after this quiet window. lane 22 part d: 300 was the largest piece of a one-title change once
  // the rebuild got cheap (309 ms of 546 from the write to the label drawn), a save's events come within a few ms
  quietMs: 100,
  // a burst (git checkout, format on save across files) waits for this window instead
  burstMs: 2000,
  // more pending files than this counts as a burst
  burstFiles: 5,
  // a test run that takes longer than this is killed and its nodes stay pending
  testTimeoutMs: 60_000,
  // sse comment line so proxies and the browser keep the stream open
  keepAliveMs: 15_000,
  // browser reconnect delay sent in the sse retry field
  retryMs: 1000,
  // how often the server looks for a new drift report. it only stats and reads files.
  driftPollMs: 400,
  // how often the server looks for a new inference report or settled list. it only stats and reads files.
  inferPollMs: 400,
  // how often the server asks git which worktrees are at work. only read commands, a tick is skipped while one runs.
  activityPollMs: 5000,
  // a lane whose newest change is younger than this is active, older is idle
  activeWindowMs: 10 * 60 * 1000,
  // each git call is killed after this and counts as no activity
  gitTimeoutMs: 3000,
  // the most worktrees the graph lists
  maxWorktrees: 20,
  // the most files listed for one lane, past this the entry says it was cut
  maxLaneFiles: 2000,
  // only the tail of a run log this big is read
  runLogMaxBytes: 1024 * 1024,
  // longest role, model, effort or task text taken from the run log
  runLogTextMax: 200,
  // largest json body a save or create may send
  maxRequestBytes: 256 * 1024,
  // writes (save, create, parent) the server remembers so undo can take them back
  undoDepth: 20,
  // lane 22 part d: a graph event carries the nodes and wires that changed when they are at most this many,
  // more and the page fetches the whole graph.json. a one-title change is 1, an accept about 10
  patchMaxItems: 500,
} as const;

export type LiveTuning = { readonly [K in keyof typeof LIVE_TUNING]: number };
