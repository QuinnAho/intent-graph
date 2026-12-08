# Devlog

A few lines per milestone: what happened, why it matters, the evidence. Newest at the bottom. Read the tail, not the whole file.

### 2026-11-27, about 4 AM  Back after six months, direction reset

**What happened.** The owner reopened the project after six months. Three research agents checked what changed since May. The owner chose to slim the project to its wedge and keep it visual first, drop Codex, and remove the old Ralph loop (ADR 0029).

**Why it matters.** The May plan was sized for a team. Half of it is now provided by Claude Code or open source. The part nobody ships is small: obligations tied to real checks, and drift judged at the level of intent.

**Evidence.** Baseline on the dev PC at commit `568d5d3`: install, typecheck and lint pass, 90 tests pass in 11 files, and `pnpm build` fails in `packages/skill` with TS5074. The state before the overhaul is tagged `pre-overhaul-2026-11-27`. Research notes are in `docs/03 - Research/`.

### 2026-11-27, about 5:30 AM  Overhaul merged to night-1, gate green

**What happened.** Three lanes merged to the integration branch `night-1`: the docs moved into a numbered vault (76 files moved, 49 deleted), Codex and the old Ralph loop are gone, the build is fixed, and the repo has one gate (`tools/verify.mjs`) and a frames script (`tools/frames.mjs`). CLAUDE.md went from about 18 KB to 2.3 KB.

**Why it matters.** Every later lane is judged by one script instead of by an agent's word. The first merge already showed why: the gate failed on lint because the main checkout was linting the lane worktrees, and the build check had a false red for `agent-skill`. Both are fixed and the second was proven with a deliberate failure.

**Evidence.** On `night-1` at `795e4b2`: `PASS all (56.3s) - 4 steps, 91 tests`. Frames: 83 nodes rendered. `check:agent-config` OK. Token use: overhaul 203k (opus), harness 81k (sonnet), six research passes 508k (sonnet). Run log: `.runs/night-1/log.jsonl`.

### 2026-11-27, about 6:20 AM  Live graph with status merged to night-1

**What happened.** Lane 1 landed: a live server (`packages/skill/src/live/`) rebuilds the graph when a spec or source file changes and pushes it to the page, spec nodes show verified, failed or pending from the tests named in `verified_by`, and the first view now shows the spec (concepts holding their intents) instead of 750 code symbols. A broken spec file shows as a problem on the page instead of vanishing.

**Why it matters.** This is the first time the graph is alive and says something true about the code: which intents have passing tests behind them. It is also the base for editing on the canvas.

**Evidence.** On `night-1` at `28ace4e`: `PASS all (46.3s) - 4 steps, 148 tests`, and `PASS e2e-live` three runs of three (label 338 to 348 ms, failed mark about 1.6 s, clean stop). An independent verifier passed 13 of 14 checks and found one fault the builder's tests missed (a file with broken YAML was dropped silently). The builder fixed it and the orchestrator's own probe confirmed the fix. Reuse: codegraph 1.6.4 was measured (1,067 nodes and 1,963 edges in 5.0 s against our 750 and 587 in 4.5 s) and not adopted. No new dependency. Tokens: builder 227k plus 254k for the retry (opus), verifier 80k (sonnet).

**See it.** `node tools/e2e-live.mjs --serve`, then open the printed address. Frames: `.runs/night-1/frames/`.

**Not yet.** Edges are drawn through node labels. The anchor format (ADR 0030) is only used on a fixture until the owner accepts it.

### 2026-11-27, about 6:25 AM  Drift check prototype merged to night-1

**What happened.** Lane 2 landed: a normalised syntax hash for a file or symbol (`packages/skill/src/drift/`), linking from a commit's changes to the spec nodes bound to them, and a cheap judge (haiku through the `claude` CLI, no tools, a budget cap, isolated from the user's own settings) that says aligned, drift or unclear with a quote from the diff. `node tools/drift.mjs` runs it.

**Why it matters.** This is the part nobody ships. The question was whether a cheap model can tell a change that breaks an intent from one that does not, and on seeded cases the answer is yes: 9 of 9 on the builder's cases and 8 of 8 on cases a verifier wrote and the builder never saw, including one-character breaks and a comment that lied. A whole run costs under a cent.

**Evidence.** On `night-1` at `c6a323f`: `PASS all (44.3s) - 4 steps, 207 tests` and `PASS drift (39.2s) - caught 4 of 4 breaking, missed 0, wrongly flagged 0 of 5 harmless, 7 judged pairs, $0.0031`. Verdicts were the same across three runs. On 13 real commits (21 pairs, against anchors the builder proposed): 1 drift, 7 unclear, $0.0236. The one drift looks real: an intent promises a version on every node and edge, and the edge table has none.

**What the verifier caught.** Four faults the builder's own tests had passed: a source file over 32 KB crashed the whole run, a binding to code that did not exist was dropped silently, the judge was reading the user's global CLAUDE.md, and hash-decided rows had empty fields. All fixed, then re-checked by a second verifier.

**Not yet.** A third of real commits come back "unclear", mostly because large diffs are cut. No real breaking commit exists in our history, so catching is proven on seeded cases only. Nothing is shown on the graph yet.

**See it.** `node tools/drift.mjs`. Tokens: builder 232k plus 288k for the retry (opus), verifiers 99k and 61k (sonnet).

### 2026-11-27, 7:13 AM  Visual editing merged to night-1, three more lanes have a go

**What happened.** Lane 3 landed on `night-1`: select a spec node, edit its title and body in a side panel, save, and the markdown file changes with every other byte kept. A new intent can be created inside a concept. Writes need `--write`, a token and 127.0.0.1. Before going offline the owner gave a go on three more lanes (edge routing, drift on the graph, editing polish), allowed green and verified visual lanes to merge into `night-1` while `main` waits for a look, and set a direction: node-based views move toward the way the Unreal Blueprint editor works (ADR 0031).

**Why it matters.** Editing on the canvas is the visual-first half of ADR 0029. The Blueprint direction gives every later graph lane one model to follow instead of ad hoc choices.

**Evidence.** On `night-1` at `43e08cf`: `PASS all (52.2s) - 4 steps, 249 tests`, `PASS e2e-live (68.8s) - label 386 ms, failed mark 3048 ms, clean stop` (slow because a research agent ran at the same time, 34 s when alone), `PASS e2e-edit (39.5s) - label 406 ms, new node 874 ms, 6 frames`. An independent verifier passed 13 of 13 checks the builder never saw: a byte-exact save on a file with comments, odd key order, a block value and Windows line endings, path traversal refused, token and origin checks, a conflict that kept the outside edit, and one listener on 127.0.0.1. Frames: `docs/05 - Log/Frames/2026-11-27 Night 1/`, files `3a` to `3g`.

**Also landed.** A source file over 32 KB now parses (`af14da0`). The test was written first and failed with "Invalid argument", then 210 tests passed, and a 40 KB probe file went from 0 nodes and a warning to 630 nodes. The notes now say "the owner" because the remote is public (`7587ef7`). Everything pushed on 2026-11-27 was scanned first: no secret patterns in 18,127 added lines, and no local paths.

**Calls taken in loop.** The owner can overrule any of these.
- The orchestrator fixed the 32 KB limit itself, three lines and a test, instead of dispatching an agent. That bends the rule that the orchestrator writes no product code.
- First failures in lanes 1 and 2 went back to the same builder, though both were past 150k tokens of context. Each retry wrote the whole transcript to the cache again. From now on a fix goes to a fresh, smaller agent.
- New intents will take their `target_kinds` from the form, with one preselected (lane 6).
- Lane 4 is step one of ADR 0031 only. One pin per relation kind and editing by wire wait until the owner has seen step one.
- Effort is scaled to the lane: lane 4 on the strongest allowed model at high effort, lanes 5 and 6, the research and every verifier one tier down at medium.

**Not yet.** The selected node is not highlighted, the panel covers the right edge of the canvas, and a new intent shows as a problem until it has target kinds. All three are in lane 6.

### 2026-11-27, 7:55 AM  Blueprint wires and pins merged to night-1

**What happened.** Lane 4, step one of ADR 0031: every node has an input pin on the left and an output pin on the right, one wire component draws smooth curves between pins, the layout runs left to right, and wires that leave a box now take part in the layout. A wire whose other end is in the other block is replaced by a count on the pin ("1 code"). Nodes have a header strip tinted by kind.

**Why it matters.** Wires through labels were the first thing the eye landed on. The graph now reads constraint to intent, left to right, with nothing drawn over text.

**Evidence.** On `night-1` at `34e9f0d`: `PASS all (42.5s) - 4 steps, 263 tests`, `PASS e2e-wires (31.9s) - fixture 0 crossing 0 loose, repo 0 crossing on 0/4 wires 0 loose 1587 ms`, `PASS e2e-live`, `PASS e2e-edit`. Measured before the lane with the same script: 105 crossing samples and 32 loose ends on this repo, 9 of 16 wires through a box, 6% running left to right. An independent verifier wrote its own measurement and passed 14 of 14: 0 crossings and 0 loose ends in six views, including views with 48 wires where code nodes are on screen, wires stay on their pins when a node is dragged, and the page loads about 1.1 times slower (1,990 ms against 1,790 ms, medians of ten). Frames: `docs/05 - Log/Frames/2026-11-27 Night 1/`, files `4a` to `4e`, beside `1a` to `1e` from before.

**Calls taken in loop.**
- The builder's call: a node's edge to the box that holds it is no longer drawn, because the nesting already shows it.
- Opening a count on a pin was left out. This repo has no edge between a spec node and code yet (12 intent to concept, 4 constraint to intent, 1,078 symbol to module), so there is nothing to open until real spec files have anchors.

**Not yet.** Two constraint wires cross each other, since one pin per node gives the layout nothing to order them by. On this repo only 4 wires are drawn at first view. The code block sits below the spec block and is reached by panning or a `focus` link.

### 2026-11-27, 8:17 AM  Drift on the graph merged to night-1

**What happened.** Lane 5: the live server reads the newest drift report (`<workspace>/.runs/drift/latest.json`) and puts each node's verdict beside its test status: drift, unclear or aligned, each with an icon and a word. A verdict turns stale, dimmed and dashed, when a file the node is bound to changes after the report was written. The side panel shows the verdict, the commit, the evidence and the suggested action. The server never calls a model. It only reads the file that `node tools/drift.mjs` wrote.

**Why it matters.** The two things this project builds, checks tied to real tests and an intent-level drift check, now meet on one node: a node can be verified by its tests and still be marked as drift.

**Evidence.** On `night-1` at `246867c`: `PASS all (44.3s) - 4 steps, 285 tests`, `PASS e2e-drift-marks (21.5s) - marks 388 ms, change 325 ms, stale 436 ms, no model process`, and `e2e-live`, `e2e-edit` and `e2e-wires` pass. `PASS drift - caught 4 of 4 breaking, wrongly flagged 0 of 5 harmless` on the lane head. An independent verifier wrote its own reports and passed 13 of 14 checks: the worst verdict wins, a report outside `.runs/drift` is refused and never read, a broken report is one problem and no marks, an 8 MB report with 20,000 entries left `/graph.json` answering in under 80 ms, markup in the evidence is shown as text, and the list of model processes on the PC was the same before and after. Frames: `docs/05 - Log/Frames/2026-11-27 Night 1/`, files `5a` to `5c`.

**Calls taken in loop.**
- The one failed check was scope: four node files outside the declared list. Each got one line that passes the mark through. The list in the lane note was too narrow, so the work was accepted as it is.
- This lane ran one model tier down at medium effort. It took 10 minutes and passed its gate and its verifier on the first try.

**Not yet.** With two marks in the header a title is cut after about 14 characters (lane 6). This repo's own nodes show no drift mark, because no real spec file has anchors. The report is found by a 400 ms poll.

### 2026-11-27, 8:53 AM  Editing polish merged to night-1, and the loop ended

**What happened.** Lane 6: the view moves so the selected node stays clear of the open panel, read only shows text instead of dimmed inputs, a title of up to 40 characters is shown in full on one or two lines, the new-intent form asks for target kinds so a new intent is no longer listed as a problem, the problems list sits in a strip under the canvas, Cmd+S saves as well as Ctrl+S, and `open-graph.cmd` and `open-graph-edit.cmd` open the graph of this repo with a double-click. With that every lane that had a go is merged, and the loop stopped.

**Why it matters.** The first cut of editing was judged from frames and its rough edges were listed. This lane closed that list before anyone had to ask twice.

**Evidence.** On `night-1` at `69313c4`: `PASS all (44.8s) - 4 steps, 304 tests`, `PASS e2e-edit (32.9s) - label 389 ms, new node 879 ms`, `PASS e2e-live`, `PASS e2e-wires - fixture 0 crossing 0 loose, repo 0 crossing on 0/4 wires 0 loose`, `PASS e2e-drift-marks - marks 450 ms, change 256 ms, stale 378 ms, no model process`, and `node tools/play.mjs --no-open` served the page and stopped on a `stop` line. An independent verifier passed 16 of 17 checks: one selected node at a time, the node clear of the panel at two window sizes, six bad `target_kinds` requests refused with 422 and nothing written, a byte-exact save on a file with comments and Windows line endings, no inputs and a 403 in read only, a 132 character path readable in full, and two launchers at once on two ports. Frames: `docs/05 - Log/Frames/2026-11-27 Night 1/`, files `6a` to `6i`, with a verdict for each in the README there.

**Calls taken in loop.**
- The failed check was scope again: the create endpoint lives in `packages/skill/src/live/edit-api.ts`, and the lane note named `server.ts`. Eight lines, disclosed by the builder, accepted.
- One old check in `tools/e2e-edit.mjs` was replaced: "fields are disabled in read only" became "no input exists". The lane note asks for exactly that.
- The builder moved the problems list under the canvas instead of floating it.
- Lanes 5 and 6 ran one model tier down at medium effort. Both passed the gate and the verifier's behaviour checks on the first try.

**Not yet.** The form offers the nine node kinds from the code schema, while this repo's intents use `module` and `api` (Board, call 3). The "Add intent" button can be cut off at the top edge after the view moves. Nobody has double-clicked the launcher files yet.

**The day in numbers.** 91 tests when the overhaul merged, 304 now. Six feature lanes, each gated by script and then checked by a verifier that never saw the builder's report. The verifiers found five real faults that had passed the builders' own tests, all in lanes 1 and 2, all fixed. `main` did not move.

### 2026-11-27, 12:45 PM  Night 1 goes to main, and the direction for editing

**What happened.** The owner looked at the frames and the report and said to merge. `night-1` goes into `main` as one squashed commit. The leftover test server from lane 6 was stopped with the owner's OK. New work starts on `day-2`.

**The owner's direction, paraphrased.** Blueprint is liked most for its nesting. It is not certain that nesting fits this tool, and one idea is that the code sits nested under the intent it realizes. Editing on the graph has to be easy and intuitive. Every lane ends with polish.

**What it changes.** Two lanes have a go: direct editing (rename in place, a right-click menu) and editing by wire (connect, disconnect, move, undo). Nesting is an experiment, built small in more than one variant and kept or dropped after a look at frames. Each lane note now carries a polish step.

**Evidence.** The squashed commit has the same tree as `night-1` at its last commit, and the gate and the end-to-end scripts were run on `main` in a clean checkout before the push. The pass lines are in the run log.

### 2026-11-27, 1:58 PM  Direct editing merged to day-2

**What happened.** Lane 7: a double-click on a node's title, or F2, opens a rename field right on the node. Enter saves, Esc cancels, a click elsewhere saves if the text changed. A right-click menu offers "Add intent here", "Rename" and "Edit details", and it works from the keyboard. A plus in a concept's header adds an intent. A double-click on a node no longer zooms the view. In read only none of it writes, and the menu says why.

**Why it matters.** The owner's bar is that editing on the graph is easy and intuitive. A rename used to take four steps through the side panel. Now it is a double-click where the eye already is.

**Evidence.** On `day-2` at `c5f3b04` plus the script fix `e42ee1d`: `PASS all (47.6s) - 4 steps, 329 tests`, `PASS e2e-edit` three runs of three, and `e2e-live`, `e2e-wires` and `e2e-drift-marks` pass. The independent verifier confirmed a byte-exact rename on a file with comments and Windows line endings, that an empty or unchanged title writes nothing, that a conflict keeps the outside change, and that the node keeps its size to 0.00 px when the field opens.

**What the verifier caught.** A double-click on a node that was not selected yet opened no field: the first click opened the side panel and shifted the view, so the second click landed on another node. The builder's script only renamed nodes it had selected first. A second, smaller agent fixed it (the panel and the shift now wait 250 ms, and a single click still opens the panel in about 330 ms) and added the missing case to the script. The orchestrator's own probe then double-clicked five unselected nodes and all five opened the field. The same agent added a rename hint on hover, a clear focus ring and a tab order that never leaves the panel.

**Calls taken.**
- The fix went to a fresh agent with a tight brief instead of back to the builder, which was past 150k tokens of context.
- One red on `day-2` after the merge was the script, not the product: it looked for the server's second start-up line the moment it saw the first. Three reruns passed unchanged. The script now waits for the line it checks.

**Not yet.** A right-click also opens the side panel, so the view shifts under the open menu (lane 8). A code node's title was not tested, since none is on screen in the example.

### 2026-11-27, 3:30 PM  Editing by wire merged to day-2

**What happened.** Lane 8: drag from a node's output pin to another node's input pin and the node hangs under the new parent. While dragging, the nodes that can take the wire are outlined and the rest are dimmed. A selected wire is removed with Delete or from its right-click menu. A node dragged into another concept box moves there, and the box lights up when it would take it. Every change shows a notice in a strip under the canvas with an Undo button, and Ctrl+Z or Cmd+Z undoes it unless a text field has the focus. A right-click now opens the menu and nothing else.

**How it works underneath.** A spec file holds one relation today, `parent`, so connect, disconnect and move are one edit: the writer sets or removes that line and `updated`, and keeps every other byte. The server runs every write one at a time, in the order it arrived. It checks a parent change against the spec files on disk at that moment and refuses a missing target, the node itself, a code node, a pair of kinds that do not fit, and a loop. It remembers its last 20 writes, and undo puts a file back byte for byte, or refuses if the file changed since.

**Why it matters.** The owner's bar is that editing on the graph is easy and intuitive. With lane 7 this makes the graph a place to rearrange a spec by hand, and undo makes it safe to try.

**Evidence.** On `day-2` at `9fc7885`: `PASS all (56.4s) - 4 steps, 391 tests`, `PASS e2e-edit (72.2s)` with real mouse drags, and `e2e-live`, `e2e-wires` and `e2e-drift-marks` pass. The orchestrator's two probes pass: 3 of 3 on loops and the empty parent line, 5 of 5 on the first double-click.

**What the verifier caught.** Fifteen of nineteen checks passed, including byte-exact writes on a file with comments and Windows line endings, undo order, and the token and origin guards. Three were real faults. Two parent changes sent back to back both passed the check against a graph that had not been rebuilt yet, and left a loop on disk. An empty `parent:` line could not be set, because the writer left out a space. A drag made while a rename was still being saved vanished without a word. A second, smaller agent fixed all three. The orchestrator's probe, which wrote a loop six times out of six on the unfixed code, now gets one accepted and one refused every time. A second verifier then passed 10 of 10: ten loop attempts refused, six writes at once each landed whole, and every undo restored its file byte for byte.

**Calls taken.**
- The fix went to a fresh agent with a tight brief, not back to the builder.
- That agent reported a green gate, and the gate was red on the orchestrator's run: two of its new tests sent requests together and expected the first one sent to win, which no network promises. The orchestrator rewrote those two tests to check what must always hold. Test code only.
- On the way the builder found and fixed a crash: a Windows file lock during a write took the server down. Writes now retry.

**Not yet.** Nobody has tried this with a real mouse in a real window. A spec file with no `parent` key is not a node, so it cannot be connected from the canvas. Relations other than `parent` do not exist in the spec format.

### 2026-11-27, 4:05 PM  Day 2 goes to main, and two questions from the owner

**What happened.** The owner looked at the editing lanes, said they look good and said to merge. `day-2` goes into `main`. The owner also asked two things. Should this be a VS Code extension, with the second thought that maybe it is not needed. And what about three layers of abstraction: the intent, how it works, and the actual code.

**The answers given.**
- VS Code: not now. The page works beside any editor, and the agent side belongs in a Claude Code plugin (ADR 0029). The cheap part of an extension, a click on a node that opens the file in the editor, can be had from the page with an editor link. A real extension is worth it once nodes are bound to code and there is something to show next to the code.
- Layers: yes, and it is the same question as nesting. The options, what others do and a small experiment are in [[2026-11-27 Layers - Approaches]]. It waits for the owner's go.

**Evidence.** The gate and the end-to-end scripts were run on `main` in a clean checkout before the push. The pass lines are in the run log.

### 2026-11-27, 5:40 PM  The inference script merged to day-2

**What happened.** Lane 9: `node tools/infer.mjs` reads the source folders that no declared intent claims and asks a cheap model what each is for. It sends file names, leading comments and top-level signatures, never whole files, and at most 12,000 characters a folder. Each proposal has a title in the style of this repo's intents, a short body, the symbols it was read from, the concept it belongs under, the declared intent it seems to restate, a confidence word, and a flag for code that is only a placeholder. Every anchor is checked against the real code. Results are cached by a hash of the code, the declared titles and the prompt, so a second run costs nothing. A spending cap stops a run. Nothing is written under `spec/`.

**Why it matters.** This repo has 12 declared intents and no link from any of them to code. The script found 66 things the code does or plans to do, in about 4 minutes and 6 cents. It is the bottom-up half of "declared and inferred": what the code seems to be for, to set beside what a person said it is for.

**Evidence.** On `day-2` at `2c84e63`: `PASS all (68.4s) - 4 steps, 454 tests`, and `PASS infer - 66 proposals from 42 folders, 0 calls, 42 cached`. Of the 66, 21 are marked planned and every one of those titles starts with "Planned:". 229 of 235 anchors name a symbol, and the other 6 are files with no top-level symbol. No anchor points at a missing file.

**Quality, three reads.** The builder's first prompt got 36 of 58 right, mostly because it described placeholder files as working code. After marking placeholders it judged 59 of 64 right and none wrong. An independent verifier drew eight at random and read the code: 6 right, 2 vague, 0 wrong. The owner was shown a sample.

**What the verifier caught.** Ten of twelve checks passed: the cache, the cap, the isolated model call with its arguments quoted, a byte-identical `spec/` folder, and a file comment that told the model to say something else and was ignored. Fixed afterwards by a second agent: planned code that read as built, a prompt 16 characters over its cap, 30 anchors that named a file where a symbol was meant, a restated intent that was not named, and a cache key that did not cover the prompt.

**Not yet.** The model now names a restated intent 14 times, and some are a stretch. A person has to settle those, which is what the next lane is for. Nothing shows on the graph yet.

### 2026-11-27, 6:35 PM  Handoff: lane 10 built, not merged

**What happened.** Lane 10 puts the inferred proposals on the graph: dashed, with the word "inferred" and a confidence word, "planned" where the code is a placeholder, a panel, and a count in the strip. Enter accepts and writes an intent file with `realized_by`, a double-click edits the title first, Delete dismisses, undo takes any of it back. The settled list lives in `.runs/infer/settled.json`. The session ended here on the owner's ask, before the lane was verified.

**Evidence so far.** On `inferred-graph` at `13c4655`, the orchestrator's own run: `PASS all (99.7s) - 4 steps, 491 tests` and `PASS e2e-inferred (49.7s) - accept, edit first, dismiss and undo by keys and clicks, read only sends nothing`. Scope is clean.

**Not done, and why it is not merged.** `tools/e2e-edit.mjs` failed once with a 30 second click timeout, and `tools/e2e-wires.mjs` fails its layout-time check on the lane and on `day-2` (3.2 to 3.7 s, limit 2.86 s). The dev PC was at 93% CPU from another program during those runs and the gate took twice its usual time, so load is the likely cause. It has not been re-run on a quiet machine, so a regression is not ruled out. No independent verifier has checked the lane.

**A lesson for the scripts.** The wires script compares the layout time with a number measured on the first night. A fixed number from another day fails when the machine is busy or the repo grows. It should be a generous cap or a ratio measured in the same run.

**Next.** The three steps are on the [[Board]].

### 2026-11-27, 8:20 PM  Inferred intents on the graph go to main, with one thing not right yet

**What happened.** Lane 10 is on `main` on the owner's OK. The proposals a model reads out of the code are drawn on the graph: dashed, with the word "inferred", a confidence word, "planned" where the code is a placeholder, and "same as" where the model says it restates a declared intent. Enter accepts and writes an intent file with `realized_by`. A double-click edits the title first. Delete dismisses, and a dismissed proposal stays away until its code changes. Undo takes any of it back. A count in the strip steps through them.

**The two reds from the handoff were not the lane.** Both were the test scripts.

- The wires script compared its layout time with a number from the first night. It now has a cap of 10 seconds. A ratio to the example page measured in the same run was tried first and dropped: it was about 5 on a quiet machine and 8 to 12 on a busy one, because laying out this repo is CPU work and loading the example mostly is not.
- The edit script had three races that only showed on a busy machine. A right-click at a fixed point could land on a node that had just appeared. The side panel could cover a menu in the corner. A listener for requests was removed before the last request was reported. Each now waits on the state of the page. On a busy machine it went 2 of 3 before and 5 of 5 after.

**What the verifier caught.** 14 of 16 held-back checks passed. Three faults, fixed by a second agent that did not build the lane:

- This repo's real report was refused whole. The page asked every proposal for two anchors, and the script keeps a proposal that has one. 7 of the 66 have one.
- Accept wrote anchors that point at files that are not there and said nothing. It still writes, because a bad anchor is a warning here and never a refusal. Now the notice says how many, and the proposal carries the warning before it is accepted.
- The count selected a proposal that was off screen and the view stayed where it was.

**Evidence.** On `day-2` at `86d42c2`, in a clean checkout: `PASS all (69.5s) - 4 steps, 494 tests`, and PASS for `e2e-edit`, `e2e-inferred`, `e2e-live`, `e2e-drift-marks` and `e2e-wires`. This repo's real report on a temp copy: 66 proposals in `/graph.json`, the strip says "66 inferred", no page error. Frames `10a` to `10h` are in `docs/05 - Log/Frames/2026-11-27 Day 2/`.

**Not right yet.** With its real report this repo shows 66 proposals beside 12 declared intents. The first view no longer fits, and one wire runs through two proposal boxes (frame `10g`). The wires script fails in a checkout that holds a real report and passes in one that does not, so nothing in git catches it. The builder and the verifier both worked in a checkout with no real report, and the fault only showed when the lane met the checkout that has one. The owner was told before the merge. The fix waits for a pick, on the [[Board]].

**Lessons.**

- Try a lane on the real data before it merges, not only on the example. A count and a load time said the real report was fine. A look at the wires said it was not.
- A time check in a gate needs a wide cap. Anything tighter measures the machine.
- Twice a run died with "out of memory" and once with "no space left on device" while other programs were open. That is the machine. The run is repeated, the code is not changed.

**Cost.** Verifier: sonnet at medium, 138k tokens, 11 minutes. Fix agent: sonnet at medium, 140k tokens, 23 minutes. Harness agent: sonnet at medium, 100k tokens, 43 minutes in two parts.

### 2026-11-27, 9:30 PM  Handoff: toward an everyday tool, two lanes built

**What happened.** The owner asked for a tool to use every day: the state of the project and the status of the spec visible at all times, the high-level implementation behind an intent, more of what the AI is thinking, a robot icon on what a model inferred, and a sign of which agent is working on what. That became lanes 11 to 15 on the [[Board]]. Two were built side by side, because they share no file.

- Lane 11, at a glance: a state bar across the top that counts the spec, the checks, the drift verdicts, the open proposals and the problems, where every count is a button that goes to the next node in that state. A legend that opens on the first visit. The robot on everything a model said. Key hints on a proposal before it is selected.
- Lane 14, first half: the live server reads the git worktrees of the repo and the run log, and `/graph.json` now says which lane changed which files and which intents those files belong to. Nothing is installed and nothing is written.

**Evidence.** The orchestrator's own runs on the committed heads. `glance` at `73aa83f`: `PASS all (53.9s) - 4 steps, 510 tests` and six end-to-end scripts PASS. `agents` at `a45172b`: `PASS all (115.1s) - 4 steps, 516 tests` and six end-to-end scripts PASS.

**Not done.** No independent verifier has seen either lane, and nothing is merged. The owner has not seen the frames of lane 11.

**Earlier the same evening.** Builds died with "no space left on device" although the data drive showed free space. The drive promised more space than the disk under it has. The owner freed space, and `main` at `2331256` then got the pass line it was missing: `PASS all (47.9s) - 4 steps, 494 tests`.

**Cost.** Lane 11 builder: opus at high, 211k tokens, 30 minutes. Lane 14 builder: opus at high, 177k tokens, 23 minutes.

### 2026-11-27, 10:26 PM  Lane 14 first half verified and on main

**What happened.** A fresh verifier ran 17 held-back checks against the live server on temp git repos. 16 pass. The data behind "which agent is working on what" is now on `main`: the live server reads the git worktrees and the run log, and `/graph.json` carries an `agents` list and `activity` on the nodes a lane touches. Nothing is drawn yet.

- The one fail, check 9, is not from this lane. Every code node carries an absolute `file://` path in `body.uri`, and it did before the lane. The lane's own `agents` and `activity` hold no absolute path. It is on the [[Board]] under Known.
- Proven by the verifier: a lane shows within 5 s and is gone within 5 s of its worktree being removed. Hostile file and folder names run nothing. Nothing is written and no lock file appears over 30 s of polling. 20 worktrees with 200 changed files each: one poll takes 1.4 s and `/graph.json` still answers in under 50 ms. With a git that sleeps 8 s, never more than one git process is alive, and none is left after the server stops.
- Found: the data says who is on what. It does not say since when (only the newest change), and it says doing what only when the run log has a line for the lane.

**Why it matters.** The owner asked to see which agent is working on what. This is the data for it, read from what is already on disk, with nothing installed.

**Evidence.** The orchestrator's gate on the merged head `cc08318`, each with exit 0: `PASS all (53.8s) - 4 steps, 516 tests`, `PASS e2e-agents (26.3s)`, `PASS e2e-live (34.5s)`, `PASS e2e-inferred (39.5s)`, `PASS e2e-drift-marks (24.3s)`, `PASS e2e-edit (71.9s)`.

**Not verified.** `e2e-wires` was not run on the merged head: the main checkout holds a real inference report, which makes it fail there (lane 12 on the Board). It passed on the lane head `a45172b` in its own checkout, and the merge adds only notes to that code. A real git killed in the middle of a write. Linux and macOS.

**Also.** The owner now leans to a VS Code extension as the main interface. Options and a recommendation are in [[2026-11-27 Interface - Approaches]], waiting for a pick. The owner also gave a standing OK to merge green and verified lanes into `main`.

**Cost.** Lane 14 verifier: sonnet at medium, 96k tokens, 8 minutes. Lane 11 verifier: sonnet at medium, 153k tokens, 16 minutes.

### 2026-11-27, 10:41 PM  Lane 11 verified, fixed and on main

**What happened.** The graph now reads at a glance. A bar across the top counts the spec, the checks, the drift verdicts, what a model inferred and the problems, and every count is a button that goes to the next node in that state. A legend opens on a first visit. The robot sits on everything a model said.

- A fresh verifier ran 16 held-back checks against the running page. 15 pass. The fail: in a window 900 px wide the bar was 1116 px wide and hid four items from the mouse.
- A second agent fixed it. The bar wraps (two lines at 900 px, four at 480) and stays one 36 px line at 1280. The legend lists only node kinds the graph holds. New end-to-end cases check 900, 700 and 480 px wide and a window 600 px tall.
- The orchestrator looked at all eight frames. Verdicts are in `docs/05 - Log/Frames/2026-11-27 Day 2/README.md`, `11a` to `11h`.

**Why it matters.** The owner said it was hard to tell at first sight what is what, and wants the page in an editor panel, which is narrow. The verifier's one fail was exactly the narrow case.

**Evidence.** The orchestrator's gates, each step with exit 0. Lane head `1a1a223`: `PASS all (51.5s) - 4 steps, 513 tests` and six end-to-end scripts PASS. The merge with lane 14, `c5cbcc6`, in a checkout with no local report: `PASS all (65.3s) - 4 steps, 535 tests`, `PASS e2e-glance (34s)`, `PASS e2e-agents (26.3s)`, `PASS e2e-edit (70.6s)`, `PASS e2e-inferred (37s)`, `PASS e2e-live (35.5s)`, `PASS e2e-drift-marks (22.2s)`, `PASS e2e-wires (40.1s)`.

**Not verified.** The fix had no second verifier: its proof is the new end-to-end cases and the frames. A first load in a narrow window. A real mouse in a real browser window. Key hints on hover were seen in frames only.

**Not yet.** The problem count shows twice when there is a problem. No single "needs attention" total (call 9 on the [[Board]]). The graph is not fitted again when the window narrows. On this repo the graph under the bar is still crowded, which is lane 12.

**Lessons.**

- A held-back check at a narrow width found what the builder, the gate and the orchestrator's look at the frames all missed. Every page lane gets one from now on, at 900 and 480 px.
- The first builder left its sections of the lane note empty. The orchestrator fills Results from its own gate, so the note is whole either way.

**Cost.** Fix agent: sonnet at medium, 127k tokens, 10 minutes.

### 2026-11-28, 12:58 AM  Lane 16: the graph in a panel of VS Code, on main

**What happened.** The owner said to go on with a VS Code extension as the main interface. A research pass wrote the recipe from the official docs, [[0032-a-thin-vs-code-extension-around-the-page]] records the decision, and lane 16 built the first step.

- A thin extension starts the live server we have and shows the page we have in a panel, as an iframe with a small relay. The page and the server did not change, apart from one new file on the page that tells its parent window when the graph is laid out.
- `open-in-vscode.cmd` opens a separate VS Code window with its own profile and the graph in a panel. Nothing is installed in the owner's editor.
- The shell's half of "graph to code" works: a message from the page opens a file at a line beside the panel, and any path outside the workspace is refused.
- Both launchers now rebuild a page that is older than its sources. Before, the browser launcher showed the old page after a merge.

**Why it matters.** The owner wants one place to work: the graph and the code side by side, linked. This is the frame for it. The links themselves still need anchors (call 3 on the [[Board]]).

**Evidence.** A verifier ran 17 held-back checks on the machine's real VS Code: 16 pass. The owner's own VS Code folders were identical before and after, a bystander window survived, no process was left. The one fail (no built page showed a faint "not found") was fixed by a second agent. The orchestrator's gate on `5d7f4d7`, each with exit 0: `PASS all (57.9s) - 4 steps, 571 tests`, `PASS e2e-extension (20.8s) - panel 6072 ms, 11 nodes, open and refuse, server stopped`, and seven other end-to-end scripts PASS.

**Not verified.** The fix had no second verifier: its proof is unit tests and one new end-to-end case. The messages for a missing `node` and a server that exits early are unit tested only. Nobody has used the panel by hand.

**Not yet.** The first-visit legend covers a narrow panel. The page is dark in a light editor. The editor's shortcuts do not fire while the page has the focus. A click on a node opens no code yet.

**Lessons.**

- Proving the three risky parts first (the development flag with its own profile, Playwright starting VS Code, the iframe inside the webview) took minutes and all three held. The lane then ran straight through.
- Every VS Code a script starts gets its own user data folder, and a guard refuses to start without one. The verifier listed the owner's real folders before and after to prove nothing leaked.
- Two held-back checks for lane 12 asked for more than its lane note did. A held-back check may be stricter than the note only on purpose, and then it is information, not a fail.

**Cost.** Research: sonnet at medium, 94k tokens, 4 minutes. Code facts for lane 12: sonnet at medium, 65k tokens, 1 minute. Lane 16 builder: opus at high, 161k tokens, 23 minutes. Lane 16 verifier: sonnet at medium, 159k tokens, 16 minutes. Lane 16 fix: sonnet at medium, 76k tokens, 8 minutes. Lane 12 builder: opus at high, 270k tokens, 26 minutes. Lane 12 verifier: sonnet at medium, 180k tokens, 26 minutes.

### 2026-11-28, 1:30 AM  Lane 12: a first view that fits, on main

**What happened.** The owner named three faults after lane 11 and asked that each be solved the way a person would expect. Lane 12 took all three.

- The proposals fold. Each concept shows one dashed row such as "16 inferred" and a click opens them in place. On this repo the 66 proposals no longer crowd the view: the whole declared graph is in the first view and no wire runs through a box.
- The graph fits again when the window or the panel changes size, until the person moves the view. The key F fits.
- Problems have one place: the count in the bar opens a list under the bar, and each row says the file, what is wrong and what to do next.
- After the verifier: the legend lies over the canvas instead of squeezing it, and a narrow window starts without it. `?focus` now selects the node, which the editor's "reveal in graph" needs.

**Why it matters.** The page now lives in a narrow editor panel. A first view that cannot be read there makes the tool useless for every day.

**Evidence.** A verifier ran 24 held-back checks: 20 pass, and a second agent fixed the two real faults. The orchestrator's gate on the merged tree `da33e2b`, each with exit 0: `PASS all (69.8s) - 4 steps, 592 tests`, `PASS e2e-fold (78.9s)`, `PASS e2e-wires (51.5s)`, and seven other end-to-end scripts PASS, the extension check among them. `e2e-wires` also passes in the main checkout, which holds the real report: the fault open since lane 10 is closed.

**Not verified.** The fix round had no second verifier: its proof is the new end-to-end cases and the orchestrator's look at five frames. Nobody has used the fold inside the editor panel by hand.

**Not yet.** Unfolding one concept lays out the whole graph again and the rest moves. An unfold takes about a second. At 480 px the text is too small to read.

**Lessons.**

- A fix agent stopped and asked instead of loosening a check that had only passed for the wrong reason. The answer was a decision in one message, and it finished in five minutes. A stop clause that names "no assertion loosened" is worth its line.
- A verifier's cleanup deleted temp files matching a short prefix, and some may have been another verifier's. Each agent names its temp folder after its lane and deletes only that.
- Two lanes side by side worked because their files were split before the start: the page lane was told which two page files belong to the extension lane, and the other way round.

**Cost.** Lane 12 fix: sonnet at medium, 132k tokens in two parts, 23 minutes. The other agents of the night are in the entry before this one.

### 2026-11-28, 4:00 AM  Lane 13: an intent opens and shows its code, on day-2

**What happened.** The owner asked for a night of work: lane 13, then polish, research and UX passes.

- An intent with code shows one count such as "2 code". A click, the key O or the menu opens it in place, and it lists the code it is bound to: the symbol and the file, in the spec file's order. Open, the count reads "hide 2 code".
- A row is a way to the code. In the editor panel a click opens the file at the line. In a browser tab it selects the code node and brings it into view. A double-click or Enter on a code node opens the editor too.
- An anchor whose code is gone says "code not found" on its row. A missing symbol says the file was linked instead.
- The live server now lists each node's anchors in order, and code nodes carry a path from the root and a line. The absolute `file://` path that every code node carried is gone.
- The right-click menu is drawn above the side panel, a fault on the Board since lane 7.
- A first-time walk through the page and the editor panel ranked 18 confusing moments with 28 frames ([[2026-11-28 First Use Walk]]). A research pass measured the worst, a first view too small to read, and what fixes it ([[2026-11-28 Readable First View]]). Lane 17 takes those fixes.

**Why it matters.** Until tonight the graph never led from an intent to its code. Now it does, and from there into the editor.

**Evidence.** A verifier ran 21 held-back checks: 19 pass, and a second agent fixed the one real fault. The numbers are in [[nested-code]] under the orchestrator's check. Gate on the lane head `2ab81f7`: `PASS all (109.6s) - 4 steps, 624 tests`, `PASS e2e-nested (91.5s)`.

**Not verified.** The gate on `2ab81f7` was not clean in one pass: `e2e-edit` crashed once and `e2e-drift-marks` failed 2 of 4 runs, both on a busy machine and both in code this lane did not touch. So the lane is on `day-2` and not on `main`. The fix round had no second verifier. The frames in the lane's folder were taken before the fix.

**Not yet.** On this repo no declared intent is bound to code (the anchor format, ADR 0030, is still proposed), so only an accepted proposal has anything to open. Proposals themselves do not open. The code block lies below the first view.

**Lessons.**

- A held-back check on scope must name the lane's base commit. The verifier compared against an older commit and counted the orchestrator's own Board line as the builder's.
- Three end-to-end scripts go red when two gates run at once. A gate that is only green on a quiet machine is not a gate for a night with several lanes.
- The session's host program restarted once in the night. Both agents came back from their transcripts and lost nothing, because each had committed or written its files as it went.

**Cost.** Lane 13 builder: opus at high, 308k tokens, 43 minutes. Verifier: sonnet at medium, 170k tokens, about 20 minutes. Fix: sonnet at medium, 140k tokens, 41 minutes, most of it spent on the flaky script. The walk: sonnet at medium, 139k tokens, 11 minutes. The research: sonnet at medium, 108k tokens, 4 minutes.


### 2026-11-29, 4:00 AM  Steady checks, a harness not tied to one provider, step 1 built

**What happened.** The owner asked to catch up, continue, and research how to turn the tool into an end-to-end harness that is not tied to one provider.

- Steady checks is on `day-2` (merge `08eb8ec`, lane head `31518f0`). `e2e-edit`, `e2e-nested` and `e2e-drift-marks` wait on page state through a small helper, `tools/e2e-wait.mjs`, and each held 5 of 5 under a 7-core burner and 5 of 5 on a quiet machine. Nothing was loosened. The 400 ms single-click bound in `e2e-edit` is now timed on the page clock, from the press to the first frame with the panel.
- Two research notes and an approaches note on a harness ([[2026-11-29 Harness - Approaches]]). The owner picked option B: two small seams, Claude stays the default. Recorded as [[0033-a-harness-not-tied-to-one-provider]].
- Step 1, lane `model-port`, is built at `cc10db7`: the judge and the inference call one port, `claude -p` stays the default adapter with its argv unchanged, and a `fetch` adapter reaches any OpenAI-compatible endpoint. `node tools/drift.mjs --provider X --model Y --repeat N` compares judges on the seeded cases. An unknown cost prints "cost unknown", never `$0`. No dependency added.
- A third research note on how others build a "how it works" layer and a single prompt box ([[2026-11-29 Layers and Prompt Box - Others]]), from the owner's thought of the same night. Call 13 on the [[Board]].

**Why it matters.** The gate can now be trusted on a busy machine, which a night of parallel lanes needs. And the drift check, the one part we built that calls a model, no longer depends on one vendor.

**Evidence.** Steady checks on its head: `PASS all (70.9s) - 4 steps, 624 tests`, `PASS e2e-nested (73.6s)`, `PASS e2e-drift-marks (24.2s)`, `PASS e2e-edit (72.6s)`. Model port: `PASS all (70s) - 4 steps, 656 tests`, its new test file 32 of 32 five runs in a row, all against a fake endpoint.

**Not verified.** The model port has had no held-out verifier yet and no live call to another provider (the owner has not picked one). Its default model ids and its one price are starting points. Why `Enter` on a code row once failed to select its code is not proven: the script now waits for the focus first, and a one-frame flicker in the page is suspected.

**Lessons.**

- One agent's CPU burner turned another lane's gate red: `live-activity.test.ts` timed out at 5 s twice in the full suite and passed 22 of 22 alone. A load test needs the machine to itself, or the other gates wait.
- The model port builder stalled with an hour of work uncommitted. It was asked to commit in whole steps and did not. The work was on disk, so the orchestrator could gate it, fix two lint lines and commit. A brief should ask for the first commit early, with a time in it.
- The first steady checks agent stopped with one of three scripts done, and the second hit its time box with one more. Giving each agent one script would have fit the box.

**Cost.** Steady checks: two sonnet agents at medium today, 138k and 111k tokens. The first one, on 2026-11-28, did not report. Model port builder: sonnet at medium, stalled, tokens not reported. Three research agents: sonnet at medium, 95k, 138k and 85k tokens, 6 to 8 minutes each.

### 2026-11-29, 5:35 AM  The model port, verified and on day-2

**What happened.** The owner said continue, so the board's next step ran: verify the model port, then merge it.

- A fresh verifier (sonnet, medium) ran 15 held-back checks against fake endpoints, with no paid call. 14 passed. The default argv for `claude` is byte for byte the base's, for the judge and the inference. The key appears nowhere in output or written files, even when the endpoint echoes it back. The call cap stops at 40 when cost is unknown. `--repeat 3` with one flipped case reports 26 of 27 and 1 flip.
- The fail: a bad `--provider` still wrote `report.json` and `latest.json`. The cause was older than the lane, in `tools/drift.mjs`. It mattered because the live page reads `latest.json`, so a typo in a flag wiped the drift marks. Fixed in `63cd89f`: no report, nothing written, the way `tools/infer.mjs` already did. A free provider's line now says "free" in place of `$0.0000`.
- `day-2` moved to the lane (`fd2bf5b`) and is pushed. `main` waits for the owner.

**Why it matters.** The drift judge can now be compared across providers on the seeded cases with one flag, and the default Claude path is proven unchanged, live.

**Evidence.** On `79fff45` (day-2 merged into the lane): `PASS all (144.5s) - 4 steps, 657 tests`. The port's test file 33 of 33, five runs in a row. `PASS e2e-drift-marks (40.6s)`, `PASS e2e-inferred (57.8s)`. Live with no flags: `PASS drift (75.5s) - caught 4 of 4 breaking, missed 0, wrongly flagged 0 of 5 harmless, 7 judged pairs, $0.0033`. Verifier report: `.runs/day-3/verifier/model-port.md` (not in git).

**Not verified.** No real call to OpenAI, OpenRouter, Ollama or LM Studio. The default model ids and the one price in `providers.ts` are still starting points. The full end-to-end set did not run on this head, only the two scripts that read drift and inference reports.

**Lessons.**

- Two of four full gate runs today failed on `live-activity.test.ts` alone, at 5 s, with the CPU at 100 percent from programs outside the project. That test takes 6.8 to 7.3 s on a loaded machine against its limit. It passes 22 of 22 alone. It needs a wait on state or its own time budget before it blocks a real merge.
- A spec file changed in a lane's worktree, saved from the editor panel with editing on. It broke one test in that lane's gate. The owner said revert it. A worktree used to try a build should be opened read-only unless editing is the point.

**Cost.** Verifier: sonnet at medium, 135k tokens, 64 tool calls, 23 minutes. The live check: $0.0033.

### 2026-11-29, 8:00 AM  Lane 17 verified and fixed, waits for a look

**What happened.** The board's next steps after the model port: gate lane 17, verify it, one fix round, frames to the owner. And the end-of-day page.

- Lane 17 merged `day-2` and passed its full gate. A fresh verifier ran 25 held-back checks against the running app: 20 passed. Text is 9.1 px at 1440, 700 and 480. Every pin grabs at 18 px or more. Accept draws in 437 to 628 ms. Its fails: the minimap sat on the foot line while the legend was open and cost about 3.5 ms per frame in pans, the first-visit legend covered 3 nodes of this repo at 1440, and the example's bar took 3 rows at 480.
- The owner's two calls: the minimap goes off behind a switch until the code block has its own layout, and the legend no longer opens by itself. The "?" carries "what the marks mean" until it was opened once.
- Fix round (`c29cea5`): both calls, the bar holds 2 rows at 480 ("marks" under 600 px, the full words in the title), and F again shows the foot line again. Older scripts follow the new legend at the same widths. Then the sheet (`202d3fb`): the body field starts at 96 px, so Save shows without a scroll.
- An uncommitted spec edit in the lane's worktree, saved from the editor panel at 1:57 AM, broke one test of the gate. The owner said revert it.
- The end-of-day page is published, private: what was built since night one, a diagram per piece, 29 frames, the calls.

**Why it matters.** This repo's first view can be read at every width without zooming, and nothing lies over the graph on a first visit.

**Evidence.** Gate on `dc32ef9`: `PASS all (123.8s) - 4 steps, 681 tests`, and all 11 end-to-end scripts on the head before it. After the fix round: `PASS all`, 688 tests, `e2e-readable` 5 of 5, `e2e-glance`, `e2e-fold` 3 of 3, `e2e-extension` PASS. On `202d3fb`: `PASS all (185.7s) - 4 steps, 688 tests`, `PASS e2e-readable (132.6s)`. The new Save check failed with the old 180 px body (Save at 816.5, the sheet ends at 788) and passes with 96. Verifier report: `.runs/day-3/verifier/readable.md` (not in git).

**Not verified.** The fix round had no second verifier. `e2e-readable` ran once after the Save check was added. Nobody has used lane 17 by hand. `e2e-nested` passed on the lane in 6 of 7 runs today, the fail was its timing bound (see Known on the [[Board]]).

**Lessons.**

- Run log and Devlog times this morning were first written in UTC, which the run folders use. The machine is UTC-5. Read the clock before writing a time.
- The flaky test failed 4 of 6 full gates, not the 2 of 4 written at 5:35 AM. Count every gate of the day, not only one lane's.
- Comparing a timing across lanes only holds on the same machine state. Alternating runs of both heads showed lane 17 costs about 120 ms, where the old numbers suggested 500.

**Cost.** Lane 17 verifier: sonnet at medium, 222k tokens, 38 minutes. Fix round: sonnet at medium, 163k tokens, 66 minutes. Page draft: sonnet at medium, 181k tokens, 7 minutes.

### 2026-11-29, about 4 PM  Lane 17 and the model port on main

**What happened.** The owner said to merge into main, with lane 17 included. Lane 17 merged into `day-2` (`6292585`), the full gate ran on that head, and `main` moved to `day-2`.

- The gate: verify and the 10 end-to-end scripts passed. `e2e-readable` failed 5 of 5 before it tested anything: it looked for the real inference report two folders up, which is right from `.wt/<lane>` and wrong in the main checkout. It now looks in its own folder first. `e2e-fold` and `e2e-nested` have the same lookup and quietly skip their block on this repo in the main checkout. That is on Known.
- Two thoughts of the owner went on the Board for research later: intents that go stale against each other (call 14), and workflow preferences a person can set (call 15).

**Why it matters.** `main` now has the readable first view and a model port that is not tied to one provider.

**Evidence.** On `6292585`: `PASS all (126.3s) - 4 steps, 688 tests`, and `e2e-live`, `e2e-edit`, `e2e-wires`, `e2e-drift-marks`, `e2e-inferred`, `e2e-agents`, `e2e-glance`, `e2e-fold`, `e2e-nested`, `e2e-extension` PASS. `e2e-readable` after its fix: see the run log.

**Not verified.** `e2e-fold` and `e2e-nested` did not run their block on this repo in this gate. GitHub CI on the new `main` was not watched to the end in this session.

**Lessons.**

- A `node -e` script in double quotes ran every backtick in its text as a shell command. One of them started `e2e-nested --frames`, which rebuilt the page while `e2e-readable` used it. Write text with backticks through a file or a quoted heredoc, never inside a double-quoted shell string.
- A script that finds the main checkout by going two folders up works only from a worktree. Look in the script's own folder first.

### 2026-12-06, about 4 AM  Two lanes start, and the two scripts run their repo block everywhere

**What happened.** `e2e-fold` and `e2e-nested` got the lookup `e2e-readable` has: the real inference report in the script's own folder first, then two folders up (`2721464`). Both now run their block on this repo in the main checkout. Then lane 18 (steady boxes) and the second half of lane 14 (the agents view) started side by side, each in its own worktree from `bb59fbd`. Their lane notes gained a seams section and the split of files between the two.

**Why it matters.** The gate on the main checkout now proves what it says it proves. The 2026-11-29 failure of `e2e-nested` ("the title moved 482 px on open") came from five other runs sharing its page build: alone, the title moved 0 px.

**Evidence.** Main checkout, alone, quiet machine: `PASS e2e-nested (94.4s)`, repo block with click to settled median 1149 ms of 899, 983, 1149, 1310, 1628. `PASS e2e-fold (52.1s)`, repo 66 proposals folded into 6 rows, unfold of the largest concept 783 to 1126 ms over 5. `PASS all (98s) - 4 steps, 688 tests`. Frames of lane 13's merged state: 11 under `.runs/frames-lane13` (not in git), two looked at by the orchestrator.

**Notes.** The Board lost its finished items and its Known list moved to [[Known]], because the notes read at every start had grown past their budget.

### 2026-12-06, about 6:20 AM  Lane 14, second half: who is at work, on the page and on day-2

**What happened.** The page now draws what the first half put in `/graph.json`. The bar has a group that reads "2 at work", "1 idle" or "nobody at work". A click opens a list under the bar: one row per lane with its task or branch, role and model, how long ago, its files and what it touches on the graph. Lanes with no changes fold into one line. A node or a code row a lane touches carries a pen mark, filled when at work and dashed when idle, never the robot. A click on a row lights that lane's nodes and dims the rest. Merged into `day-2` as `6650d2b`. See [[agents-view]].

**Why it matters.** The owner asked to see which agent is working on what at all times. On this repo the first look showed the two lanes being built that morning, and an old worktree holding two changes nobody had committed.

**Evidence.** Lane head `8559cb1`: `PASS all - 4 steps, 705 tests`, `PASS e2e-agents-view`. Verifier with 19 held-back checks: 17 pass, 0 fail, 2 not proven. `day-2` after the merge: `PASS all (159.2s) - 4 steps, 705 tests` and 11 end-to-end scripts PASS, `e2e-nested` on its second run (first run 1684 ms against 1500 at 100 percent CPU, then 1143 ms at 10 percent).

**Not verified.** Inside the editor panel. `e2e-extension` was not run. The first seconds after a server start read "nobody at work", see [[Known]].

**Cost.** Builder: opus at high, 303k tokens, 70 minutes. Verifier: sonnet at medium, 121k tokens, 9 minutes.

### 2026-12-06, about 7:15 AM  Lane 18 built, two gates failed, parked for the owner

**What happened.** Lane 18 (steady boxes) was built on branch `steady-boxes`. A toggle no longer runs the layout engine: every box keeps its home place, and only what a grown box would overlap is pushed down or right. The first gate found a fault the builder had not: `e2e-fold` failed 3 of 9 runs on a fast machine. A fix round found the cause and went further, so the fold row now stays where it was clicked with the proposals below it. That change broke `e2e-readable`, 2 of 2. Two failed gates park a lane, so it waits at `f6e9bd2`. See the handoff on the [[Board]].

**Why it matters.** The main promise holds in numbers: unfolding the largest concept of this repo moves 0 of 10 other boxes, where a full layout moved 7 by up to 1619 px. Folding everything gives every box back within 0 px. It is not merged because one older check fails.

**Evidence.** At `8265d10`: `PASS all (169.6s) - 4 steps, 702 tests`, and wires, readable, live, edit, drift-marks, inferred, agents, glance PASS. `e2e-fold` 3 of 9 FAIL "the header moved 516 px on fold", all at 26 percent CPU or less. The page built from the base: 0 of 6. At `f6e9bd2`, as reported by the fix builder and not run again by the orchestrator: 706 tests, 0 of 11 header fails, `e2e-readable` FAIL 2 of 2.

**Not verified.** Nothing of lane 18 went to a verifier. The switch that gives the old layout back was not tried after the fix round. Speed: the 1500 ms limit failed often that morning, on the lane and on `day-2` alike, while programs outside the project used the CPU.

**Cost.** Builder: opus at high, 264k tokens, 77 minutes. Fix round: opus at high, 188k tokens, 69 minutes, against a 45 minute box.

**Lessons.**

- A speed target written into a lane note before anything was measured became an assertion that failed on the first busy machine. A target is printed as met or not met. Only a limit that was measured on the real machine fails a run.
- A script's click on an element outside the window scrolls the pane to reach it, and React Flow puts the scroll back a few ms later. A position read in between is off by the scroll. It also showed a real fault: the thing a person clicks should not leave the window.
- The CPU load read once at the start of a run says little. An editor outside the project was busy on and off all morning. For a timing, run the two builds in turn on the same machine, or wait for a quiet one.

### 2026-12-06, about 10 PM  Lane 18 on day-2 after a third round

**What happened.** The owner said continue. A fresh builder took the one failing check of lane 18 and measured it first. The store had the fourth accepted intent selected all along: the click's keep-in-view pan landed about 700 ms late, after Enter, and the accept's layout then put the new intent above the window, where React Flow draws nothing. Now a node the page picks after an accept moves clear of the panel as soon as it is measured (`b9f142f`). The gate was green, a fresh verifier ran 26 held-back checks, and the lane merged into `day-2` as `3f1089e` with one conflict of two added lines.

**Why it matters.** Opening a fold or an intent no longer throws the graph around. On this repo's largest unfold 0 of 10 other boxes move (was 7, by up to 1619 px), the clicked row stays under the mouse, and closing everything gives the first view back to the pixel. The verifier's numbers also say what is not good yet: unfolded cards stand a card's height apart, and two columns do not fit an editor panel. A polish round takes those.

**Evidence.** Lane head `b9f142f`: `PASS all (83.7s) - 4 steps, 707 tests`, `e2e-fold` 10 of 10, `e2e-nested` 5 of 5, `e2e-readable` 5 of 5, seven other scripts once, 28 of 28 runs, CPU mostly under 40 percent. Merged head `3f1089e`: `PASS all (78.9s) - 4 steps, 724 tests`, 18 of 18 runs with `e2e-agents-view` among them. Verifier: 15 pass, 4 fail, 1 not proven, 4 measured. The fails and the numbers are in [[steady-boxes]], "Orchestrator's check". Speed: unfold 798 ms median (target 1000, met), open intent 883 ms (target 800, not met).

**Not verified.** `e2e-extension` was not run. Dragging an intent between concepts while a third is unfolded. The verifier's base page was `day-2`, not the lane's base commit itself.

**Cost.** Round 3 builder: opus at xhigh, 230k tokens, 51 minutes. Verifier: sonnet at medium, 176k tokens, 21 minutes.

**Lessons.**

- A check that failed "always on the fourth" was a fault of the view, not of the state. The probe that named it logged who wrote the store and where the node stood on screen. The brief's two guesses were both wrong, and it had said to treat them as guesses.
- Checks that only measure (how tall a card draws, what fits at 700 px) gave the next round its scope. A frame at a readable zoom had hidden the air between cards, the fit-all frame showed it.
- One build failed with a full disk, from a program outside the project. A failed webview build leaves the output folder empty, so a later run with `--no-build` fails in a confusing way.

### 2026-12-06, about 11:30 PM  Lane 18's polish round is built, not merged

**What happened.** A polish round took the verifier's numbers. A proposal card is now sized as it draws, with its title measured on a canvas: the old estimate wrapped the title in the room left beside marks a proposal never draws, and gave each card 66 to 86 px of air. Proposals unfold in one column up to 24, a pushed box keeps 64 px to a box it only met because of the push, and Tab goes from an open row to its first proposal. It is on branch `steady-boxes` at `cafb1bb`.

**Why it matters.** Cards stand 32 px apart, was 99 to 119. The largest concept is 498 by 2546 in one column and 982 by 1520 in two. One column fits an editor panel and pushes no neighbour sideways, two columns show all 16 at once in a wide window. The pick is the owner's, call 19 on the [[Board]].

**Evidence.** At `cafb1bb`, by the orchestrator: `PASS all (72s) - 4 steps, 728 tests`, `e2e-fold` 5 of 5, `e2e-readable` 15 of 15. By the builder: `e2e-nested` 3 of 3, wires, inferred and agents-view once. The four frames were looked at by the orchestrator.

**Not verified.** `e2e-readable` failed once in 26 runs at that head with "the accepted intent ... is not selected", cause not found. The orchestrator's guess (the pan gives up on a node that is never drawn) was tested by a second builder and was wrong: 40 accepts, the node drawn and measured within 2 frames each time. No verifier saw the polish round. The new push rule is proven by a unit test only, because one column no longer makes the sideways push on the page.

**Cost.** Polish builder: opus at high, 198k tokens, 34 minutes. The builder that tested the guess: sonnet at medium, 79k tokens, 13 minutes, and it changed nothing.

**Lessons.**

- A cause read from the code is a guess until a probe shows it. The brief said to confirm it first and to stop if it did not hold, and that stop saved a fix for a fault that was not there.
- A check that fails once in 26 says one line. It needs to dump its state when it fails, or the next failure teaches nothing either.

### 2026-12-07, about 1:30 AM  Everything built is on main, and a wider aim

**What happened.** The owner picked the recommended side of calls 16 to 19, so three lanes have a go and a note: the next proposal after an accept, a docked details panel, and marks only where they say something. The polish round of lane 18 passed its gate, a fresh verifier gave 4 pass, 4 small fails and 2 measured, and it merged. On the owner's word `main` moved to `day-2` for the first time since 2026-11-29, and the merged worktrees and branches were pruned. The owner also set a wider aim: this grows into the next IDE, built by a system that is fast. Three research passes and the orchestrator's thinking are in [[2026-12-07 Next IDE - Approaches]].

**Why it matters.** `main` now shows what the tool is. The approaches note says where it could go without a rewrite or a fork: the way this repo is built by hand is the loop the product should run, the code splits by seams into a core, a protocol and thin shells, and the 0.8 s click is a drawing cost that React Flow 13 and changes by id should cut.

**Evidence.** Gate at the polish head: 32 of 32 runs, 728 tests. Gate on the merged head `fd44dd8`: 14 of 16, with `e2e-live` passing on a second run and `e2e-extension` unable to start because VS Code had an update waiting. Not verified: the extension on this head, and every number in the research that came from a search summary.

### 2026-12-08, about 3:30 AM  Lane 19 on day-2, and the first open jump fixed

**What happened.** Lane 19 is built and on `day-2`. After an accept or a dismiss the next proposal of the concept is selected at the press, before the server answers, the pressed one dims and the view stays. Five presses of Enter or five clicks at one spot settle five. Its gate showed a fault that was not its own: `e2e-nested` failed 1 run in 10 on the lane and on its base alike. The brief gave a font guess as a guess, and a probe showed something else within the hour: a live update that changes nothing kept the server's node order, a child before its concept, and the page drew the intents 470 px off for one frame. One call fixes it. The fresh verifier of lane 19 found two real faults in 21 checks. In a narrow window only 3 of 5 clicks at one spot landed, which is fixed. With 8 proposals the view moved 528 px on two of five accepts, which is not.

**Why it matters.** The view move is not in the lane's code. The first layout is worked out again after every accept and at some counts gives the concept another shape. Lane 18 made an unfold steady and an accept needs the same, so it is call 26. It is also the third lane in a row where a held-back check on another fixture found what the builder's own script could not: the builder's five proposals passed its view check every time.

**Evidence.** Gate on the merged head `d0c76ce`: 20 of 20 runs, 742 tests. Lane 19 alone: 24 of 25 at `aba6732`, 12 of 12 at `602f4d0`. The jump fix at `a50338e`: 14 of 15, with `e2e-nested` 10 of 10 where it was 9 of 10 twice, and its unit test fails on the old line. The one fail there was the old "accepted intent is selected" check of `e2e-readable`, whose rule lane 19 replaced. Not verified: `e2e-extension`, the narrow sheet by eye, and four checks the verifier had no time for. Agents: the builder on opus at high effort, 250k tokens. A verifier, two fixes and a probe on sonnet at medium, 151k, 90k, 130k and 96k.


### 2026-12-08, about 5:45 AM  Lane 21 on day-2: a mark only when it says something

**What happened.** A node with no check linked draws no "pending" mark any more. This repo showed 22 of them, one on every spec node, and shows none now. The panel says "No check linked" with what to do, the legend has a "no mark" line, and the bar counts as before. A node whose check is linked and has no result yet keeps its mark. One switch brings the old marks back.

**Why it matters.** A mark on every node told no node from another. The first view of this repo is quieter and the titles get the room.

**Evidence.** Gate at `29cc6e1`: `PASS all`, 750 tests, 12 of 12 runs of the scripts without a time bound. The two scripts with a 1500 ms bound ran base and lane in turn, 3 each, and failed about every second run on both sides, with the CPU at 52 to 100 percent from programs outside the project. Verify on the merged head `f95142e`: 750 tests. A fresh verifier: 10 of 13 held-back checks pass, one measured, one accepted (5 boxes are shorter by a text line, no place moved). The frames were looked at by the orchestrator. The table is in [[quiet-marks]].

**Not verified.** `e2e-extension`. A full green run of `e2e-fold` and `e2e-nested` on a quiet machine.

**Cost.** Builder: opus at high, 164k tokens, 44 minutes. Verifier: sonnet at medium, 95k tokens, 16 minutes.

**Lessons.**

- A time bound is only worth reading against the base run beside it. Tonight the machine was busy with other work, and a lane that draws less looked 100 ms slower until the base was run in turn with it.

### 2026-12-08, about 7:40 AM  Lane 23 on day-2: places stay put through an accept

**What happened.** Call 26 was taken as a yes under the owner's yes to everything open that night, to be confirmed. It took two rounds. Round 1 found why a concept changed shape: its intents have no wires between them, so the layout engine treats each as a piece of its own and packs the pieces in rows about as wide as the square root of their area times 1.6. Six intents made one column, seven made two. One option for the inside of a box fixes it, and a concept is one column now. A fresh verifier passed it on the small example and failed it on this repo's own graph: the first accept in a concept still moved it 1058 px to the left. Round 2 found the same packing one level up, where the concepts themselves stand, on the base to the pixel. No option helps there without moving today's first view. So the top level now keeps the places it got at the load, and a concept that grows pushes what it would cover down or right, the rule lane 18 made for an unfold. The page's own pick also pans only when less than half of the picked box shows.

Beside it: `e2e-fold` failed about 1 run in 5 on "Space on the row did not fold" under load. A probe with dumps showed the script at fault, not the focus: Space did fold, and the folded row had left the drawn window. Fixed in the script. It showed a small fault of the page on the way, now in [[Known]].

**Why it matters.** Triage is accept after accept. On this repo every third or fourth accept threw the map away: 64 boxes moved on one press. Now five accepts move nothing outside the concept left or up.

**Evidence.** Lane 23 at `9d96edf`: `PASS all`, 758 tests, 12 of 12 runs of the scripts without a time bound. The second verifier, base and head side by side on a copy of this repo: 0 boxes outside the concept moved left or up on each of 5 accepts, 5 undos 0 px, 0 overlaps, fold and open back within 0 px, dismiss, add by hand and a deleted file keep to the rule. Merged head `b360c5e` with lanes 21 and 23 and the script fix: `PASS all`, 766 tests, 11 of 15 runs. The 4 fails are `e2e-fold` and `e2e-nested` twice each on their 1500 ms bounds alone (1549 to 1596 ms), every other line of them ok. The base failed the same bounds in the same hour, run in turn with the lane. The frames were looked at by the orchestrator. Tables in [[accept-places]].

**Not verified.** A full green run of the two timed scripts: the machine was busy all night. The half rule of the pan on the page, and the first press from a fresh load five times. `e2e-extension`.

**Left open.** A reload packs the top level again, so a fresh page shows other places than the page that saw the accepts: 53 of 68 boxes after a few accepts. That is call 27 on the [[Board]]. A new intent lands in its column by the size of its box, not at the foot. One column makes a long concept.

**Cost.** Round 1: opus at high, 226k tokens, 57 minutes. Round 2: opus at high, 212k, 53 minutes. Two verifiers on sonnet at medium, 106k and 103k. A script fix and the flake probe on sonnet at medium, 60k and 85k.

**Lessons.**

- The held-back check on the real graph found what the example could not, for the fourth lane in a row. The example has one concept, so its top level has nothing to pack.
- Both causes were guesses in the brief, marked as guesses, with "prove it with numbers first". Both held, and each probe took a few minutes. The same wording saved a wrong fix in lane 18.
- A script that reads the page must know the page only draws what is near the view. Three faults tonight were a script reading "missing" for "not drawn".

### 2026-12-08, about 10:10 AM  Lane 22 on day-2: the fast click

**What happened.** The owner asked for a fast tool, and a click on this repo's own graph took 0.7 s, an unfold 1.4 s, and a change on disk about 15 s to show. Three parts are on `day-2`, a builder each.

Part A built the measure first: a render counter in the page and `tools/e2e-speed.mjs`, which prints a table and fails with `--budget` when a count goes over its limit. It showed that one select rendered 2861 node components with 23 on screen.

Part B found the cause in React Flow's source. A node handed in as a new object loses its measured pin boxes, and a node without them is mounted whatever the view, to be measured again. The page made a new object for every node on every click. Now the store keeps a node that is equal by value as the same object, and node and wire components are wrapped in memo. A select went to 2 to 4 renders. An unfold stayed slow, because it moves the code block and a moved node is a changed node. A second round hands React Flow the size it already measured with every node that only moved. That was a guess in the brief, marked as one, and it held with one small change.

Part D measured the way from a file to the page before touching it. The server walked all the code again on every change, 8 to 13 s on this repo, and nobody had measured that: the page's own 0.9 s fetch was the only number we had. Now a spec change keeps the code, a code change parses only the changed files, and the `graph` event carries what changed by id, with the whole fetch kept for the first load, a missed version and a large change.

**Why it matters.** Every lane this week fought the 1500 ms bounds of two scripts on a busy machine. They now measure about 120 and 184 ms. An accept lands in half a second where a verifier waited 15.

**Evidence.** Merged head `f9df833`: `PASS all`, 801 tests, and its code equals the gated lane head `d3c7d36` line for line, 16 of 16 runs there. On this repo's graph: a select 702 to 17 ms, an unfold 1417 to 72, an open 1456 to 64, a title on disk 14.7 s to 272 ms from the write, 1 986 048 bytes per update to 2 034. A verifier's own clock agrees: a select 741 to 26 ms, a title 13 to 14.8 s down to about 330 ms. Three passes of page checks and one of the server found the page never showing something old, with one exception that is fixed (below). Tables in [[fast-click]].

**The fault a verifier found.** After a server restart the new server counts its versions from 1 again. It reached the version the page saw last, the page skipped the event, and the next patch landed on the old graph, so an old title stayed until a reload. The orchestrator had flagged the case when reading the diff and put it first on the verifier's list. Every event and the graph now carry a start id. The verifier's script, which the fixer never saw, passes against the fix.

**Not verified.** `e2e-extension` and the VS Code panel with updates by id. A selected wire through a live update. Touch. The server's memory over a long day.

**Left open.** Part C, React Flow 13.0.3, is built on the branch `flow-13`: the same counts and the same speed as 12. It merges after its own gate and verifier. The two 1500 ms bounds are loose now and can come down. See [[Known]].

**Cost.** Builders on opus at high: part A 217k tokens, part B 210k, its second round 181k in 62 minutes, part D 267k in 66 minutes. The restart fix on sonnet at medium, 101k in 18 minutes. Four verifiers on sonnet at medium: 151k, 109k, 153k and 148k.

**Lessons.**

- Measure the whole way before cutting. The page's fetch looked like the cost of an update. The server's 13 s in front of it was not on any clock until part D timed every phase.
- Two verifiers said "time ran out" after 20 and 33 minutes of an hour. An agent has no feeling for time. The third was told to read the clock before each check and did all seven.
- Reading the diff before the verifier runs pays: the restart case went to the top of the held-back list from one line of the page's code, and it was the one fail.
- Counts, not times, make a budget that holds on a busy machine. The budget run passed 20 times that night at 7 to 100 percent CPU.

### 2026-12-08, about 12:00 noon  React Flow 13 on day-2, at the same speed

**What happened.** Part C of lane 22 tried the upgrade from React Flow 12 to 13.0.3 on a branch of its own, with a rule set before the start: it stays only if every check is green, no render count goes up, no row is 20 percent slower and no box moves. Eight breaking changes touched the page: the library's store is split, node changes come as a changeset, a bare fit padding means px, light colour mode and the order of wires are kept by hand, and a move of the canvas starts only after a drag. The builder wrote the recipe from the migration guide first, then made the upgrade as one commit.

**Why it matters.** Not for speed: parts A, B and D had already made the page fast, and 13 measures the same. It keeps the page on the version that gets fixes, and it was cheap to do while every interaction was under test.

**Evidence.** `1a61b90` on `day-2`: `PASS all`, 802 tests, the render counts of 12 in 6 budget runs, 0 home boxes moved. A verifier put 13 and 12 side by side for 18 checks: the mouse, the wheel, the keys, the fit, draw order, pixels and touch are the same, with one difference. A Shift box select near the canvas edge pans the view on 13. The part promised no change in the hands, so `autoPanOnSelection` is off and a step in `e2e-edit` holds it. Tables in [[fast-click]].

**Not verified.** A real pinch. The minimap, which is switched off. `e2e-extension`.

**Left open.** A checkout on 12 needs `pnpm install` after it takes the merge. The orchestrator ran it in the main checkout, since the owner's graph is served from there. Taking 13 back is a revert of one merge.

**Cost.** The builder on opus at high, 228k tokens in 78 minutes. The verifier on sonnet at medium, 174k in 60 minutes. The fix on sonnet at medium, 73k in 20 minutes.

**Lessons.**

- "Nothing changed" is checked best by running the same script against both versions and diffing numbers. The one difference was a default the migration guide does not list as breaking.
- An agent's edit tool rewrote every line ending of a note for three real lines. A diff stat that shows hundreds of lines on a note is the sign: check it before a merge.
