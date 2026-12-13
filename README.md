# Routes

**Find someone who already made your move. Then make yours.**

Routes is an AI assistant for people who want to change jobs. It listens to where you are and where you want to go,
shows you the routes real people took from the same starting point, and asks one of them for a 30-minute chat on your
behalf. You never see a rejection: you only hear about it when someone says yes.

Built at the Claude Community × Nova hackathon "Reinventing Networking" (Madrid, 11–13 December 2026).

Live: https://caminos-production.up.railway.app (Google sign-in, or "Skip sign-in (demo)" to try it with a simulated mentor)

![The person and the mentor in the same call, inside Routes](docs/img/routes-call.jpg)

## How it works

**The person (in the app)**

1. Talks to Routes, by voice or by typing: who they are, what they do, what they want to change.
2. Sees a tree of routes taken by people who started where they are, and opens one to see anonymous profiles.
3. Picks a profile. Routes drafts the introduction from what it knows; the person edits it and sends it.
4. Their community opens right away, with their own route to work on while they wait.
5. When the mentor says yes, their chat appears with every time the mentor offered. The person picks one.
6. Both join the same video call, inside Routes. Routes takes notes of what is said.
7. After the call, the route and the community take the call into account.

![The person's side: open Routes, the routes, the people, the introduction, the route and picking a time](docs/img/routes-person.jpg)

**The mentor (by email, no account needed)**

1. Gets one email, in the person's own words, with yes or no.
2. On one page, says yes and marks up to five times that suit them.
3. Gets the confirmation with the chosen time, and joins the call from their page.
4. After the call, is invited into their side of the community: their mentee's progress and peers at their level.

![The mentor's side: the email, the page to offer times, the confirmation and the meeting page](docs/img/routes-mentor.jpg)

The screens are the product's own, with sample data (the profiles come from the synthetic kit; in the call picture the
cameras are drawn, not filmed).

## What is in this repository

| Folder | What it is |
|---|---|
| `caminos/` | The server (TypeScript, Node): the interview, the routes and the match (Claude API), the voice (ElevenLabs), the emails, the scheduling and the call. Details in `caminos/README.md`. |
| `community/` | The pages: the Routes conversation and tree (`routes.js`), and the community app in React (`community/react/`). |
| `pool/` | The mentor pool on MySQL: the mentor's pages, the offered times, the booking and the reminders. |
| `docs/` | `IDEA.md` (the product), `BRIEF.md` (the challenge), `DECISIONS.md` (what we chose and cut), `DEMO.md` and `PITCH.md`. |
| `resources/` | The organisers' kit: a synthetic survey of 200 people. Simulated data, no real profiles. |

## Run it locally

Node 22 or newer.

```bash
cd community && npm install && npm run build   # the community app
cd ../caminos && npm install && npm run dev    # the server, on http://127.0.0.1:5173
```

Keys go in `.env.local` at the repository root (never committed): `ANTHROPIC_API_KEY` for Claude, and
`ELEVENLABS_API_KEY` for the voice. Without a Claude key the interview follows a fixed script. Without a database
(`DATABASE_URL`) the mentors come from the kit, no email is sent, and demo sign-in plays the mentor's answer.

## Tests

```bash
cd caminos && npm run build    # type-check, tests and the web build
cd community && npm test
cd pool && npm test            # the tests that need MySQL are skipped without one
```

## Data

The kit is simulated. Real Nova profiles are used only in the team's database: they are never in this repository,
and during the hackathon none of them is emailed.
