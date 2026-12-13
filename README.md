# Routes

**Find someone who already made your move. Then make yours.**

Routes is a personal assistant for people who want to change careers. It gets to know you in a short
conversation, shows you the real routes of people who started where you are, and asks one of them for a
30-minute chat on your behalf. You only hear back when someone says yes. After the call, you continue in a
community of people on the same way.

Built at the Claude Community x Nova hackathon, Madrid, 11-13 December 2026.

- Live app: https://caminos-production.up.railway.app/comunidad/
- Add it to your phone (iPhone and Android): https://caminos-production.up.railway.app/install
- Product spec: [docs/IDEA.md](docs/IDEA.md) (Spanish); decisions: [docs/DECISIONS.md](docs/DECISIONS.md)

![The person and the mentor in the same call, inside Routes](docs/img/routes-call.jpg)

## What it does

1. **Interview.** Routes asks a few questions, by voice or typing: where you are, what you studied,
   where you want to go, what pulls you.
2. **Routes.** A tree of the sectors people like you moved into, and inside each one the anonymous route
   of each person: where they started, the steps, where they are now, and why they match you.
3. **Introduction.** "I'm interested" drafts an introduction in your own words, which you edit and send.
   The mentor gets an email with your card, your words and what you have in common.
4. **Mentor side.** The mentor accepts or declines from the email. Accepting opens a two-week calendar
   where they pick up to 5 times. A decline never reaches you.
5. **Booking.** You get a notification (in the app and on the phone, web push), pick one of the times,
   and both of you get the details by email, with reminders and a way to cancel.
6. **The call.** A video call inside the app (WebRTC). Routes takes notes, and after the call it reads them
   with you: what you learned, advice and next steps.
7. **Community.** Each person continues into their side of the community of the job they want.

The person's side, in the app:

![Open Routes, the routes, the people, the introduction, the route and picking a time](docs/img/routes-person.jpg)

The mentor's side, by email and with no account:

![The email, the page to offer times, the confirmation and the meeting page](docs/img/routes-mentor.jpg)

The screens are the product's own, with sample data: the profiles come from the synthetic kit, and in the call
picture the cameras are drawn, not filmed.

## Run it locally

Requirements: Node 20+, and for the mentor pool a MySQL 8/9 (`cd pool && npm run db:local` starts one in Docker).

```bash
# 1. the organisers' synthetic data kit
unzip resources/kit_hackathon_networking.zip -d data/

# 2. keys: create .env.local at the repo root (never committed), at least
#    ANTHROPIC_API_KEY=...        (without it the app runs on fixed scripts and rules)
#    GOOGLE_CLIENT_ID=...         (optional: without it the entry screen offers a demo sign-in)
#    DATABASE_URL=mysql://...     (optional: the mentor pool; without it the kit's profiles are used)

# 3. the community app (React)
cd community && npm ci && npm run build && npm test && cd ..

# 4. the server and the seeker web
cd caminos && npm install && npm run build && npm run dev
# open http://localhost:5173/comunidad/   (demo presenter panel: /comunidad/?demo=1)

# 5. optional: the mentor pool
cd pool && npm install && npm run build && npm run mock && npm run status
```

Every other variable (email, reminders, push, voice, calls) is listed with what it does in
[AGENTS.md](AGENTS.md) under Commands. Mail is a dry run unless the recipient is on `EMAIL_ALLOWLIST`.

## How it is built

| Part | Where | What |
|---|---|---|
| Server | `caminos/` | TypeScript on `node:http`, the interview, matching, drafts, booking, notifications, calls |
| App | `community/` | The seeker app (`/comunidad/`) and the React community (`community/react/`) |
| Mentor pool | `pool/` | Every mentor source in MySQL, mentor pages (calendar, answers, attendance), reminders |
| Claude | `caminos/src/claude.ts` | One module: Haiku 5.5 for the conversation, Opus 5.5 for ranking, introductions and the call analysis |
| Hosting | Railway | `caminos/Dockerfile`, MySQL on the same project |

Data: one mentor pool in MySQL with 1,046 people from Nova's profiles, 200 from the organisers' synthetic kit and
49 from the team's community lists (people per source, counted in the team database on 13 Dec); 1,139 of them have
enough data to be matched. Nova's profiles live only in that database, never in this repo, and during the
hackathon every email goes to one team inbox, so no real person is written to.

## Built with Claude Code

We built Routes over the hackathon weekend with Claude Code as the whole team's pair. [AGENTS.md](AGENTS.md) holds the
shared instructions every session reads (product rules, red lines, commands). We used subagents for
reviews before pushing, and parallel agents for the wider pieces (web push, the calendar, the design
pass), each followed by an independent check.
