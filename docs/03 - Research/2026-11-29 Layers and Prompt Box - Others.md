---
type: research
updated: 2026-11-29
by: research agent (sonnet)
---
# Layers and the prompt box: how others do it (2026-11-29)

Tags: [O] = I opened the page. [S] = search snippet or third-party text only. Each fact carries the date of its source where one was shown. Pages that gave no date say so.

Checks on the 2026-11-27 notes first:

- Layers note: "Kiro: design is the middle layer" holds [O], but design.md is a document. Kiro's docs say nothing about syncing it with code after the build [O, kiro.dev, undated].
- Layers note: the C4 model has four levels. IcePanel does not draw level 4 at all. It tells you to link model objects to code instead [O, IcePanel docs, undated].
- Landscape note: Windsurf Codemaps and DeepWiki had "no two-way, no drift". Confirmed, and now with detail below.
- Landscape note: Swimm "left the dev-docs niche". Its original product was the one tool that checked docs against code on every commit. See Q1.

## 1. The "how it works" layer

| Tool | Made of | Link to code | Fresh? / human edit? / checked? | Price |
|---|---|---|---|---|
| Windsurf Codemaps | Generated hierarchical map; a "trace guide" text per node [O, Cognition blog, 2025-11-04] | Node opens the exact file and function [O]. Lines: Cognition says "exact part of the codebase"; line-level is reported by [S] | "Every Codemap is a snapshot" [O]. No refresh, no editing, no check stated [O] | Not stated [O]. Team-only sharing, stored on vendor servers [O] |
| DeepWiki (Cognition) | Generated wiki pages, auto diagrams [O, Devin docs, undated] | "Links to sources", no detail [O] | Generated on repo connect. Steer with `.devin/wiki.json` (repo notes, page list). No direct edit. No check [O] | Free at low effort, public repos free. Medium about 5 to 10 ACUs, high about 20 to 40 [O] |
| Google Code Wiki | Generated wiki, architecture, class and sequence diagrams, chat [O, Google blog, 2025-11-13] | "Every section and chat answer is hyper-linked" to files and definitions [O] | "Regenerates after each change" [O]. No edit or check stated. Public repos only; local Gemini CLI extension "coming soon" [O] | Not stated [O] |
| CodeBoarding | `analysis.json` with components, relations, source refs. Renders to Mermaid, HTML, MDX [O, GitHub README, undated] | Source refs per component. Map navigates to source [O] | `incremental` re-runs changed parts from a stored baseline. `partial --component-id` for one. GitHub Action posts architecture change maps on PRs [O]. Edit: not stated | MIT engine and CLI [O]. VS Code and Open VSX extension [O] |
| Swimm (original product) | Human-written docs with code snippets, smart tokens, smart paths [S, vendor and third-party posts, 2023 to 2025] | Snippets and names coupled to code [S] | Checks docs on every commit. Auto-sync fixes simple changes. Big changes fail the check and a human reviews [S, no technical breakdown found] | Commercial [S] |
| Sourcegraph Deep Search | Markdown answer with a source list [O, docs, undated] | Links to files, dirs, repos. Line links not stated [O] | Not persistent docs. Answers on demand [O] | Enterprise plans, credits [O] |
| Kiro design.md | Markdown: architecture, components, sequence diagrams, data flow, tests [O] | Not stated | Human reviews inline and approves [O]. No sync stated [O] | Credits [O, changelog 2026-11-25] |
| Augment Intent | Living spec per task, shared by agents [O, intentapp.dev, undated] | Not stated | Spec agent drafts and waits for approval [O]. Drift not stated | Not stated [O] |

Open source we could borrow from:

- CodeBoarding (MIT): the closest one. A typed JSON of components with source refs, an incremental mode keyed to a baseline, a CI action. Cherry-pick the schema idea and the baseline-diff idea.
- DeepWiki-Open (MIT) [O]: generates wiki and a "codemap". README does not say how it links to files.
- Archrad `validate-drift` (Apache-2.0) [S]: diffs a graph file against code in CI. Closest to a checked middle layer. Vendor claim.

Pattern: every generated tool refreshes by regenerating, and none checks the layer against the code or lets you edit it. The one tool that checked a layer on every commit was Swimm, and its layer was hand-written text. No tool combines typed, editable, checked. I found no open source project that stale-checks LLM-written architecture docs in CI [S].

## 2. Zooming between layers

- IcePanel [O]: one shared model. Objects nest Organization, Landscape, Domain, System, App, Component. Diagrams show objects by reference. Each level shows what is inside the object you zoomed into. Drill-down mechanics: page not covered. Nesting in the model, separate diagrams per level.
- Structurizr [O, language reference]: one model, many views. `url` can be set on elements, not on views. `!docs` and `!adrs` attach markdown to a system or container. I found no doc of view-to-view drill-down. Side by side, linked by hand.
- Unreal Blueprint [O, table of contents only]: collapse a section into one node, double-click to step inside, breadcrumb to go back. The page body was not read. This is "step inside".
- Windsurf Codemaps [O]: nested sections in one map, "See more" opens a text guide. It nests, and code opens in the editor.
- CodeBoarding [S]: "multilayered" views. How you move between them: not found.

Read: C4 tools keep one model and show levels as separate diagrams. Blueprint steps inside one graph. IntentGraph already follows Blueprint (ADR-0031), so step-inside with a breadcrumb is the matching move.

## 3. One prompt box

| Tool | What the text becomes | Human confirms | Where | Reach code |
|---|---|---|---|---|
| Kiro [O] | Requirements.md, then design.md, then tasks.md. Choose requirements-first or design-first | Inline review comments, approval per phase [O, implied] | IDE spec pane and chat | Tasks run against the code |
| Cursor Plan Mode [O] | Clarifying questions, research, editable plan | You click to build | Editor chat | Agent reads code |
| Copilot in VS Code [O, VS Code docs] | `/plan` makes a plan with files and verify steps | Review card: Implement, Approve only, Autopilot, Reject | Chat view | Agent tools |
| Augment Intent [O] | Spec per task, then agents | Spec waits for your approval | Own app | Worktrees |
| Devin [O] | Task session with shell, IDE, browser | Not stated on the page I read | Web app, CLI | Own workspace, draft PRs |
| Windsurf Codemaps [O] | A map, not code | None needed, read-only | Editor, Cmd+Shift+C | Map nodes open code |
| tldraw agent kit [O] | Typed actions, validated, then shapes on canvas | Not covered | Canvas | n/a |
| Figma Make [O] | A working prototype. Edit by clicking in the preview or prompting | Not covered | Own app. Local codebase mode is "coming soon" | Not yet |

Nearly all tools turn the text into a plan file and make you approve before code. Kiro and Augment make the spec the first output. Nobody I found turns the text into a proposed node in a graph.

## 4. What this means for us

- Box that proposes an intent, not code: Kiro and Augment Intent come nearest, since the first output is a spec you approve. Neither is a graph, and neither says what happened afterward [O]. I found no write-up of how it worked out. Treat the idea as open.
- Box location: VS Code's chat participant API is deprecated. The docs say "do not use it for new Copilot integrations", and the Local harness goes away in February 2027 [O, VS Code docs, 2026-11-25]. The named path is an agent plugin (skills plus an MCP server) or language model tools. So an extension's own chat surface is the weak option. Two safer choices: a prompt input in the page (works in browser and in the panel), or a skill and MCP tool that lets Claude Code in the same editor write the proposal. Ask the owner.
- Middle layer risk: staleness. Generated layers are fresh but unchecked and uneditable. Hand-written ones rot, and Swimm's checked version still needed human review for big changes [S]. Second risk: a map of everything is unreadable (our code block is about 18700 by 16500 px). Codemaps scope each map to one question [O]. Build the middle layer per intent, not per repo.

Look at CodeBoarding first. It is MIT, it has a JSON schema with source refs, and its baseline-diff update is the same job our drift check needs.

## Sources

- https://cognition.com/blog/codemaps (2025-11-04) [O]
- https://docs.devin.ai/desktop/codemaps (undated) [O]
- https://docs.devin.ai/work-with-devin/deepwiki (undated) [O]
- https://developers.googleblog.com/introducing-code-wiki-accelerating-your-code-understanding/ (2025-11-13) [O]
- https://github.com/CodeBoarding/CodeBoarding (undated) [O]
- https://github.com/AsyncFuncAI/deepwiki-open (undated) [O]
- https://docs.icepanel.io/ and its modelling page (undated) [O]
- https://docs.structurizr.com/dsl/language (undated) [O]
- Unreal collapse nodes page, table of contents only [O]
- https://kiro.dev/docs/specs/ and https://kiro.dev/changelog/ (to 2026-11-27) [O]
- https://cursor.com/docs/agent/plan-mode (undated) [O]
- https://code.visualstudio.com/docs/copilot/agents/planning (undated) [O]
- https://code.visualstudio.com/api/extension-guides/ai/ai-extensibility-overview (2026-11-25) [O]
- https://intentapp.dev/ (undated) [O]
- https://sourcegraph.com/docs/deep-search (undated) [O]
- https://tldraw.dev/docs/ai, Figma Make product page (undated) [O]
- Swimm blog index (2023 to 2025 titles) [O]; auto-sync detail [S]
- Archrad and other drift-tool posts on DEV Community [S]

## Not verified

- Swimm's matching and sync internals, and its current pricing.
- Whether Codemaps or Code Wiki can be edited or refreshed.
- Augment's Context Engine and VS Code behaviour, Sourcegraph and Windsurf prices, Devin's plan step.
- Structurizr and IcePanel drill-down behaviour, Blueprint's page body, CodeBoarding's extension navigation and licence of its extension.
- Whether Kiro or Augment ship any drift check.
- Any tool that proposes graph nodes from a prompt. I found none in a few searches, which is not proof.
