# Routes, module `caminos/`: career stories and mentor match (part 2 of `docs/IDEA.md`)

Owner: Miguel. Framework-free TypeScript module; the app imports `caminos/src/index.ts`.

## What it does

1. **Discover (`discover`)**: from where the seeker is today (job title, sector, or degree), find the
   people in the mentor pool who started there and moved to another sector. Each move is a `Story`
   (origin stage → bridge stages → arrival → today, with dates). Stories are grouped by destination
   sector into `Itinerary`s: how many did it ("4 of 38"), the most common bridge role (only when 2+
   share it), median time from leaving the origin to arriving, how many arrived in the last 3 years,
   and what they do today. Best first: the seeker's hint, then count, then recent arrivals.
2. **Match (`matchMentors`)**: once the seeker picks a destination (and maybe a bridge role):
   - hard filter: started where the seeker is and is in that destination today; skips opted-out
     mentors and mentors at their monthly cap;
   - rules score, one point source per signal in IDEA.md's table: same role (3) or same sector (1.5),
     same degree (2), arrived 1-3 years ago (2), went through the chosen bridge (2), says they can
     help with the seeker's question (1), same city (1), minus saturation (kit P24: 21-50 → -1,
     50+ → -2; later, our requests / their cap);
   - optional Claude rerank of the top 10 (`useClaude: true`, `claude-opus-5-5`, effort medium,
     structured output, cached in `data/cache/caminos/`). Each reason must cite a profile field
     (`education`, `city`, `canHelpWith`, `stages[i].title|area|companyKind|from|to`) and quote its
     value; `reasonIsGrounded` drops the ones that don't. On any API error, the rules order stays.

The reasons are also the seeker's brief and the "why we're writing to you" line of the mentor email.

## Entry screen and sign-in

The page opens on the entry card (prototype v1 "Mínima"). With `GOOGLE_CLIENT_ID` in `.env.local` it shows
Google's own button (Google Identity Services); the browser sends Google's ID token to `POST /api/auth/google`,
`src/auth.ts` checks it with Google's tokeninfo endpoint (audience, issuer, expiry, verified email) and the seeker
id becomes `g-<Google sub>`. Without a client id, or when Google's script does not load, the card shows a demo
button and says "Modo demo"; the demo id (`demo-<random>`) stays in the browser so a returning demo user keeps
their sessions. Both return a session token (HMAC, 7 days; secret `SESSION_SECRET` or random per server start),
and `/api/seeker` and `/api/turn` take the seeker id only from that token. "Salir" signs out.

Google client id: Google Cloud console > APIs & Services > Credentials > Create credentials > OAuth client ID >
Web application; Authorised JavaScript origins: `http://localhost:5173` and `http://localhost`. Put it in the
repo root `.env.local` as `GOOGLE_CLIENT_ID=...` and restart `npm run dev`. Open the app at `http://localhost:5173`,
not `127.0.0.1` (Google checks the origin). The demo button stays available on the server on purpose: it is the
fallback when Google's script does not load (venue wifi).

## Intake interview (part 1 of IDEA.md, the step before Caminos)

`npm run dev` serves a one-page demo at http://localhost:5173 (localhost only). The agent talks with
the seeker by voice (the browser's Web Speech API, es-ES; Chrome, Edge or Safari) or text.

- **How it interviews** (`interviewTurn` in `src/claude.ts`, effort medium): warm and unhurried,
  like a good therapist or mentor. Reflects back what it heard, asks one open question that follows
  the last answer, validates without advising, and asks the practical facts (city, degree, limits)
  naturally near the end. No fixed number of questions: it ends when the person presses «Terminar
  por hoy» or when it understands where they start, what moves them, what holds them back, where
  they lean, and has their question for someone who made the move.
- **Personalidad laboral** (`src/workstyle.ts`): the interview digs into likes and dislikes with
  concrete moments ("a day you lost track of time", "a task you put off") and contrasts, at two
  levels: 12 generic drivers (people, intellectual challenge, building things, helping, creative
  work, organising, leading, selling, analysing, teaching, autonomy, stability) and disciplines
  (biology, accounting, sales, legal...). Each gets a score from -2 (drains them) to +2 (energises
  them) and their own words as evidence; it rates at least 4 drivers before finishing.
  `discover()` ranks destinations by how well the current jobs there fit (title keywords → drivers,
  shown as «Encaja contigo: ... (n de N)»), and the match adds a reason citing the mentor's current
  title. The keyword map is explainable on purpose; it is coarse (titles only).
- **Profile** (`Intake`): current role, sector, degree, city, likes, dislikes, motivation, worries, sectors
  to avoid, limits, destination in mind, their question (verbatim), and up to 8 short insights.
- **Many sessions**: every turn is saved to `data/interviews/<seekerId>.json` (git-ignored: these
  are personal answers). A returning seeker gets their profile back; the next session opens by
  recalling it and asking what changed, and Claude returns the whole revised profile (new answers
  win). Each seeker is their signed-in account (Google) or, in demo mode, one id per browser.
- **Without Claude** (no key, or the call fails): a fixed 11-question script (drivers read from likes/dislikes by keywords); on later sessions it
  asks only what is still missing.
- `toSeeker(intake)` feeds `discover()` (destination in mind and likes first, avoided sectors
  dropped) and the match (their question).

### Natural voice (ElevenLabs Agents + Claude)

With ElevenLabs keys the page shows «🎙️ Hablar con el agente»: a real spoken conversation, with
turn-taking and interruptions, instead of the browser's push-to-talk.

- **Who does what.** ElevenLabs runs the call: speech recognition, turn-taking, interruptions and
  the Spanish voice (`eleven_flash_v2_5`). Its brain is Claude (`ELEVENLABS_LLM`, default
  `claude-opus-5-5`, reasoning effort low), driven by our interviewer prompt (`voicePrompt()` in
  `src/claude.ts`: the same rules as the text interview, without the JSON). That Claude call is
  billed by ElevenLabs, not by our Anthropic key.
- **Talking and note-taking are separate.** The page receives the transcript and, after each agent
  turn, posts it to `/api/voice/turns`. Our server then extracts the whole profile with Claude
  (`extractProfile`, effort low, our key) and saves the session as usual, so the voice never waits
  for the profile. When the agent is interrupted, the transcript keeps only what it actually said.
- **Memory across sessions.** `/api/voice/start` returns a signed URL (the API key stays on the
  server) and two dynamic variables: `primer_mensaje` (a returning seeker is greeted with what
  they said last time) and `contexto_previo` (their earlier profile, injected into the prompt).
- **Set-up (once):** put `ELEVENLABS_API_KEY` in `.env.local`, optionally `ELEVENLABS_VOICE_ID` (a
  Spanish voice from their library), then run `npm run voice:setup`. It creates the agent and writes
  `ELEVENLABS_AGENT_ID` to `.env.local`; run it again after changing the prompt.
- Without those keys nothing changes: the browser-voice interview above is the fallback.
- Checked: unit tests and the page flow with a mocked ElevenLabs client (transcript, interruption
  correction, end of call → profile → caminos). **Not checked here**: a live ElevenLabs call (their
  API is not reachable from the build machine) and the agent-creation payload against their API.

Note: Chrome's speech recognition sends audio to Google's servers. Fine for a demo with our own
voices; say so if a judge asks.

## The mentor pool contract (for Drakit0's pool)

Any source becomes `Mentor[]` (`src/types.ts`) through one adapter, like `src/kit.ts` does for the
organisers' kit. Needed per mentor: `id`, `education`, `city`, and `stages` (oldest first, each with
`title`, `area` (sector), `companyKind`, `city`, `from`/`to` as `YYYY-MM`, `to: null` for today's job).
Optional: `canHelpWith`, `inboundPerMonth`, `requestsThisMonth`, `capPerMonth`, `optedOut`.
No names are needed: the UI shows them from its own source.

## Commands

```bash
cd caminos && npm install
npm run dev     # voice interview + caminos + mentors on http://localhost:5173
npm run demo -- R034 --destino "Tecnología" [--puente "Analista"] [--pregunta "..."] [--claude]
npm run build    # typecheck + tests (the kit test runs only if data/kit_hackathon_networking exists)
```

The demo reads the kit from `data/kit_hackathon_networking/json` (unzip
`resources/kit_hackathon_networking.zip` into `data/`). `--claude` needs `ANTHROPIC_API_KEY` in the
environment (`.env.local` is never committed).

## Mentor pages

`/mentor/<token>` and `/mentor/r/<token>` (mentor onboarding, booked completion call, accept or decline a request, opt-out)
are served by `pool/` from this server; the links are signed. Env vars: `PUBLIC_URL` (the app's public address; on Railway
`https://caminos-production.up.railway.app`, the default `http://localhost:5173` would put localhost in every link),
`POOL_CALL_WEEKENDS=1` (weekend call slots, for the Sunday demo), `POOL_DB_SSL` (`off`, `on` or `insecure`; `*.railway.internal`
is encrypted without a certificate check by default, a remote host is verified: use `insecure` from a laptop through the public
proxy, or `POOL_DB_CA`), `POOL_SECRET` (leave it unset: the secret then lives in the database and everyone shares it; if set, the
same value on Railway and on every laptop). With `DATABASE_URL` set the mentor pool comes from the pool's MySQL (people who opted
out are left out), otherwise from the kit; the kit is also the fallback when the database is unreachable, the pool has no complete
mentor yet, or `POOL_DISABLED=1`. See `pool/README.md`.

## Known limits

- Caps: this module skips a mentor at `capPerMonth` or `optedOut`, but the app owns the counts
  (`requestsThisMonth`) and the per-seeker request limit. The kit has no caps.
- A reason must quote a real field value, but its wording is not checked against that value.

- The kit is small: destinations hold 1 to 4 stories, so bridge roles rarely reach 2. Nova profiles
  will fill this in through the same `Mentor` type.
- Destinations are sectors. Job-title destinations ("FDE") need the Nova pool's titles; the seeker's
  `destinationHint` already matches against today's titles.
- "Same role" is a word-stem match (Dice ≥ 0.5), no model: it is the explainable hard filter.
