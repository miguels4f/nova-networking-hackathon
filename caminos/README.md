# Routes, module `caminos/`: career stories and mentor match (part 2 of `docs/IDEA.md`)

Owner: Miguel. Framework-free TypeScript module; the app imports `caminos/src/index.ts`.

**The product is Javi's community app with the Routes agent inside (`/comunidad/`); the root URL redirects there.**
The standalone page (`web/index.html`) was removed on Sat 12 Dec (it is in git history): sections below that describe
"the page" or "the standalone page" describe that history; the same agent, sign-in and voice now live in the Routes tab.

## Language

The Routes agent and the standalone page speak English (decided Sat 12 Dec): every prompt in `src/claude.ts`, the fixed script,
the glossary, the intro email, the UI copy, and the speech recognition and synthesis (`en-US`). The kit data stays in Spanish
(job titles, sectors, company kinds, free text, mentors' own words): it is never translated, reasons quote it letter by letter
in its original language, and keyword lists that read it keep their Spanish words next to the English ones. After changing
the voice prompt, run `npm run voice:setup` to update the ElevenLabs agent (it is not run automatically).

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
button and says "Demo mode"; the demo id (`demo-<random>`) stays in the browser so a returning demo user keeps
their sessions. Both return a session token (HMAC, 7 days; secret `SESSION_SECRET` or random per server start),
and `/api/seeker` and `/api/turn` take the seeker id only from that token. "Sign out" signs out.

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
  the voice (`eleven_flash_v2`: English agents must use turbo or flash v2; the agent language is `en`). Its brain is Claude (`ELEVENLABS_LLM`, default
  `claude-sonnet-5-5` with no reasoning before speaking), driven by our interviewer prompt (`voicePrompt()` in
  `src/claude.ts`: the same rules as the text interview, without the JSON, plus spoken manners: short turns, one
  thing at a time).
- **It has to feel like talking.** The agent answers about 2 s after the person stops (3.8 s with Opus and the
  platform's default turn taking, measured on 13 Dec 2026): eager turn taking, a speculative answer and no
  reasoning (`agentConfig()` in `src/voice.ts`, where the measurements are). A call that opens again in the same
  sitting is told it is the same conversation, with its last turns (`rtResume` in `community/routes.js`). After
  changing any of this, run `npm run voice:setup` again: the settings live in the ElevenLabs agent. That Claude call is
  billed by ElevenLabs, not by our Anthropic key.
- **Talking and note-taking are separate.** The page receives the transcript and, after each agent
  turn, posts it to `/api/voice/turns`. Our server then extracts the whole profile with Claude
  (`extractProfile`, effort low, our key) and saves the session as usual, so the voice never waits
  for the profile. When the agent is interrupted, the transcript keeps only what it actually said.
- **Memory across sessions.** `/api/voice/start` returns a signed URL (the API key stays on the
  server) and two dynamic variables: `primer_mensaje` (a returning seeker is greeted with what
  they said last time) and `contexto_previo` (their earlier profile, injected into the prompt).
- **Set-up (once):** put `ELEVENLABS_API_KEY` in `.env.local`, optionally `ELEVENLABS_VOICE_ID` (another
  English voice from their library; the default is "Sarah", a premade woman's voice every account has), then run `npm run voice:setup`. It creates the agent and writes
  `ELEVENLABS_AGENT_ID` to `.env.local`; run it again after changing the prompt.
- Without those keys nothing changes: the browser-voice interview above is the fallback.
- **Spoken replies after the interview.** After the interview (and in the after-call feedback chat) the person dictates
  with the browser and the agent's replies are read aloud in the same ElevenLabs voice and model as the interview agent
  (`src/tts.ts`; the page asks `POST /api/tts { text }`, which needs a session and answers `audio/mpeg`). Caps, since demo
  sign-in is public: 800 characters per reply, a cache (same sentence = free), 4 requests at once and `TTS_MAX_CHARS` per
  process (default 50000, then 429). On any failure or with `ELEVENLABS_TTS=off` the page uses the browser voice.
- **Live words during the call.** The call returns a line only once the person has finished it, so the page also
  streams the call's microphone audio (no second capture) to ElevenLabs' realtime transcription (`scribe_v3_live`) and
  shows the words while they talk; when the call hands over the finished line, that line replaces them. Display only:
  what the agent hears and what we save still come from the call. `/api/voice/start` adds `liveToken` (a one-use token
  from `liveToken()` in `src/voice.ts`, same `ELEVENLABS_API_KEY`; sessions end after 30 minutes) and `liveModel`. On
  any failure, or with `ELEVENLABS_LIVE_TEXT=off`, the call works as before, without the live words. Checked 13 Dec
  with real transcription in Chrome (a recording as the microphone, the call itself a stand-in): words every 0.2 to
  0.4 s, English and Spanish; and in a real call on an iPhone, inside the app.
- **Stumbles are cleaned.** People stumble when they talk ("that I, that I want", "um, uh"). The transcription is asked
  for a non-verbatim text, which drops repeated words while they talk, and a moment after each piece ends it sends the
  piece again without fillers and false starts (ElevenLabs' transcript editing with the instruction `LIVE_EDIT` in
  `src/voice.ts`, sent as `liveEdit`; experimental on their side; billed 30% on top of the transcription price and for
  at least 10 seconds of audio per piece, and a piece ends at every half-second pause). When those
  clean pieces cover the line the call hands over, they are what stays on screen as the person's line; otherwise the
  call's own line shows, as before. Still display only: the transcript we save and the agent's context are the call's.
  `ELEVENLABS_LIVE_EDIT=off` drops the editing and keeps the live words.
- Checked: unit tests and the page flow with a mocked ElevenLabs client (transcript, interruption
  correction, end of call → profile → caminos). **Not checked here**: a live ElevenLabs call (their
  API is not reachable from the build machine) and the agent-creation payload against their API.

Note: Chrome's speech recognition sends audio to Google's servers. Fine for a demo with our own
voices; say so if a judge asks.

## Inside Javi's community app (`/comunidad/`)

The server also serves `community/` at `/comunidad/`. There the bottom bar has a **Routes** tab
(`community/routes.js`): the same agent chat, drawn with the community app's components. Google
sign-in is asked only in that tab; the other tabs open once the seeker joins a community (see the journey below).
"Ask for a chat" opens the app's request sheet. Today the tab still sends the legacy request shape (the seeker's question,
the old draft preview, then "Request intro" saves it on the seeker's record, one per mentor, at most 5, nothing is sent);
the new shape that emails the mentor is in "Mentor email flow (for the Routes tab)" below. Saved requests show in My requests
and in Messages. The tab
exists only when served by caminos: the standalone `Comillas.html` / `Demo.html` exports leave it out.
There are no buttons around the conversation: the agent opens it, and the seeker answers by typing or with the mic.
During the interview the mic is the ElevenLabs natural voice when `ELEVENLABS_*` is configured (a spoken conversation;
tap the mic again to finish; the transcript fills the chat and `/api/voice/turns` extracts the profile and returns
`complete`); otherwise, and after the interview, it is the browser's dictation (tap, talk, tap again and it is sent).
`GET /api/config` returns `{ googleClientId, demo }`: `demo` is true without `GOOGLE_CLIENT_ID` or with
`ALLOW_DEMO=1`; both pages offer demo sign-in (also as the fallback when Google fails to load) only then.

### The guided journey (`community/journey.js`, `src/journey.ts`)

At `/comunidad/` a career changer first sees only the agent (the bottom bar is hidden) until they
join a community:

1. **Interview → routes → mentors → request**, as above. Nothing opens before the agent has the whole
   profile (`REQUIRED` in `src/interview.ts`: current job, what they dislike, what they want to change,
   studies, city, what gives them energy, worries, limits, their question; where they lean and sectors
   to avoid may stay empty). There is no "finish" button in the chat; the model is told what is still
   missing, a goodbye before that becomes the next missing question (a field asked twice with no answer
   passes as "(no answer)", so nobody gets stuck), `/api/turn` and `/api/seeker`
   return `complete`, and `/api/request` refuses an incomplete profile.
2. **The mentor answers** on the pool's pages only (`/mentor/r/<token>`, the links in the intro email): accept with the
   times they can talk, decline, or stop all messages. Opt-outs live only in the pool (`pool_suppression`). The seeker's
   page asks `/api/seeker` every 5 s while a request is open; the server copies the pool's state onto the seeker's
   record (`syncFromPool`, `src/journey.ts`).
3. **Only a yes reaches the seeker**: the agent shows the mentor's times, the seeker approves one (`/api/schedule`) and
   each side gets its own email with the time and the meeting link. A decline, an opt-out or an expiry is never shown
   (the request just keeps "waiting") and the agent never swaps in another mentor (`swaps` is always empty).
   Legacy requests (the old shape) still use the old mentor page, `/mentor?t=<token>` (`web/mentor.html`), until the
   Routes tab moves to the new shape; that page refuses pool requests.
4. **After the chat**, "I had the chat" starts a feedback chat (`/api/meeting/feedback`, Haiku; four
   fixed questions without an API key). The seeker can add the transcript (pasted, or a .txt/.vtt/.srt
   file read in the browser).
5. **Conclusions** (`/api/meeting/analyze`, Opus; a template without an API key): did the match hold
   (each reason the agent gave, held or not, and what to learn for future matches), the advice with
   the quote it comes from (advice whose quote is not found in the transcript or in what the seeker
   said is dropped), next steps, a reason for a second chat, and a draft post.
6. **Join the community of X**, X being the concrete job the seeker wants (from the analysis; without
   Claude, the mentor's current title). It renames the app's career circle to X, unlocks the other
   tabs, and shows the community's posts (progress and tips, first names only) on Home.

Stored on the seeker's record (`requests[].status/slot/meeting`, `community`, `posts`); match learnings
are stored but not yet used by the ranking.
Caps and opt-outs come from the pool export only (`requestsThisMonth`, `capPerMonth`, `optedOut` per mentor; the pool's
`recordRequest` also applies the seeker cap and the 30-day pair rule). The seeker's record holds no opt-out and no load.

## Mentor email flow (for the Routes tab)

Decided Sat 12 Dec (Pablo, Miguel agreed): the pool is the whole MENTOR side, the guided journey is the SEEKER side.
Every route needs `authorization: Bearer <token>`; the seeker id always comes from the token, never from the body.
Everything the users read is English; kit data (job titles, sectors) stays as it is. Calls last 30 minutes.

**1. The draft: `POST /api/draft`**

```jsonc
// request
{ "destination": "Tecnología", "bridge": "Analista de datos", "mentorId": "p_123" }   // bridge optional (string or null)
// response 200
{
  "to": "Lucía",                    // the mentor's first name a seeker may see, "" when there is none
  "subject": "Ana, from gestora de banca to tecnología: a 30-minute chat?",
  "intro": "I'm the Routes agent, an AI assistant that connects people who want to change jobs with people who already made that move. Ana would like to talk to you.",
  "why": "I'm writing to you because you started as «…», where Ana is today, and moved into … It's exactly the path Ana is considering.",
  "ask": "Could you spare 30 minutes to help someone start the path you walked? …",
  "seeker": { "firstName": "Ana", "picture": "https://lh3.googleusercontent.com/…", "line": "Gestora de banca · Madrid", "studies": "Grado en ADE", "destination": "Tecnología" },
  "cited": [{ "text": "…", "field": "stages[0].title", "value": "…" }],   // at most 3
  "by": "claude",                   // or "template"
  "sig": "…"                        // signs everything but to and by
}
// 400 { "error": "finish the interview first" | "this mentor is no longer available" | "this mentor does not match this destination" | "this draft cannot be sent" }
```

The draft is built from the seeker's stored interview and the server's own match reasons only; the page sends no text.
Show it as a card (photo or initial, first name, line, studies, destination) with intro, why and ask. The proposal card
must say: **"Approving shares your name and email with this person."**

**2. Send: `POST /api/request`** with the draft exactly as received (any change is a 400 "the draft changed, ask for it again"):

```jsonc
// request
{ "mentorId": "p_123", "subject": "…", "intro": "…", "why": "…", "ask": "…", "seeker": { … }, "cited": [ … ], "sig": "…" }
// response 200
{ "ok": true, "message": "I'm contacting profiles. I'll let you know as soon as someone replies.",
  "requests": [ … ], "swaps": [], "asked": ["p_123", …], "community": null, "posts": [] }   // the same journey as /api/seeker
{ "ok": false, "reason": "already_asked" | "seeker_cap" | "unavailable" }
```

The pool records the request (its caps, the seeker cap and the 30-day pair rule) and the mentor gets the intro email
(only addresses on `EMAIL_ALLOWLIST`; never a Nova profile during the hackathon; otherwise a dry run). The seeker's record
gets the journey entry (`via: "pool"`), keyed by `mentorId`. The answer is the same whether the mail went, was a dry run or
failed. A kit mentor or no `DATABASE_URL` is a dry run: nothing in the pool, the journey entry is still saved.
After sending, show: **"I'm contacting profiles. I'll let you know as soon as someone replies."** (the `message` field).

**3. Updates: `POST /api/updates`** `{}` → only the requests a mentor accepted:

```jsonc
[{ "requestId": "r_ab12cd34ef56", "mentorFirstName": "Lucía", "slots": ["2026-12-14T09:00:00+01:00", …],
   "proposal": "2026-12-14T09:00:00+01:00", "scheduledFor": null, "meetingUrl": null }]   // [] without DATABASE_URL
```

`/api/seeker` carries the same state per request in `requests[]`: `status` is `"sent"` (waiting), `"accepted"` (with
`slots`, `requestId`), `"scheduled"` (with `scheduledFor`, `slot` as text, `meetingUrl`), `"cancelled"` (with `cancelledBy`: `"mentor"` or
`"seeker"`; no time, slots or link) or `"met"`; plus `via` (`"pool"` or `"legacy"`). **Declines never appear**: a declined, expired or opted-out request stays `"sent"`, and nothing
is swapped (`swaps` is always `[]`; `POST /api/request/swapped` is a no-op kept so today's tab does not error).

**4. Schedule: `POST /api/schedule`**

```jsonc
// request: one of the offered slots, as received
{ "requestId": "r_ab12cd34ef56", "when": "2026-12-14T09:00:00+01:00" }
// response 200
{ "ok": true, "scheduledFor": "2026-12-14T09:00:00+01:00", "meetingUrl": "https://…/reunion/…" }
{ "ok": false, "reason": "not_found" | "unavailable" | "already_scheduled" | "bad_slot" | "seeker_cap" }   // unavailable also without DATABASE_URL
```

Each side gets its own email with the time and the meeting link (no `/mentor/` link in either). Then "I had the chat"
(`/api/meeting/met`) works as before: it needs `"scheduled"`.

**5. Reminders, cancel and profile refresh (`src/reminders.ts`, English, all through `sendMail`)**

The pool decides what is due and holds the claims (`pool/src/reminders.ts`); caminos writes and sends. One pass runs 60 s
after start and every 15 minutes, never two at once (each pass cut off after 5 minutes, at most 25 mails), only when `DATABASE_URL`
is set and `REMINDERS=on` (opt-in: `on` only on Railway, off on laptops that use the team database). It refuses to start,
with one log line, when `POOL_NOW` is set or `PUBLIC_URL` does not start with `https://`. Intro reminders and profile refreshes
go out only between 09:00 and 20:00 Madrid time; meeting reminders at any hour.

- Intro reminder: one mail, 48 to 72 hours after an unanswered intro whose mail really went out (same Yes / No links), never a second.
- Call reminder: about 24 h before a call booked at least 36 h ahead ("Coming up: ..."), only when the mentor can be written to, to each side as its own mail (no reply-to). The mentor's copy
  has the stop link; the seeker's has no mentor link. Each copy has a one-click cancel (`/mentor/x/<token>`).
- Cancel notice: when a call is cancelled on its page, the other side is told kindly (runs whatever `REMINDERS` says). The
  seeker's page then shows the request as `"cancelled"` with who cancelled it.
- Profile refresh: every 4 months a mentor who signed up gets "Update my profile" (login link) and "My path is still
  current"; asked again every 30 days until they answer.
- Every item is claimed in the database before its mail is sent, so two runs never send twice; a failed send is logged by
  code and not retried. Nobody with a Nova source, nobody opted out (checked again right before the send).
  The log line holds counts only: `[reminders] intro 1, meeting 2, refresh 0, skipped 0, failed 0` (a dry run counts as sent).

**6. Push notifications (`src/push.ts`, `src/pushEvents.ts`, `community/sw.js`, `community/push.js`)**

The same news as the in-app notifications, on the seeker's phone or desktop even when Routes is closed (Web Push, VAPID, the
`web-push` package). Needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`) and `DATABASE_URL`; without them push
is off with one dry-run log line and nothing else changes. Tables `push_subscriptions` (seeker_id, endpoint unique, p256dh, auth,
created_at; at most 5 devices per seeker, a sixth replaces the oldest) and `push_sent` (one row per pushed `<requestId>:<kind>`)
are created on first use.

- Routes (seeker session): `GET /api/push/key` -> `{ key }` (null when off or a demo account); `POST /api/push/subscribe { subscription }`
  (the browser's PushSubscription JSON; an https endpoint of a known push service) -> `{ ok: true }` or `{ ok: false, reason: "off" | "demo" }`;
  `POST /api/push/unsubscribe { endpoint }` -> `{ ok: true }` (only the seeker's own).
- Pushed: a mentor accepted ("<Name> accepted to talk with you. Pick a time.", from the pool's `setOnRequestAccepted`), the mentor
  cancelled (`setOnMeetingCancelled`), the mentor confirmed ("<Name> confirmed for <time> (Madrid time).", `setOnMentorConfirmed`), and,
  from the reminder timer (so `REMINDERS=on`), "Coming up" for a call within 24 h and "Did <Name> join your chat?" in the first day
  after the slot, if the seeker has not answered. Each event once (`push_sent`). Never a waiting or declined request, a count, or a
  mentor's contact; a Nova profile is "A mentor". Demo and test seekers (`demo-`) never get one.
- A 404 or 410 from the push service deletes that subscription. Logs hold counts and status codes only (no endpoint, key or id).
- The app is installable (`community/manifest.webmanifest`, icons from `assets/routes.png`); `push.js` shows a dismissible "Turn on
  notifications" bar after sign-in (never in demo accounts or `?demo=1`). On iPhone push works only for the app added to the home screen.

**To remove once the Routes tab uses the new shape:** the legacy request path (`legacyRequest` and the `intake` branch of
`/api/draft` with its `top`/`question`/`bottom` fields, in `src/server.ts`; the open-request cap `MAX_REQUESTS`) and the old
mentor page (`web/mentor.html`, `GET /mentor`, `/api/mentor/view`, `/api/mentor/answer`, `mentorToken`/`readMentorToken`
in `src/auth.ts`, `mentorSlots`/`answerRequest` in `src/journey.ts`, `demoMentorLink` and `mentorLink`), and
`/api/request/swapped` with `swaps`.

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
same value on Railway and on every laptop). Less common ones: `PORT` and `HOST` (where the server listens; default 5173 on 127.0.0.1, all interfaces on Railway), `KIT_DIR` (the kit's json folder; default `data/kit_hackathon_networking/json`, read when the server starts), `DATABASE_SSL=off` (the seeker store's TLS to MySQL; otherwise encrypted without a certificate check), `RAILWAY_ENVIRONMENT` (set by Railway; the server then listens on all interfaces), `ANTHROPIC_AUTH_TOKEN` (instead of `ANTHROPIC_API_KEY`), `CAMINOS_CACHE` and `CAMINOS_NOW` (model cache folder and a pinned clock, for tests and rehearsals), `INTERVIEW_DIR` (where seeker files go without a database), `POOL_DATA_DIR` (the pool's Nova data folder, for a git worktree). With `DATABASE_URL` set the mentor pool comes from the pool's MySQL (people who opted
out are left out), otherwise from the kit; the kit is also the fallback when the database is unreachable, the pool has no complete
mentor yet, or `POOL_DISABLED=1`. See `pool/README.md`.

## Known limits

- Caps: this module skips a mentor at `capPerMonth` or `optedOut`, but the app owns the counts
  (`requestsThisMonth`) and the per-seeker request limit. The kit has no caps.
- A reason must quote a real field value, but its wording is not checked against that value.
- Demo shortcuts in the legacy journey: a demo account's chat shows the old mentor page's signed link for a legacy
  request (so one person can play both sides; Google accounts only with `DEMO_MENTOR_LINK=1`), so a demo account can
  also opt a pool mentor out (it is recorded in `pool_suppression`); joining a community is not checked on the server
  against a finished chat.

- The kit is small: destinations hold 1 to 4 stories, so bridge roles rarely reach 2. Nova profiles
  will fill this in through the same `Mentor` type.
- Destinations are sectors. Job-title destinations ("FDE") need the Nova pool's titles; the seeker's
  `destinationHint` already matches against today's titles.
- "Same role" is a word-stem match (Dice ≥ 0.5), no model: it is the explainable hard filter.
