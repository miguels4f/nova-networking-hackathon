# Reinventing Networking — Nova × Claude Code Hackathon (Madrid, 11-13 Dec 2026)

> One-paragraph pitch goes here on Sunday (see `docs/DEMO.md`).

Starter: a Next.js app where Claude suggests the three most valuable introductions for a member's goal, streamed live. It runs on **synthetic sample profiles** until Nova's dataset and talent search API are connected.

## Run it

```bash
npm install
npm run dev
```

Create `.env.local` (never commit it) with:

```
ANTHROPIC_API_KEY=your-key
```

Add `NOVA_API_BASE_URL` and `NOVA_API_KEY` to the same file once Nova shares the talent search API.

Then open http://localhost:3000. Quick check from a terminal (one real Claude call, a few cents):

```bash
curl -N -X POST localhost:3000/api/match -H 'content-type: application/json' -d '{"goal":"technical co-founder for a climate startup"}'
```

## What is real vs. mocked
| Part | Status |
|---|---|
| Claude matching (`/api/match`) | Real (Claude API) |
| Profiles | Synthetic sample data (`src/lib/sample-profiles.ts`) |
| Nova dataset / API | Not connected yet |

## Team
Add names here. Working rules for people and agents: `AGENTS.md`.
