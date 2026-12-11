# AGENTS.md — Nova × Claude Code Hackathon: Reinventing Networking

Shared instructions for every coding agent (Claude Code, Codex, Cursor) and every teammate.
`CLAUDE.md` only imports this file. Edit this file, not copies.

## The event
- Claude Community × Nova Hackathon, Nova House, C/ Aranjuez 2, Madrid. Fri 11 Dec 18:00 → Sun 13 Dec 18:00.
- Challenge (organisers' deck): *Build AI solutions that help people connect professionally.* Brief, judging (MVP 50%, business 25%, pitch 25%) and submission: `docs/BRIEF.md`. What the data says: `docs/ANALYSIS.md`.
- Nova provides a synthetic survey dataset (`resources/kit_hackathon_networking.zip`) and Nova Recruiter's MCP (see below), not a talent search API.
- Key times: build stops and we submit **Sun 15:30**; demos start **Sun 15:30** (5 min + 3 min Q&A); prizes 18:30. Feature freeze Sun 12:00 (team rule). Venue closes 23:00 Fri, 22:00 Sat.

## Hackathon mode (lightweight rules)
- Commit small and often, straight to `main` is fine. Pull before you push (`git pull --rebase`).
- No pull-request reviews required. Before pushing a non-trivial change, run the `hackathon-reviewer` agent (`.claude/agents/`).
- `npm run build` must pass before pushing to `main` (it is what the demo runs).
- Red lines (never, even under time pressure):
  1. No API keys or tokens in the repo. Keys live in `.env.local` (git-ignored).
  2. No real people data in the repo, screenshots or public posts. Dataset files live in `data/` (git-ignored). See `nova-data-rules`.
     Exception: the organisers' kit is synthetic (invented names and companies) and is committed once as `resources/kit_hackathon_networking.zip`, so everyone has the same copy; unzip it into `data/`. Nova Recruiter results are real, anonymised profiles: never commit them.
  3. Nothing published (public repo, deploy, social post) without the whole team agreeing.

## Stack
- Next.js 16 (App Router, `src/`), TypeScript, Tailwind 4. Read `node_modules/next/dist/docs/` before using a Next.js API you are unsure of: this version differs from older training data.
- Claude API via `@anthropic-ai/sdk`. Client and model id in `src/lib/claude.ts` (default `claude-opus-5-5`). Stream long outputs; always check `stop_reason`.
- Sample (synthetic) profiles in `src/lib/sample-profiles.ts` until the Nova API is wired in.

## Commands
```bash
npm install          # once
npm run dev          # http://localhost:3000
npm run build        # must pass before pushing
npm run lint
```
Environment (`.env.local`, never committed): `ANTHROPIC_API_KEY`, later `NOVA_API_BASE_URL`, `NOVA_API_KEY`.

## Layout
- `src/app/page.tsx` — demo UI. `src/app/api/match/route.ts` — streams Claude's suggested introductions.
- `docs/` — `BRIEF.md` (challenge + rules), `DECISIONS.md` (what we chose and cut), `PLAN.md` (tasks), `DEMO.md` (pitch script), `ANALYSIS.md` (what the dataset says), `EVAL.md` (numbers we show and how they were measured), `kickoff/` (transcript of the opening talks), `meetings/` (team meeting transcripts), `research/` (pre-event research on Nova, judging and prior art).
- `resources/` — the organisers' challenge deck and data kit. The credits PDF holds a personal claim link: not in the repo.
- `.agents/skills/` (also visible as `.claude/skills/`) — team skills, see below.
- `data/` — local only, git-ignored.

## Team skills
| Skill | When |
|---|---|
| `shape-the-problem` | Right after the brief (Fri 19:00): problem, options, cut list |
| `writing-plans` | Turning the chosen option into small tasks |
| `systematic-debugging` | Any bug: root cause before fixes |
| `nova-data-rules` | Anything touching Nova's dataset/API, screenshots, recordings |
| `hackathon-demo` | Sat evening / Sun morning: demo script, fallback video |
Agent: `hackathon-reviewer` — fast pre-push review (demo breakers, secrets, personal data).

## Nova Recruiter MCP
- Configured for Claude Code in `.mcp.json` as `nova-recruiter` (https://staging-parallax.preview.novatalent.com/recruiter/mcp). It needs OAuth: create an account at recruiter-staging.novatalent.com and subscribe to the Growth plan with Stripe's test card (`docs/BRIEF.md`), then run `/mcp` in Claude Code and sign in.
- Its profiles are real people, anonymised: send the model only the fields a feature needs, save nothing in the repo, no names on slides.

## How we work (people and agents)
- Answer first, concisely. Ask all open questions at once, then decide and act; confirm first anything destructive or anything that leaves the team.
- Think before coding: state assumptions, name two readings instead of picking one silently, push back when a simpler approach exists.
- Simplicity first: the minimum code the demo needs, an existing library before new code, no speculative features.
- Surgical changes: touch only what the task needs; do not reformat or refactor a teammate's code.
- Every task gets a check (build, test, a number); say what was verified and what was not.
- One module per external source (dataset, Recruiter MCP, Claude); routes and UI call those modules, never the source directly. Cache model and MCP calls during development and for the demo.
- Figures in the product or the pitch say their base ("80 of 200") and how they were measured (`docs/EVAL.md`).
- Rules the team agrees go into this file in the same session.

## Models and credits
- Each of us has 100 USD of Claude API credits. In the app: model ids only in `src/lib/claude.ts`, effort set explicitly, cheaper models for bulk steps.
- Subagents and workflows: the cheapest model that does the job (haiku for mechanical work, sonnet for well-specified engineering, opus for correctness-critical review); always set model and effort; escalate only after a failure.
- Plugins and skills: install only what the current step needs; review third-party ones first.

## Writing
- Code, comments and docs in English. UI copy in the language the brief asks for (default English).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
