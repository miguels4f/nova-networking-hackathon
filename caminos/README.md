# caminos: career stories and mentor match (part 2 of `docs/IDEA.md`)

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
- **Profile** (`Intake`): current role, sector, degree, city, likes, dislikes, motivation, worries, sectors
  to avoid, limits, destination in mind, their question (verbatim), and up to 8 short insights.
- **Many sessions**: every turn is saved to `data/interviews/<seekerId>.json` (git-ignored: these
  are personal answers). A returning seeker gets their profile back; the next session opens by
  recalling it and asking what changed, and Claude returns the whole revised profile (new answers
  win). Each seeker is their signed-in account (Google) or, in demo mode, one id per browser.
- **Without Claude** (no key, or the call fails): a fixed 10-question script; on later sessions it
  asks only what is still missing.
- `toSeeker(intake)` feeds `discover()` (destination in mind and likes first, avoided sectors
  dropped) and the match (their question).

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

## Known limits

- Caps: this module skips a mentor at `capPerMonth` or `optedOut`, but the app owns the counts
  (`requestsThisMonth`) and the per-seeker request limit. The kit has no caps.
- A reason must quote a real field value, but its wording is not checked against that value.

- The kit is small: destinations hold 1 to 4 stories, so bridge roles rarely reach 2. Nova profiles
  will fill this in through the same `Mentor` type.
- Destinations are sectors. Job-title destinations ("FDE") need the Nova pool's titles; the seeker's
  `destinationHint` already matches against today's titles.
- "Same role" is a word-stem match (Dice ≥ 0.5), no model: it is the explainable hard filter.
