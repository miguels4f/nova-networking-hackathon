# AGENTS.md — Nova × Claude Code Hackathon: Reinventing Networking

Shared instructions for every coding agent (Claude Code, Codex, Cursor) and every teammate.
`CLAUDE.md` only imports this file. Edit this file, not copies.

## The event
- Claude Community × Nova Hackathon, Nova House, C/ Aranjuez 2, Madrid. Fri 11 Dec 18:00 → Sun 13 Dec 18:00.
- Challenge (organisers' deck): *Build AI solutions that help people connect professionally.* Brief, judging (MVP 50%, business 25%, pitch 25%) and submission: `docs/BRIEF.md`. What the data says: `docs/ANALYSIS.md`.
- Nova provides a synthetic survey dataset (`resources/kit_hackathon_networking.zip`; built from anonymised real trajectories, but names and companies are invented, per the organisers: `docs/BRIEF.md`, kickoff 09:34) and Nova Recruiter's MCP (see below), not a talent search API.
- Key times: build stops and we submit **Sun 15:30**; demos start **Sun 15:30** (5 min + 3 min Q&A); prizes 18:30. Feature freeze Sun 12:00 (team rule). Venue closes 23:00 Fri, 22:00 Sat.

## The product
- **`docs/IDEA.md` is the only product spec** (in Spanish; the team's photos are in `docs/img/`). Every agent and every branch builds from it: what the product does, the goal of each part, and the rules.
- Earlier proposals (Firstline, Vouch, Puente, Standing Yes, the Friday base and its grill-me) were removed on Sat 12 Dec. They live only in git history: do not revive them. If something in another file contradicts `docs/IDEA.md`, `docs/IDEA.md` wins.

## Hackathon mode (lightweight rules)
- Commit small and often, straight to `main` is fine. Pull before you push (`git pull --rebase`).
- No pull-request reviews required. Before pushing a non-trivial change, run the `hackathon-reviewer` agent (`.claude/agents/`).
- Once app code is back, its build command goes under Commands and must pass before pushing to `main` (it is what the demo runs).
- Red lines (never, even under time pressure):
  1. No API keys or tokens in the repo. Keys live in `.env.local` (git-ignored).
  2. No real people data in the repo, screenshots or public posts. Dataset files live in `data/` (git-ignored). See `nova-data-rules`.
     Exception: the organisers' kit is synthetic (invented names and companies) and is committed once as `resources/kit_hackathon_networking.zip`, so everyone has the same copy; unzip it into `data/`.
  3. Nothing published (public repo, deploy, social post) without the whole team agreeing.

## Stack
- Community UI: Javi's React app in `community/react/` (React 19 + TypeScript; build new community features there). Its single-file build (`community/dist/index.html`) is served at `/comunidad/stage` (`?solo` = only the seeker's phone; old links such as `/comunidad/?solo` redirect there); the portable copy is `community/Routes.html`. The classic HTML/JS app with the Routes agent (interview, mentors, booking, every step up to the call) is the main app at `/comunidad/` (`?demo=1` adds the presenter panel; decided by Miguel Sat 12 Dec 22:40).
- App: `caminos/`, TypeScript + `node:http` (no framework), the UI is Javi's community app (`community/`, served at `/comunidad/`; the root redirects there) with the Routes agent in its Routes tab, `tsx` to run, `vitest` to test. Also the seeker web in React + TypeScript + Vite in `caminos/web-app/` (screens: `docs/REACT_SCREENS.md`), served from `web-app/dist` at its own paths: the interview at `/entrevista`, then `/caminos`, `/charla/<id>`, `/perfil`, `/preguntar`. Decided Sat 12 Dec, see `docs/DECISIONS.md`. The Next.js starter (removed Fri 11 Dec) is still in git history (commit `b3dedbc`).
- Data: MySQL 9 on Railway (project `nova-networking`, service `MySQL`, region eu-west Amsterdam, owner Mario), driver `mysql2` with TLS. All app state goes in MySQL, not in files: the app container loses its files on every deploy and restart. Path queries use `WITH RECURSIVE`.
- Hosting: Railway, same project as MySQL (private network, `DATABASE_URL` from the MySQL service). Deploys by hand for now (see Commands); deploys and logs also through the Railway CLI or its MCP server. The server listens on `0.0.0.0` and the `PORT` env var. Mentor emails go through an HTTP email API (no SMTP; check Railway's plan limits).
- Sign-in: Google Identity Services (GIS) on the entry screen; the server checks the ID token with Google (`caminos/src/auth.ts`), signs its own session token and uses `g-<Google sub>` as the seeker id. Without `GOOGLE_CLIENT_ID` the entry screen runs a visible demo mode.
- Nova profiles may be stored in the cloud database (never in the repo, screenshots or posts: red line 2 still holds). The first public deploy needs the whole team's OK (red line 3).
- Claude API via `@anthropic-ai/sdk`: keep the client and model ids in one module (`caminos/src/claude.ts`): the chat agent (interview, questions, profile, meeting feedback) runs on `claude-haiku-5-5` for now (decided Sat 12 Dec); mentor ranking, intro email and meeting analysis on `claude-opus-5-5`. Stream long outputs; always check `stop_reason`.

## Commands
- Community (React): `cd community && npm ci && npm run build && npm test` (Node 20+). `npm run dev` for live reload. The build writes `dist/index.html` (served at `/comunidad/`; the Docker image builds it) and the portable `Routes.html`. `?worker` or `?student` for one phone.
- `caminos/` (voice intake interview + career stories + mentor match, parts 1-2 of IDEA.md): `cd caminos && npm install && npm run build`; web demo `npm run dev` (http://localhost:5173; `npm run build` builds the React web into `web-app/dist`, which the server serves at `/entrevista` and the other app paths; live reload: `npm run dev` + `npm run web:dev` on http://localhost:5174); CLI `npm run demo -- R034 --destino "Tecnología"`.
- `pool/` (the mentor pool: every mentor database in the team's MySQL, tables prefixed `pool_`, completed with levels B and C, exported as caminos' `Mentor[]`; mentor pages under `/mentor/`): `cd pool && npm install && npm run build` (tests need a MySQL: `npm run db:local` starts one in Docker); synthetic demo data `npm run mock`; load every source `npm run ingest`; counts `npm run status`; a request without email for the demo `npx tsx src/cli.ts request <seekerId> <mentorId>` (prints the accept link). Uses `DATABASE_URL`. The mentor pages (`/mentor/<token>`, `/mentor/r/<token>`) are served by the app from `pool/`. Variables on the `caminos` service when it uses the pool: `PUBLIC_URL=https://caminos-production.up.railway.app` (links are built on it; the default is localhost, so mail links would point at a laptop), `POOL_CALL_WEEKENDS=1` (weekend call slots for the Sunday demo), `POOL_DB_SSL` (TLS to MySQL: remote hosts are verified by default, except `*.railway.internal`, which is encrypted without a certificate check because Railway's MySQL image has a self-signed one; from a laptop through the public proxy set `POOL_DB_SSL=insecure`, or give the server's CA in `POOL_DB_CA` to verify), `POOL_DISABLED=1` (force the kit, for the demo), `POOL_FEEDBACK_EARLY=1` (the after-call feedback forms open as soon as a call is booked, for the demo; otherwise at the call time). `POOL_SECRET`: do not set it anywhere (one secret is generated once and kept in the database, so the app and every laptop share it); if you do set it, it must be the same value on Railway and on every laptop, or the links from `cli link` return 404 on the live app and opt-outs recorded on one side are not seen by the other. With `DATABASE_URL` set the app's mentors come from the pool; the kit is the fallback when the database is down or the pool has no complete mentor yet, so before pointing the live app at the pool, fill it once from a laptop (`npm run ingest`, then `npm run status`).
Environment (`.env.local` at the repo root, never committed; on Railway as service variables): `ANTHROPIC_API_KEY`; `GOOGLE_CLIENT_ID` (OAuth web client id; authorised JavaScript origins `http://localhost:5173` and the Railway URL; empty = demo sign-in); `SESSION_SECRET` (keeps users signed in across server restarts; required on Railway); `ALLOW_DEMO=1` keeps demo sign-in on when `GOOGLE_CLIENT_ID` is set (off by default, so the public URL cannot be used without Google); `TEST_MODE_KEY` (at least 16 characters; empty = off) turns on test mode: open the app with `?test=<key>` and a panel (side panel on desktop, bottom strip on phone) jumps to any screen of both apps with sample data, each jump a fresh `demo-test-` seeker with a normal signed session, no pool rows and no mail (`caminos/src/testmode.ts`, `community/testpanel.js`); `DATABASE_URL` (Railway MySQL: on Railway use the private `MYSQL_URL`; on laptops use the public TCP proxy `tokaido.proxy.rlwy.net:31203` with the same user and password, read with `railway variables --service MySQL` after Mario adds you to the project). Mentor emails (`caminos/src/mail.ts`): `EMAIL_ALLOWLIST` (comma-separated exact addresses; empty = dry run, nothing is sent), `ZEPTOMAIL_TOKEN` (the whole `Zoho-enczapikey ...` key of Mario's ZeptoMail account) and `ZEPTOMAIL_FROM` (a sender on the team's verified domain), optional `ZEPTOMAIL_URL` (default Zoho's EU endpoint); without those two, `MAIL_RELAY_URL` and `MAIL_RELAY_SECRET` (the Apps Script relay fallback, `caminos/mail/relay.gs`). With neither, every mail is a dry run. `REMINDERS` (opt-in: `on` only on Railway, off everywhere else, including laptops that use the team database; unset or anything but `on` sends no reminder mail: the intro reminder, the 24 h call reminder and the 4-monthly profile refresh, `caminos/src/reminders.ts`; even with `on` the timer refuses to start when `POOL_NOW` is set or `PUBLIC_URL` does not start with `https://`; the notice to the other side when a call is cancelled is not a reminder and stays on whatever `REMINDERS` says). Sending also needs `DATABASE_URL` and a loaded pool; a kit mentor (or no database) is a dry run: nothing is recorded or sent and the seeker still sees `ok`. Demo accounts (`demo-…`, including test mode) replay recorded Claude answers (`caminos/src/replay.ts`, MySQL table `demo_replay`): each exact request is paid once, the first time, then replayed for free; recording stops at `DEMO_REPLAY_MAX` answers (default 1500, since demo sign-in is public); `DEMO_REPLAY=only` never calls Claude for a demo account (a miss uses the fallback: fixed script, rules order, template). Real accounts are not affected. Natural voice in `caminos/` (optional): `ELEVENLABS_API_KEY`, then `npm run voice:setup` writes `ELEVENLABS_AGENT_ID`; optional `ELEVENLABS_VOICE_ID`, `ELEVENLABS_LLM`. Spoken replies after the interview use the same voice (`caminos/src/tts.ts`, `POST /api/tts`): `ELEVENLABS_TTS` (set `off` to silence them; the page falls back to the browser voice) and `TTS_MAX_CHARS` (characters sent to ElevenLabs per server process, default 50000; demo sign-in is public, so this is the cap on credits). Live words during the voice call (`liveToken` in `caminos/src/voice.ts`, same key): `ELEVENLABS_LIVE_TEXT` (set `off` to turn them off; the call works the same) and `ELEVENLABS_LIVE_EDIT` (set `off` to keep the live words but stop cleaning the stumbles out of them).
- Live URL: https://caminos-production.up.railway.app (Railway project `nova-networking`, service `caminos`, region eu-west only: the plan allows one region).
- Deploy by hand (no auto-deploy from GitHub yet): `git checkout main && git pull`, then `railway link --project nova-networking --environment production && railway up --service caminos` from the repo root. It builds `caminos/Dockerfile` (service variable `RAILWAY_DOCKERFILE_PATH`; do not set a root directory, the kit is in `resources/`). Variables: `railway variable set KEY --stdin --service caminos`, never print values.
- Team access to Railway: each teammate has a personal Railway **project token** (`nova-<name>`, environment `production`), sent by Mario in private. Keys and tokens are NOT in GitHub (GitHub Secrets cannot be read back). Never commit, paste or print a token; lost token → Mario deletes it in Railway (Project → Settings → Tokens) and makes a new one.
- **Deploy to Railway (agents: follow these steps exactly):**
  1. Put the token in `.env.local` at the repo root as `RAILWAY_TOKEN=...` (git-ignored), or set it in the shell: PowerShell `$env:RAILWAY_TOKEN="..."`, bash `export RAILWAY_TOKEN=...`. A project token needs no `railway login` and no `railway link`: it already points at project `nova-networking`, environment `production`.
  2. Install the CLI once: `npm i -g @railway/cli`.
  3. Deploy what is on main: `git checkout main && git pull`, then `npm run build` in `caminos/` (must pass), then from the repo root `railway up --service caminos --ci` (uploads the folder, builds `caminos/Dockerfile`, waits for the result). Do not deploy a branch the team has not merged.
  4. Check: `railway logs --service caminos` shows `caminos demo on ...`; `curl -s -o /dev/null -w "%{http_code}" https://caminos-production.up.railway.app` returns 200.
  5. Variables: `railway variables --service caminos` (names only in chat, never values); set one with `railway variable set KEY --stdin --service caminos`. Copy what you need into your own `.env.local` for local runs.
  If a command fails with "Unauthorized", the token is wrong or deleted: ask Mario for a new one. In bash, a token in `.env.local` is loaded with `set -a; . ./.env.local; set +a`.
Railway MCP: `railway` in `.mcp.json` (remote server, OAuth: run `/mcp` and sign in with your Railway account). CLI: `npm i -g @railway/cli`, then `railway login` and `railway link`. Nova has no API key: Nova Recruiter is reached through its MCP with OAuth (see below). Add any new key here when it appears (for example, the email provider for the mentor emails). `FLUX_API_KEY` (flux.ai): Pablo's key, the team may use it when needed (ask Pablo for it privately; it lives only in `.env.local`); no code uses it yet, and sending profile data to it needs the team to agree (`nova-data-rules`).

## Layout
- `docs/` — `IDEA.md` (the product, the only spec), `img/` (the team's photos), `BRIEF.md` (challenge + rules), `DECISIONS.md` (what we chose and cut), `PLAN.md` (tasks, created by the `writing-plans` skill), `DEMO.md` (pitch script), `ANALYSIS.md` (what the dataset says), `CAREER_CHANGE.md` (the career-changer segment in the data), `EVAL.md` (numbers we show and how they were measured), `kickoff/` (transcript of the opening talks), `research/` (pre-event research on Nova, judging, prior art and LinkedIn data).
- `resources/` — the organisers' challenge deck and data kit. The credits PDF holds a personal claim link: not in the repo.
- `.agents/skills/` (also visible as `.claude/skills/`) — team skills, see below.
- `data/` — local only, git-ignored.

## Team skills
| Skill | When |
|---|---|
| `writing-plans` | Turning one part of `docs/IDEA.md` into small tasks (do not reopen the product: it is decided) |
| `systematic-debugging` | Any bug: root cause before fixes |
| `nova-data-rules` | Anything touching Nova's dataset/API, screenshots, recordings |
| `hackathon-demo` | Sat evening / Sun morning: demo script, fallback video |
Agent: `hackathon-reviewer` — fast pre-push review (demo breakers, secrets, personal data).

## Nova Recruiter MCP
- Configured for Claude Code in `.mcp.json` as `nova-recruiter` (https://staging-parallax.preview.novatalent.com/recruiter/mcp). It needs OAuth: create an account at recruiter-staging.novatalent.com and subscribe to the Growth plan with Stripe's test card (`docs/BRIEF.md`), then run `/mcp` in Claude Code and sign in.
- Its profiles are real people, anonymised: send the model only the fields a feature needs, no names on slides.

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
- Each of us has 100 USD of Claude API credits. In the app: model ids only in the one Claude module, effort set explicitly, cheaper models for bulk steps.
- Subagents and workflows: the cheapest model that does the job (haiku for mechanical work, sonnet for well-specified engineering, opus for correctness-critical review); always set model and effort; escalate only after a failure.
- Plugins and skills: install only what the current step needs; review third-party ones first.

## Writing
- Code, comments and docs in English, except `docs/IDEA.md`, which the team keeps in Spanish. UI copy in the language the brief asks for (default English).
