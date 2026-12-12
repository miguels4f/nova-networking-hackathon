# pool: the mentor pool (databases and mentor completion)

Owner: Pablo (Drakit0). Framework-free TypeScript, like `caminos/`. The app imports `pool/src/index.ts`.

## What it does

Every source of mentors (the organisers' kit, Nova Recruiter results, a university alumni export, a
colegio de ingenieros list, a mentor's own answers) lands in the team's MySQL database (tables
prefixed `pool_`) with its provenance. The pool normalises it so matching is cheap, says per person what is missing, completes
the missing part with the mentor (level B or C below), and hands `caminos` a clean `Mentor[]`.

```
sources (kit, community exports, saved Nova results)
  -> import (mapping per source, dedup on hard keys, opt-out check)
  -> normalise (Claude Haiku, cached per distinct string: area, sector, role family, canonical degree)
  -> completeness (level per person: ready, B or C, and the missing fields)
  -> completion (B: confirm page, no AI; C: short conversation with the agent, then extraction)
  -> poolMentors(): Mentor[] for caminos (only people complete enough to match)
```

## Levels (who needs what)

| Level | When | What happens | AI call |
|---|---|---|---|
| ready | Matching fields complete and the mentor confirmed their answers | Requests go straight to accept or decline (request flow, not this module) | No |
| B | Matching fields complete, the three onboarding answers missing or unconfirmed | One page: what we already know, plus the three questions as controls, prefilled where a source has them | No |
| C | A matching field is missing (no current job, no dates, no degree, no city) | A short conversation with the agent, by text or voice, asking only for the missing fields and the three answers; Claude turns it into fields; the mentor confirms the card | Yes |

Matching fields: at least one education entry, every stage with title, area and start month (a past
stage also needs its end month: caminos would read a missing end as today), at least one current job
(25 kit people hold two at once), and a city. Outreach also needs an email that is not opted out. A person at level C
is not in `poolMentors()` until completed: matching never sees invented values.

The three onboarding answers (`docs/IDEA.md`): what they can help with (help types from kit P22,
minus "Mentoría en mi campo", which all 200 ticked, plus a one-line topic), calls per month (1, 2, 3,
5, or 0 = paused), and whom they prefer to help (same university, same degree, same origin sector,
same city, same language, career changers, students and recent graduates, anyone).

## Contract with caminos

`poolMentors()` returns `Mentor[]` exactly as `caminos/src/types.ts` defines it ("The mentor pool
contract" in `caminos/README.md`). `src/contract.ts` re-exports `Mentor`, `Stage` and `YearMonth` from `caminos/src/types.ts` and adds
`PoolStage` and `PoolMentor`. Mapping:

| Mentor field | From |
|---|---|
| `id` | `person.id` |
| `source` | `kit`, `nova`, or `alumni` for any community (caminos does not read it) |
| `education` | canonical degrees with university, joined with " + " |
| `city` | `person.city` |
| `stages` | stages of the highest-precedence source that has a trajectory (two or more stages): mentor, then Nova, then community, then kit; a source with only a current job is used only when no source has a trajectory; oldest first; `to: null` for the current job |
| `canHelpWith` | topic, then help types |
| `inboundPerMonth` | kit P24 bucket |
| `requestsThisMonth` | not onboarded: open requests from the last 30 days (an unanswered one expires); onboarded: requests in the last 30 days, pending included |
| `capPerMonth` | not onboarded: 1; onboarded: 2 x calls per month; paused: 0 |
| `optedOut` | the person or any of their emails is in the opt-out list |

Each stage also carries `sector` (a finer tag than the kit's 15 areas: aerospace, motorsport,
defence...) and `seniority` (below), both only when known. Caminos ignores them today; see "Open
with Miguel".

| Stage field | Values | From |
|---|---|---|
| `sector` | `SECTORS` in `types.ts` | normalisation (Claude Haiku) or the source |
| `seniority` | Junior, Intermedio, Senior, Mánager, Director/a, C-level (the kit's `respuestas.seniority` scale) | kit: the current role only (the latest-starting current stage; past stages stay empty); a community column `currentSeniority`; Nova `seniority` or `level`; otherwise inferred from the title by normalisation, only where empty (a source value is never overridden); when the title gives no clue the model answers `Desconocido` and the stage stays empty (there is no default level) |

Seniority is what lets a path go up inside the same field or the same job.

Names and contacts never go in `Mentor`: `mentorCard(id)` gives them to the UI and the email sender.

## Level C calls (booked completion calls)

The rule (`docs/IDEA.md`): **the agent only calls a mentor at the time the mentor booked.** There is
no call without a booked time, and no call to a phone that came from a list.

- **Booking** (`src/booking.ts`): `proposeSlots(from, n = 6)` gives the next half-hour slots,
  weekdays 09:00 to 20:00 Europe/Madrid, as ISO 8601 strings with the offset. The mentor picks one
  and gives a phone number: `bookCompletionCall(db, personId, { when, phone, channel })`. Only a
  person at level C who has not opted out. `when` must be a real ISO 8601 time with an offset, in
  the future, within 60 days and inside the same window (09:00 to 20:00 Madrid, weekdays); it is
  stored as the Madrid ISO of the instant in whole minutes (`bad_time`, `time_in_past`, `too_far`,
  `outside_window`). The phone is `+` or `00` and 8 to 15 digits, or exactly 9 Spanish digits
  starting 6 to 9 (read as `+34`); spaces, dots, dashes and brackets are ignored and anything else
  (an extension, letters) is `bad_phone`. It is stored as a `mentor` contact with legal basis
  `consent`. Lists never bring phones: the community and Nova importers ignore any phone column
  (`docs/DECISIONS.md`), so the only phone in the pool is the one the mentor gave when booking, and
  `dueCalls` only returns a phone with source `mentor`. The booking's `pool_source_record.raw` holds no
  phone. It goes on the
  `pool_enrichment` row as `scheduled_for` and `booked_at`; the status stays `open`. Events
  (`call_booked`, `call_rebooked`, `call_cancelled`) hold the enrichment id and the time, never the
  phone. One open booking per person: booking again moves it and replaces the phone.
- **Channel-agnostic**: `phone` (a provider later) or `web_voice` (the browser, for the demo). This
  module only decides when a call may start; the dialer does the calling.
- **The dialer** polls `dueCalls(db)`: open bookings from 5 minutes before their time until 30
  minutes after it, with no conversation yet, for a mentor who has not opted out. It returns ids,
  channel and time, and the phone only for channel `phone` (the dialer needs it; never print it). A
  booking more than 30 minutes late has expired: it is not due and not counted as booked, nobody
  calls late, and the mentor rebooks (it stays `open` until then, or until `cancelCall(db, id)`
  marks it `abandoned`). `optOut` abandons the person's open booked calls (event `call_cancelled`).
- **Starting**: `startCall(db, enrichmentId)` throws `not_booked` (no booked time), `too_early`
  (more than 10 minutes before it) or `too_late` (more than 30 minutes after it); otherwise it
  returns the agent's opening message through `enrichTurn`. `enrichTurn` on a booked enrichment, or
  on any `phone` or `web_voice` one, with an empty transcript applies the same check, so the rule
  cannot be skipped. `startEnrichment` is for the browser text flow only (`web_text`): with
  `phone` or `web_voice` it throws `not_booked`.
- **Demo on a weekend**: the window excludes Saturday and Sunday, so on the Sunday demo day
  `proposeSlots` would start on Monday. Set `POOL_CALL_WEEKENDS=1` (or pass `{ weekends: true }` to
  `proposeSlots` and `bookCompletionCall`) to allow weekends, still 09:00 to 20:00 Madrid. Recipe:
  `POOL_CALL_WEEKENDS=1`, leave `POOL_NOW` unset (a bare date freezes the clock at midnight UTC and
  a call could never start), book `proposeSlots()[0]` (at most 30 minutes away) and open the call
  page up to 10 minutes before it. To rehearse on any day, pin the clock instead:
  `POOL_NOW=2026-12-14T08:55:00+01:00` with the 09:00 slot. The booking page must offer
  `proposeSlots()` through the same env, not a hard-coded list.
- `POOL_MIN_MENTORS` (default 20): the app keeps using the kit until the pool holds at least this many complete
  mentors. Mentor reads give up after 3 s and names after 2 s, so a hanging database falls back to the kit.
- **After the call**: the same path as before: `finishEnrichment`, the mentor confirms the card with
  `confirmEnrichment`, and the person moves from C to B or ready.
- Phones never reach Claude: `enrich.ts` payloads hold no contacts, `redactContact` runs on every
  mentor message, and `assertNoContact` checks every request.

`npx tsx src/cli.ts calls` prints the number of due calls and their ids (no phones); `status` adds
"calls booked: N, due now: M". `POOL_NOW` pins the clock: a date (midnight UTC) or a full ISO time.

## Mentor pages (`/mentor/`)

Server-rendered English pages (`lang="en"`; stored choices such as help types keep their Spanish values and show English labels), product name "Routes", no accounts: a mentor opens a signed link from an email.
`handleMentor(req, res)` (`src/web.ts`) serves everything under `/mentor/` and returns `false` for any other URL;
`caminos/src/server.ts` calls it first. For working on the pages alone: `npm run dev:mentor` (127.0.0.1:5174,
`POOL_PORT` and `POOL_HOST` override), and `npx tsx src/cli.ts link <personId>` prints a mentor's link (a secret: do
not paste it anywhere public; set `PUBLIC_URL=http://127.0.0.1:5174` to point it at the dev server).

| URL | What |
|---|---|
| `GET /mentor/<token>` | The person's page by state. Opted out: says so. Level B: what we know plus the three questions, prefilled (`POST /confirm` -> `confirmB`). Level C: what is missing, slots from `proposeSlots` (`POOL_CALL_WEEKENDS` honoured), phone and consent (`POST /book` -> `bookCompletionCall`, channel `web_voice`). Booked: the time, change or cancel; when `startCall` allows it, "Empezar llamada". Ready: thanks and a pause option (`POST /calls`) |
| `POST /mentor/<token>/call/start`, `/call/turn`, `/call/finish`, `/call/confirm` | The browser call: `startCall`, `enrichTurn`, `finishEnrichment` (without a key, or if the API fails, the card is what the pool already knows, to edit by hand), `confirmEnrichment`. Voice is the Web Speech API (SpeechRecognition and speechSynthesis in en-GB; the agent speaks English); the text box always works. The call page never shows the phone and never sends an enrichment id |
| `GET /mentor/r/<token>?a=accept\|decline` | Asks "accept or decline?" in two separate forms and changes nothing (mail scanners open every link in a mail before the person does). The accept form says that we share the mentor's name and email with the seeker and email both with the time and the link, and offers `proposeSlots(clock(), 24)` (`POOL_CALL_WEEKENDS` honoured) as checkboxes `slot`, legend "The chat lasts 30 minutes."; the decline form is one button. An answered request shows its answer, an opted-out mentor sees the opt-out page |
| `POST /mentor/r/<token>/answer` | `a=accept` with the ticked `slot` values: `acceptRequest`; a `SlotError` shows the ask page again with the reason ("Marca al menos un hueco.", "Elige como mucho 6 huecos.", "Alguno de los huecos ya no vale; elige otro.") and the request stays pending. Ticked slots that are now in the past are dropped; only when none is left does the page ask again ("Los huecos que marcaste ya han pasado; elige otros.", the request stays pending). `a=decline`: `declineRequest`, no slot, no reason. An answered request is never flipped by a second answer; the "Revisa o completa tu perfil de mentor" link (the `m` token) shows only right after the mentor's own first answer, never when an answered request is opened again; an opted-out mentor cannot answer |
| `GET /mentor/<token>/optout`, `GET /mentor/r/<token>/optout` | The stop link a mail carries. Shows "Don't want to receive more messages from Routes?" and ONE button that POSTs to the same URL. A GET never opts anyone out: mail scanners prefetch every link |
| `POST /mentor/<token>/optout`, `POST /mentor/r/<token>/optout` | `optOut` with origin `stop_link`. Every page has the "I don't want to receive more messages" button and one line saying who we are (an AI agent), where the data came from and how to opt out |
| `GET /mentor/x/<x token>` | "Cancel your chat on <Madrid time>?" and ONE button that POSTs to the same URL (a GET never cancels). A call already cancelled, past, never scheduled or unknown shows "This chat can no longer be cancelled." Never shows the other person's contact |
| `POST /mentor/x/<x token>` | `cancelMeeting` with the side inside the token, then the callback of `setOnMeetingCancelled` (awaited; an error is logged by its code only), then "Done. We've let the other person know." |
| `GET /mentor/<token>/fresh` | "Is your path still current?" and ONE button "Yes, it's still current" that POSTs to the same URL. Changes nothing. Someone who never signed up (no `confirmed_at`) or has missing data (level C) is redirected to their usual page |
| `POST /mentor/<token>/fresh` | `markRefreshed`, then "Thanks! Your profile stays as it is." with a link to the profile page |
| `GET /mentor/<token>/profile` | "Review your profile": the level B form (what we hold plus the three questions, prefilled) for ANY level but C, ready included. Level C goes to its usual page |
| `POST /mentor/<token>/profile` | Saves exactly as the B confirm does (`confirmB`), then `markRefreshed`; wrong answers show the form again with the reason and refresh nothing |
| `GET /reunion/<token>` | `handleMeeting(req, res, db?)` (same contract as `handleMentor`: `false` for other URLs and without a database). The meeting page for the two people: "Your chat", the scheduled time (Madrid time) or "There is no time yet." ("This chat was cancelled." for a cancelled call, here and on the mentor's request page), and "The room opens here at the time of the chat." No names or contacts. A placeholder until the meeting room replaces it. Only a `v` token of an accepted request opens it; anything else is the same 404. The caller (`caminos/src/server.ts`) must call `handleMeeting` as it calls `handleMentor`; `npm run dev:mentor` does |

Links (`src/links.ts`): `token = base64url("m:<personId>", "r:<requestId>", "v:<requestId>" or "x:<side>:<requestId>") + "." + base64url(HMAC-SHA256)`, signed with
a key derived from the pool secret (`POOL_SECRET`, or the one in `pool_meta`; leave `POOL_SECRET` unset so the app and every
laptop share the database's secret, or set the same value everywhere, or links and opt-outs stop matching). A wrong signature, a request token on a mentor route (or the reverse) or an unknown id is the same 404. The third kind, `v`, is a meeting link: it opens `/reunion/` and is a 404 on every `/mentor/` route, and an `m` or `r` token is a 404 on `/reunion/`. The fourth kind, `x`, cancels one booked call (the payload holds the request id and the side, `mentor` or `seeker`): it opens only `/mentor/x/`, it is a 404 on every other route, and every other kind is a 404 on `/mentor/x/`. An `x` token may go in a mail the seeker reads; an `m` or `r` token never.
They do not expire. For the teammate who sends the emails (both are async because the secret may be in the database):

```ts
import { mentorLink, requestLink, stopLink, meetingLink, readMeetingToken } from "../pool/src/index";
await mentorLink(db, personId);              // <PUBLIC_URL>/mentor/<token>
await requestLink(db, requestId, "accept");  // <PUBLIC_URL>/mentor/r/<token>?a=accept   (or "decline")
await stopLink(db, requestId);               // <PUBLIC_URL>/mentor/r/<token>/optout   (GET asks, the button POSTs)
await meetingLink(db, requestId);            // <PUBLIC_URL>/reunion/<v token>
await readMeetingToken(db, token);           // the request id, or null (malformed, wrong signature, not a v token)
await cancelLink(db, requestId, "mentor");   // <PUBLIC_URL>/mentor/x/<x token>   ("seeker" for the seeker's mail; GET asks, the button POSTs)
await profileLink(db, personId);             // <PUBLIC_URL>/mentor/<m token>/profile   (the refresh mail's "Review your profile")
await freshLink(db, personId);               // <PUBLIC_URL>/mentor/<m token>/fresh     (the refresh mail's "Yes, it's still current")
```

### What the email sender needs about a mentor (`src/outreach.ts`)

`mentorContact(db, personId)` returns `{ email, firstName, sources, novaSource, optedOut, firstTime, contactOrigin }`:
`email` is the first of the person's emails that is not suppressed (oldest first), or `null`; `sources` are the source ids
(`kit`, `nova`, `mentor`, `community:<slug>`); `novaSource` says Nova is one of them (the first mail carries the Art. 14
notice); `optedOut` means send nothing; `firstTime` is true while the completeness level is not `ready` (the mail takes the
mentor to the short onboarding); `contactOrigin` is the English sentence for the first email, chosen from the source of the
chosen email and the legal basis of that source's record: `mentor` ("you gave it to us on Routes"), a community with
`consent` ("you gave it to us to take part in Routes (<community>)"), another community ("you are part of <community>, which
shared it with Routes"), `kit` (the synthetic survey), `nova` ("your professional profile on Nova"), otherwise "an alumni
community". `dataSources(db, personId)` (the footer's "your data comes from") lives here too.

### Requests, the pair rule, the seeker cap and scheduling (`src/requests.ts`)

The flow of `docs/IDEA.md` step 4: the seeker's request goes to the mentor, the mentor accepts with the slots that suit them, the
seeker approves one, and each gets the time and the meeting link in their own email.

```ts
await recordRequest(db, { seekerId, mentorId, message?, cited? });         // -> request id, or throws RequestRefused
await declineRequest(db, requestId);                                       // the mentor declines -> true, or false when nothing changed
await acceptRequest(db, requestId, slots, { now?, weekends? });            // the mentor: 1 to 6 slots -> true, or false when nothing changed
await seekerUpdates(db, seekerId, at = clock());                           // what the seeker may hear: accepted requests only
await scheduleRequest(db, { requestId, seekerId, when, now? });            // the seeker approves a slot
await seekerMeetingsInWindow(db, seekerId, at = clock());                  // scheduled in the last SEEKER_WINDOW_DAYS
```

- **Refusals** (`RequestRefused.reason`), checked in this order: `unknown_mentor`, `already_asked`, `opted_out`, `seeker_cap`,
  `at_cap`. The pair rule (Pablo, 12 Dec): a seeker may ask the same mentor again after `PAIR_WINDOW_DAYS = 30` days, whatever
  the earlier answer was; a request from this seeker to this mentor created in the last 30 days (`created_at` after
  `daysAgo(30)`: 29 days ago blocks, 30 or 31 do not) is `already_asked`, and it comes before `opted_out`, so a repeat ask inside
  the month always gets `already_asked`, whatever the mentor did since. `recordRequest` runs the pair check and the insert in one
  transaction that locks the seeker's rows (`SELECT ... FOR UPDATE`; a deadlock between two requests is retried), so two requests
  for the same pair at once cannot both pass. The seeker cap: `SEEKER_CAP = 10` scheduled meetings in any `SEEKER_WINDOW_DAYS = 14` days
  (`pool_request.scheduled_at` within the last 14 days). A request that is not scheduled (pending, declined, accepted but
  not scheduled) never counts. `at_cap` is the mentor's own cap (`mentorCaps`).
- **Accepting**: each slot goes through `checkSlot` (`src/booking.ts`): `checkSlot(when, { now?, weekends?, horizonDays? })`
  returns the Madrid ISO of the instant (as `proposeSlots` writes it) or throws `bad_time`, `time_in_past`, `too_far` (default
  14 days), `outside_window` (09:00 to 20:00 Madrid; weekends only with `POOL_CALL_WEEKENDS=1` or `weekends`) or `off_grid` (not on
  the half hour). `acceptRequest` throws `SlotError` (`code`: `no_slots`, `too_many_slots` for more than 6 distinct,
  `bad_slot` for any slot `checkSlot` refuses), stores the distinct slots in `pool_request.slots` (JSON, ascending) and logs
  `accepted`. The update is conditional on `status = 'sent'`, so a second answer returns `false` and changes nothing.
  `declineRequest` is the same for a decline (conditional on `status = 'sent'`, the `declined` event only when a row changed),
  so a late decline never overwrites an accept. `setRequestStatus` still exists for expiry.
- **What the seeker hears**: `seekerUpdates` returns only `accepted` rows as `{ requestId, mentorId, slots (future only,
  ascending), scheduledFor, cancelledBy }`, oldest answer first. A call cancelled from a mail link stays in the list with
  `cancelledBy` `'mentor'` or `'seeker'` (and `scheduledFor` kept) so the seeker learns of it; otherwise `cancelledBy` is `null`. A decline never reaches the seeker (`docs/IDEA.md`, Reglas: doble
  aceptación): sent, declined and expired rows are neither returned nor hinted at.
- **Scheduling**: `scheduleRequest` runs in one transaction (it locks the seeker's rows, so two at once cannot both pass the
  cap). A missing request, another seeker's and one that is not `accepted` all throw the same `ScheduleError('not_found')`, so a
  declined request is indistinguishable from a missing one. Then: mentor opted out, `unavailable`; the same slot again returns
  the existing result with `already: true`, another slot is `already_scheduled`; a `when` that is not among the stored slots
  (instants are compared) or is not in the future, `bad_slot`; the seeker at the cap, `seeker_cap`. Otherwise it stores
  `scheduled_for` (the stored slot string) and `scheduled_at` (the UTC instant of the approval), logs `meeting_scheduled`
  (ids only) and returns `{ requestId, mentorId, scheduledFor, already: false }`.
- **Columns** (`schema.sql` and the migration in `db.ts`): `pool_request.slots` TEXT, `scheduled_for` and `scheduled_at`
  VARCHAR(191), index `request_seeker (seeker_id, created_at)`. An existing database gets them when it is opened.

### Reminders, cancelling and the profile refresh (`src/reminders.ts`)

What the mail side (`caminos/src/outreach.ts`, `mail.ts`) asks of the pool. Nothing here sends a mail or holds a name, email or
phone; every send goes through `caminos/src/mail.ts` `sendMail` (allowlist, dry run by default). The pattern for each mail: list who
is due, check `personOptedOut` right before sending, **claim** the item (a conditional UPDATE that only one caller wins), send, never
retry a failed send in a loop. Times are full UTC ISO strings; `created_at` and `confirmed_at` are dates and are compared as dates.

```ts
INTRO_REMINDER_DAYS = 2; MEETING_REMINDER_HOURS = 24; REFRESH_MONTHS = 4; REFRESH_REASK_DAYS = 30;
await dueIntroReminders(db, at = clock());   // [{ requestId, mentorId, seekerId, subject, message }]
await claimIntroReminder(db, requestId);     // true for ONE caller, ever, per request
await dueMeetingReminders(db, at = clock()); // [{ requestId, mentorId, seekerId, scheduledFor }]
await claimMeetingReminder(db, requestId);
await cancelMeeting(db, requestId, side, at = clock()); // { cancelled, mentorId, seekerId, scheduledFor }
setOnMeetingCancelled(async (c) => { /* { requestId, mentorId, seekerId, scheduledFor, by } */ });
await dueRefreshes(db, at = clock());        // [{ personId }]
await claimRefresh(db, personId, at = clock());
await markRefreshed(db, personId, at = clock());
```

- **Intro reminder** (the mentor did not answer): status `sent`, created at least 2 days before `at` (dates), `intro_reminded_at` null,
  mentor not opted out. `subject` is the first non-blank line of the seeker's message (null without one). The claim also needs the
  request to be still `sent`, so a mentor who answered meanwhile gets no reminder. One per request, whatever happens after.
- **Meeting reminder**: accepted, `scheduled_for` set, not cancelled, `meeting_reminded_at` null, the call 0 to 24 h away, AND booked
  (`scheduled_at`) at least 24 h before the call, so a chat booked for tomorrow morning gets no "reminder" minutes after its booking mail.
  The claim refuses a cancelled call. The opt-out is not checked here (the seeker is a recipient too): check the recipient before sending.
- **Cancel**: only a scheduled, not yet cancelled, future call changes (the row is locked, so two cancels at once have one winner). It
  sets `cancelled_at` and `cancelled_by` and logs `meeting_cancelled { requestId, by }`; anything else returns `cancelled: false`
  (`mentorId` and `seekerId` empty for an unknown request). `POST /mentor/x/<token>` calls it, then the registered callback (`notifyMeetingCancelled`):
  an error there is logged as `[mentor] cancel_callback <code>` and never reaches the person. A cancelled call still counts
  in `seekerMeetingsInWindow` (the cap counts approvals; unchanged on purpose).
- **Refresh**: due for a mentor with `confirmed_at` set and not opted out, whose last confirmation (the later of `confirmed_at` and
  `refreshed_at`) is at least 4 calendar months before `at` (the day is clamped to the end of a shorter month), and who was not asked in
  the last 30 days (`refresh_asked_at` null, 30 days old or more, or older than the last confirmation). So an unanswered mail is asked
  again every month. `claimRefresh` re-checks that the mentor is due and updates only if `refresh_asked_at` and `refreshed_at` are
  still what it read, so one of two runs at once wins and a mentor who answered meanwhile is not asked. `markRefreshed` (the "still
  current" button, or saving the profile page) sets `refreshed_at`, restarts the 4 months and logs `profile_refreshed`; it does
  nothing for someone without a confirmed profile.
- **Columns** (`schema.sql` and the migration in `db.ts`, all VARCHAR(191)): `pool_request.intro_reminded_at`, `meeting_reminded_at`,
  `cancelled_at`, `cancelled_by`; `pool_mentor_profile.refreshed_at`, `refresh_asked_at`.

Pages are escaped everywhere, POST bodies are limited to 64 KB and validated, responses carry a nonce-based CSP and
`Referrer-Policy: no-referrer` (the token is in the URL). Nothing in a log holds a name, email or phone.

For the app (`src/appApi.ts`): `sharedDb()` (one connection pool on `DATABASE_URL`), `mentorsForApp()` (`poolMentors`
over it, cached 60 s and served stale while a new list is built in the background; a confirm or an opt-out from the pages
drops the cache; `warmMentors()` fills it at start), `appMentors(kit)` (what the app matches against: the pool without people who
opted out, or `kit` when the database is unreachable, the pool is empty or `POOL_DISABLED=1`) and `displayName(id)`: the kit's fictitious
first name for a kit person, the first name of a mentor who confirmed their own profile, otherwise `null` (people who
did not sign up appear only as counts).

## Rules this module enforces

- Real people data lives in the team's MySQL database and under `data/` (git-ignored): community
  exports `data/communities/`, saved Nova results `data/nova/`, the kit. Never in the repo. The pool
  keeps nothing it needs at runtime in files, because the deployed container loses its files on every
  deploy: the store, the Claude cache (`pool_cache`) and the opt-out secret (`pool_meta`) are tables.
- Claude gets titles, descriptions, dates, areas, degrees and company kinds. Never a name, email,
  phone or company name of a person.
- Merge two records only on a hard key: the same normalised email or phone, the same source key, or
  an explicit link column. Name plus university plus year is never enough. A row whose link column
  points at a person not in the store yet (the kit is missing) waits: it is counted as "link
  pending" and imported by a later ingest.
- Titles go to Claude without the employer: the pool removes the stage's own company from the title
  (also "... en Indra", "... at Indra"). A title or degree that looks like an email or phone is
  skipped by normalisation (counted as skipped).
- A mentor's confirmed answers are written as given: an empty help list or topic clears the old value.
- Opt-out is global: an HMAC of the normalised email (one secret: `POOL_SECRET`, or the one stored in `pool_meta`), checked at import
  (the row is skipped), at export (`optedOut`) and before any send. It survives deleting the person.
- Every source records its legal basis: `synthetic` (kit and mock files), `consent` (the mentor's
  own answers), `community_agreement` (an export under a data agreement), `legitimate_interest`
  (Nova, with the Art. 14 notice in the first email).

## Sources

- **Kit** (`src/sources/kit.ts`): `data/kit_hackathon_networking/json`. Synthetic, all 200.
- **Community exports** (`src/sources/table.ts`): any CSV or JSON array, described by a mapping file
  in `pool/mappings/<community>.json` (committed, no data): the file path under `data/`, the
  community (kind, name, provides mentors, seekers or both), the legal basis, and which column holds
  each field. Excel: save as CSV first.
- **Nova** (`src/sources/nova.ts`): JSON saved from Nova Recruiter MCP searches run in Claude Code
  (the MCP needs OAuth, so the app does not call it live). Provisional field names until someone
  checks the real shape.
- **Nova CSV** (`src/sources/novaCsv.ts`): `data/nova/nova_profiles.csv`, Nova Recruiter profiles exported to CSV (git-ignored; 1,000 rows on 12 Dec). Ingest reads it with the same legal basis (`legitimate_interest`) and the same internal shape as the JSON. The source key is `profile_id`; a profile that is also in a saved JSON search is imported once, from the CSV. Only `profile_id`, `full_name`, `location`, `experiences` and `educations` are read; every other column (links, salary, open-to flags, notes, blacklist, percentages, skills, languages, descriptions, headline) never reaches the store. `experiences` is `title @ company (YYYY-MM-YYYY-MM|YYYY-MM-present) location :: description`, entries joined by `; `; `educations` is `degree @ school (YYYY-MM-YYYY-MM)`, entries joined by `; `, either date may be empty. A row without `profile_id`, or with a repeated one, is skipped and counted. The CSV is add-or-update only: someone who leaves it stays in the store until opted out. `POOL_DATA_DIR` points the Nova readers at another data folder (default `data/` at the repo root).
- **Mock files** (`src/mock.ts`, `npm run mock`): seeded, writes synthetic exports into `data/`: a
  fictional university's alumni (part overlaid on kit people, part new people with only a current
  job, so level C), a fictional colegio list with no jobs (level C), a few complete mentors for the
  demo paths (iMAT to FDE, iMAT to consulting, aerospace to motorsport or defence), and an empty
  `team.csv` for the teammate who plays the accepting mentor. Emails use `example.com`.

## Commands

```bash
cd pool && npm install
npm run db:local  # a local MySQL 9 in Docker (port 3307), for development and tests
npm run mock     # synthetic community files into data/
npm run ingest   # import every source found, normalise (Claude only if ANTHROPIC_API_KEY is set)
npm run status   # counts by source, level and missing field, and booked calls (no names)
npm run build    # typecheck + tests (the DB tests need the local MySQL; without one they are skipped, with a notice)
npx tsx src/cli.ts calls             # booked calls due now: count and ids only, never a phone
npx tsx src/cli.ts mentors 10        # ids, cities and current jobs of the first exported mentors
npx tsx src/cli.ts link <personId>   # a mentor's page link (a secret)
npm run dev:mentor                   # the mentor pages alone, http://127.0.0.1:5174/mentor/<token>
npx tsx src/cli.ts optout <email>    # add an address to the opt-out list
```

Needs Node 22.13 or later. Environment (`.env.local`): `DATABASE_URL` (`mysql://user:pass@host:port/db`),
`ANTHROPIC_API_KEY`, `POOL_SECRET` (any long random string; without it one is generated once and kept in the
database, so everyone who shares the database shares it). For a local database:

```bash
npm run db:local                      # docker start pool-mysql, or create it (root / pool-local, port 3307)
docker exec pool-mysql mysql -uroot -ppool-local -e "CREATE DATABASE pool_dev"
DATABASE_URL=mysql://root:pool-local@127.0.0.1:3307/pool_dev npm run ingest
```

The tables are created on the first connection (`src/schema.sql`, MySQL dialect, `CREATE TABLE IF NOT EXISTS`);
later releases only add columns (`information_schema` check, `ALTER TABLE ... ADD COLUMN`), never drop. The tests
create a throw-away database per test file on `POOL_TEST_DATABASE_URL` (default
`mysql://root:pool-local@127.0.0.1:3307`) and drop it afterwards. Every function that touches the database is
async: `const db = await openDb(); ...; await db.close()`. Inside `tx(db, async (db) => ...)` use the `db` the
callback receives (a transaction is one connection).

## Where the data lives and how to share it

The pool's data is in the team's MySQL database on Railway (MySQL 9, project `nova-networking`), in tables
prefixed `pool_` so they never collide with a teammate's tables. Files under `data/` (git-ignored) are only
the inputs that `npm run ingest` reads on a laptop:

| Where | What |
|---|---|
| MySQL `pool_person`, `pool_source_record`, `pool_contact`, `pool_education`, `pool_stage`, `pool_community`, `pool_membership`, `pool_mentor_profile`, `pool_enrichment`, `pool_suppression`, `pool_request`, `pool_event` | The store: people, sources, jobs, degrees, communities, mentor answers, bookings, requests, opt-outs, events |
| MySQL `pool_cache` | Claude answers, so a second ingest costs nothing |
| MySQL `pool_meta` (`meta_key` 'secret') | The opt-out hashing secret when `POOL_SECRET` is not set |
| `data/communities/*.csv` | Community exports (today the synthetic files from `npm run mock`, plus `team.csv`) |
| `data/kit_hackathon_networking/` | The organisers' kit (unzip `resources/kit_hackathon_networking.zip`) |
| `data/nova/*.json` | Saved Nova Recruiter results |

There is nothing to send a teammate: sharing the pool means connecting to the same database with
`DATABASE_URL` (`railway variables --service MySQL`, after Mario adds you to the project; laptops use the
public TCP proxy, the deployed app the private `MYSQL_URL`). TLS is on for every host except `127.0.0.1` and
`localhost`; `POOL_DB_SSL=off|on|insecure` overrides it (`off` for Railway's private network, `insecure` for a
proxy whose certificate does not verify). Railway's MySQL image has a self-signed certificate, so `*.railway.internal` hosts
default to TLS without a certificate check; `POOL_DB_CA` (PEM text or a file path) verifies the chain against the server's CA
instead (the host name is not checked: the image's certificate names none). To fill the database, one person runs it from a laptop that has the
input files: unzip the kit into `data/`, then `cd pool && npm install && npm run mock && npm run ingest`. Ingest
is idempotent and person ids are hashes of the source keys, so running it again changes nothing. With an
`ANTHROPIC_API_KEY` the first ingest tags jobs and degrees (about 6 minutes, a few cents); the answers are cached
in `pool_cache`, so nobody pays twice. Each statement is a round trip: against the remote proxy an ingest of a few
hundred people takes minutes, not seconds.

Once Nova profiles are in the database it holds real people's data: share access only inside the team, for the
hackathon, and delete it after the event (`nova-data-rules`).

## Environment and keys

All in `.env.local` at the repo root (git-ignored; the CLI loads it):

- `ANTHROPIC_API_KEY`: normalisation (Haiku) and the level C conversation (Sonnet). Without it the
  pool works on raw values.
- `DATABASE_URL`: `mysql://user:pass@host:port/db`, the team's MySQL (Railway variables), or the local one.
  `POOL_DB_SSL`: `off`, `on` or `insecure` (no certificate check); default on except `127.0.0.1` and `localhost`
  (and `*.railway.internal` is not verified by default). `POOL_DB_CA`: the server's CA certificate, PEM text or a file path.
  A connection that does not open in 5 seconds fails, and the app falls back to the kit.
- `POOL_DISABLED=1`: the app ignores the pool and matches against the kit.
- `POOL_SECRET`: any long random string for opt-out hashing. Optional, and better left unset: without it one is
  generated once and stored in `pool_meta`, so every laptop and the deployed app that share the database share it.
  If set, it must be the same on Railway and on every laptop (a different value on one side makes `cli link`
  links 404 on the live app, and email opt-outs recorded on one side invisible to the other).
- `POOL_TEST_DATABASE_URL`: the MySQL server the tests use (no database name; default
  `mysql://root:pool-local@127.0.0.1:3307`).
- `PUBLIC_URL`: the address the app is served at (default `http://localhost:5173`); mentor and request links are built on it.
- Optional paths and clock: `KIT_DIR` (default `data/kit_hackathon_networking/json`), `POOL_NOW`
  (pins the clock for tests and rehearsals), `POOL_CALL_WEEKENDS=1` (weekend call slots, for the
  Sunday demo), `POOL_PORT` and `POOL_HOST` (the dev server), `POOL_DEBUG=1` (the mentor pages log the full error message).
- `FLUX_API_KEY`: Pablo's flux.ai key, available to the team if a feature needs it (ask Pablo for it
  privately). The pool does not use it, and profile data may not be sent to it without the team's
  agreement.

## Teammate file (`data/communities/team.csv`)

The teammate who plays the accepting mentor can give a full trajectory in the `trayectoria` column
(JSON array of stages, like the alumni file); with only a current job caminos cannot build a story
for a title or area origin. `area_actual` must be one of the 15 kit areas, spelled with accents
(for example `Industria y energía`), or the mentor is not matchable until normalisation fills it.

## Open with Miguel (caminos)

- Destinations stay on the kit's 15 broad areas, as caminos does (Pablo, 12 Dec: seekers without a
  clear interest need broad options). The pool still fills `sector` as extra data; caminos ignores it.
- caminos only shows a move when the area changes. A seeker who wants to stay in their field (inside
  "Industria y energía", e.g. aerospace to F1 or defence) or to go up in the same job gets no path
  today. That needs a change in caminos (Miguel's lane); the pool now tags `seniority` per stage so a
  promotion is visible in the data. Today the demo shows the iMAT paths (to FDE: Tecnología 3 of 5;
  to consulting: Derecho y consultoría 2 of 5; caminos `discover()` on the mock store, 12 Dec).
- `Mentor.source` lists `kit | nova | alumni`; colegios and companies come as `alumni` until it is
  widened.
- The seeker's degree should go through `normalizeEducation()` so "iMAT" meets "Ingeniería
  Matemática e Inteligencia Artificial".
