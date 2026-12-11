# AGENTS.md — Nova × Claude Code Hackathon: Reinventing Networking

Shared instructions for every coding agent (Claude Code, Codex, Cursor) and every teammate.
`CLAUDE.md` only imports this file. Edit this file, not copies.

## The event
- Claude Community × Nova Hackathon, Nova House, C/ Aranjuez 2, Madrid. Fri 11 Dec 18:00 → Sun 13 Dec 18:00.
- Challenge: *Reinventing Networking with AI — how can a professional network build stronger connections?*
- Nova provides a dataset and a talent search API (revealed Friday 19:00). Brief and judging criteria go in `docs/BRIEF.md`.
- Key times: hacking stops **Sun 15:30**, demos **Sun 17:00**. Feature freeze Sun 12:00 (team rule).

## Hackathon mode (lightweight rules)
- Commit small and often, straight to `main` is fine. Pull before you push (`git pull --rebase`).
- No pull-request reviews required. Before pushing a non-trivial change, run the `hackathon-reviewer` agent (`.claude/agents/`).
- `npm run build` must pass before pushing to `main` (it is what the demo runs).
- Red lines (never, even under time pressure):
  1. No API keys or tokens in the repo. Keys live in `.env.local` (git-ignored).
  2. No real people data in the repo, screenshots or public posts. Dataset files live in `data/` (git-ignored). See `nova-data-rules`.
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
- `docs/` — `BRIEF.md` (challenge + rules), `DECISIONS.md` (what we chose and cut), `PLAN.md` (tasks), `DEMO.md` (pitch script).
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
