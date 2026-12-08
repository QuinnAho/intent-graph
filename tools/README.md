# tools

Two scripts, Node builtins only. Run from any worktree, each uses its own copy of the repo.

## verify.mjs

    node tools/verify.mjs check   # typecheck, lint, test
    node tools/verify.mjs build   # pnpm build, then checks dist exists
    node tools/verify.mjs all     # check, then build

One line per step, then `PASS|FAIL <verb> (time) - note`. Exit 0 only on PASS.
A pass needs every step exit 0, a readable vitest report with more than zero tests
and none failed, no crash strings in the log, and a non-empty dist per built package.
Logs: `.runs/verify/<timestamp>/`. Machine result: `.runs/verify/latest.json`.

## frames.mjs

    node tools/frames.mjs [--out <dir>] [--timeout <sec>]

Seeds `.intentgraph/graph.json`, starts the webview vite server on a free port,
opens it in headless Chromium, waits for graph nodes, saves JPEG frames
(1280 wide, quality 82): `01-fit.jpg` and `02-zoomed.jpg`. `--out` also copies them.
A pass needs nodes rendered, zero console errors, and every frame present and over 5 KB.
It stops only the vite process tree it started. Frames: `.runs/frames/<timestamp>/`,
result in `.runs/frames/latest.json`.

## e2e-speed.mjs

    node tools/e2e-speed.mjs [--budget] [--no-build] [--only repo|example]

How fast a click answers and how much draws again (lane 22). On this repo as it was at
`REPO_AT` (a pinned commit, so every part measures the same graph) with the main checkout's
proposals report, and on the calculator example: a select (10 nodes),
the settle after it, unfold and fold of the biggest concept, open and close of an intent in
place, a one-title live update (with fetch, parse and bytes), and a 600 px pan. Times come from
the page's clock, "settled" is no DOM change for 150 ms with the 150 taken off, and every row
prints the CPU load before and after. Node and wire renders come from
`packages/webview/src/graph/render-count.ts`, which counts only while the script sets its flag.
`--budget` fails on a count over its limit (rows of data at the top of the script), and on a
time only when it is over 3 times its target with the CPU load under 50 percent. Results:
`.runs/e2e-speed/<timestamp>/result.json`.

First time on a machine: `pnpm exec playwright install chromium`.
