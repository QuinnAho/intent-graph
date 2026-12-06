---
lane: thinking
branch: thinking
worktree: .wt/thinking
status: draft, starts after lane 18 and the second half of lane 14 are merged. Part D waits for the owner's yes
go: owner, 2026-11-27
---
# Lane 15: what the AI is thinking

## The ask

The owner, paraphrased: more depth into what the AI is thinking. On the [[Board]] since then: for a proposal, what the model was shown and why it said so. For drift, the judge's reasons. For an agent at work, its task.

## What exists (read these, not the whole tree)

Read on 2026-12-06 at `bb59fbd`. `S/` is `packages/skill/src/`, `W/` is `packages/webview/src/`, `H/` is `packages/shared/src/schemas/`. Names are given, not line numbers. Read the builder notes of [[agents-view]] and [[steady-boxes]] first: this lane builds on both.

- **A proposal's prompt** is built per folder by `buildPrompt` in `S/infer/prompt.ts`: the folder path, the declared concepts and intents as id and title, one block per file with its leading comment and its signatures, and a cut note when the folder is longer than `maxPromptChars` (12000, `S/infer/tuning.ts`). No function bodies and no spec bodies are sent. `BuiltPrompt` knows `filesShown` and `filesTotal`.
- **None of that is saved.** `runInfer` in `S/infer/run.ts` keeps the prompt in a local variable and saves only `truncated`. A report holds per proposal `title, body, anchors, belongs_under, restates, confidence, planned, code_hash`, and per folder `files, claimed_files, from_cache, calls, cost_usd, seconds, truncated, error`. The cache holds parsed proposals only.
- **The model gives no reason.** The reply schema `INFER_JSON_SCHEMA` has no field for one. The anchors are the only "why".
- **On an inferred node**: `LiveInferredSchema` in `H/infer.ts`, built by `liveInferred` in `S/live/infer-marks.ts`. The proposal's own fields, nothing of its folder's row.
- **A proposal's panel**: the `data-inferred-panel` aside in `W/app/EditPanel.tsx`. Title, body, restates, planned, folder, an "Evidence" list of anchor paths, accept, edit, dismiss. A proposal does not open to list the code it cites the way an intent does (`W/graph/nodes/CodeRows.tsx`).
- **The drift judge** answers `verdict, confidence, evidence, suggested_action` (`DriftJudgeOutputSchema` in `H/drift.ts`). A saved row adds `targets, decided_by, certainty, evidence_in_diff, truncated, diff_chars, judge_model, cost_usd, seconds, error`. The diff is cut at `maxDiffChars` (12000, `S/drift/tuning.ts`).
- **On a node with drift**: `LiveDriftSchema`, filled in `S/live/drift-marks.ts` from the worst entry. `verdict, evidence, suggested_action, commit, decided_by, reported_at, entries, stale`. Dropped on the way: `certainty, confidence, evidence_in_diff, truncated, diff_chars, judge_model, targets`.
- **The drift panel**: the `data-drift-panel` section in `EditPanel.tsx`. It shows the evidence and the suggested action already.
- **An agent**: `LiveActivitySchema` in `H/activity.ts` has `role, model, effort, task`, taken from the newest matching run log line by `parseRunLog` in `S/live/activity-marks.ts`, each cut at 200 characters. A log line's `check`, `pass_line` and `verdict` are ignored.
- **Every model call** goes through `modelCaller` in `S/drift/call-model.ts`. Its result has the reply, cost, seconds, model, provider and tokens.
- **Nothing in the panel opens and closes.** The pattern for that is the `aria-expanded` button of `CodeRows.tsx` and `FoldRow.tsx`.

## Scope

Part A, the judge's reasons. The data exists, nothing new is asked of a model:

1. A node with drift carries what is dropped today: certainty, confidence, whether the evidence quotes the diff, cut or not with both sizes, the judge's model, the files compared.
2. The drift panel gets a section "Why". The evidence first, as today. Then what the judge saw, in words: "the whole diff, 3,100 characters" or "12,000 of 31,400 characters of the diff, the rest was cut". Then the files compared, how sure it was, and the model.
3. A plain warning line when the evidence does not quote the diff, and when the verdict is "unclear" and the diff was cut.
4. A node with several entries lists each one, worst first, with commit, verdict and evidence. Today only the worst shows.

Part B, an agent's task:

5. The server also reads `check`, `pass_line` and `verdict` from a run log line, cut like the other fields, and gives each lane its newest 3 lines that carry one of them.
6. A row of the agents list opens to show the task in full, the role, the model and the effort, then those lines: time, check, pass line, verdict.
7. A lane with no run log line says "no task recorded" and shows its branch and changed files.

Part C, what the model was shown. New runs record it, the model is asked nothing new:

8. A run saves per folder what its prompt held: the prompt version, each file shown with its path, symbol count and stub flag, the files left out, whether the declared titles were sent, the characters sent against the cap, cut or not, the provider and model, the tokens. Not the prompt text.
9. An inferred node carries its folder's record. The panel gets "What the model was shown": a line such as "9 of 14 files of this folder, comments and signatures, no function bodies", the files as rows, and the cut note. A click on a row selects that code node.
10. A report from before this lane says "not recorded for this run" in that place, once.
11. A proposal opens in place to list the code it cites, with the rows and keys an open intent has.

Part D, why it said so. This changes what the model is asked, so it waits for the owner's yes:

12. The reply gains a short `why` per proposal: one or two sentences that name what in the code led to it. The prompt version goes up by one. It is saved in the report and the cache and carried on the node.
13. The panel shows it first, under "Why the model said this", with the robot beside it.
14. A proposal without one (an older report or cache entry) shows no heading there.
15. Say in the builder notes what a fresh run does to proposals that were accepted or dismissed before, from the code, without running one.

Part E, polish:

16. One look for the three "why" sections. A model's own words carry the robot. What the tool measured (sizes, files, tokens) does not.
17. Each section opens and closes with the keyboard and remembers its state while the page is open. Long text wraps, and the panel never grows wider than it is.
18. Everything holds at 900 and 480 px and in the editor panel, and on a server without `--write` with GET requests only.
19. A new `tools/e2e-thinking.mjs` in the style of `e2e-fold.mjs`, with canned reports and no model call: a drift entry with a cut diff, one whose evidence is not in the diff, a node with 3 entries, a lane with and without log lines, a report with and without the folder record, a proposal with and without a `why`, a proposal opened to its code, keyboard only, read only.
20. Frames under `.runs/frames-lane15/`: the drift "Why" open on a cut diff, a node with 3 entries, a lane's row open, a proposal with "why" and "what it was shown", an older report, a proposal open to its code, and the panel at 480 px.

## Seams

- What a model was shown is a row of data in the report, per folder. The page only reads it.
- Each "why" section is one component in a file of its own, fed by the node's data. Taking a file out takes that section out.
- Part D is one field in the reply schema and one prompt version. Going back is a data change.
- The lines of a lane come from the run log as it is. Editor hooks later would add lines, not replace the row.

## Files the builder may touch

- `packages/shared/src/schemas/infer.ts`, `drift.ts`, `activity.ts`
- `packages/skill/src/infer/**`, `packages/skill/src/live/**`
- `packages/webview/src/app/**`, `src/graph/nodes/**`, `src/store/**`, `src/styles/**`, and the types and the loading code of `src/transport/graph-json-loader.ts`
- `packages/skill/tests/**`, `packages/webview/tests/**`, `packages/shared/tests/**`
- `tools/e2e-thinking.mjs` (new)
- this note: the reuse record and the builder notes

If the work needs a file outside this list, change it and name the file and the reason in the report. Do not touch `packages/skill/src/drift/**` (the judge and the port stay as they are), `packages/extension/**`, `tools/verify.mjs` or anything under `spec/`.

## Acceptance checks

1. `node tools/verify.mjs all` ends with a `PASS all` line, and the test count is not lower than on the lane's base.
2. `node tools/e2e-thinking.mjs` passes five times in a row. It is a new file.
3. Every other end-to-end script still passes. An older report and an older cache still load.
4. No new dependency. No existing assertion removed or loosened.
5. The frames of step 20 exist.
6. No model is called by a test or a script of this lane.

## Not in this lane

- Saving whole prompts or replies, or a trace viewer.
- A fresh inference run on this repo. It costs a few cents and can change the proposals, so the owner starts it.
- Asking the drift judge for more than it gives today.
- Live steps of an agent from editor hooks.
- Starting, stopping or steering an agent from the page.

## Stop clause

Stop and report after 90 minutes, or if the gate cannot be made green in two tries. If time runs short, finish and commit whole parts in the order A, B, C, D, E and list what is left. Stop and say so if an older report can only load by changing its file, or if part D would need a model call to prove.

## Reuse record

Looked at before the start, the builder adds what it finds:

- The "used references" line of editor chat assistants, a short closed line that opens to the files a model was given: borrow the idea for part C.
- Trace stores such as Langfuse and LangSmith, which keep every prompt and reply: skip. They need a service, and a record of what was shown is enough here.
- The `aria-expanded` rows of `CodeRows.tsx` and `FoldRow.tsx`: adopt for every section that opens.
- The code rows of an open intent: adopt for step 11.

## Builder notes

## Results

## Orchestrator's check
