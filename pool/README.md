# pool: the mentor pool (databases and mentor completion)

Owner: Pablo (Drakit0). Framework-free TypeScript, like `caminos/`. The app imports `pool/src/index.ts`.

## What it does

Every source of mentors (the organisers' kit, Nova Recruiter results, a university alumni export, a
colegio de ingenieros list, a mentor's own answers) lands in one local SQLite store with its
provenance. The pool normalises it so matching is cheap, says per person what is missing, completes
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
contract" in `caminos/README.md`). Until caminos is on `main`, `src/contract.ts` holds a copy of
those types; when it lands, that file becomes a re-export. Mapping:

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
  `dueCalls` only returns a phone with source `mentor`. The booking's `source_record.raw` holds no
  phone. It goes on the
  `enrichment` row as `scheduled_for` and `booked_at`; the status stays `open`. Events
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
- **After the call**: the same path as before: `finishEnrichment`, the mentor confirms the card with
  `confirmEnrichment`, and the person moves from C to B or ready.
- Phones never reach Claude: `enrich.ts` payloads hold no contacts, `redactContact` runs on every
  mentor message, and `assertNoContact` checks every request.

`npx tsx src/cli.ts calls` prints the number of due calls and their ids (no phones); `status` adds
"calls booked: N, due now: M". `POOL_NOW` pins the clock: a date (midnight UTC) or a full ISO time.

## Rules this module enforces

- Real data stays in `data/` (git-ignored): the store `data/pool/pool.sqlite`, community exports
  `data/communities/`, saved Nova results `data/nova/`, the Claude cache `data/cache/pool/`.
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
- Opt-out is global: an HMAC of the normalised email (one secret, `POOL_SECRET`), checked at import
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
- **Mock files** (`src/mock.ts`, `npm run mock`): seeded, writes synthetic exports into `data/`: a
  fictional university's alumni (part overlaid on kit people, part new people with only a current
  job, so level C), a fictional colegio list with no jobs (level C), a few complete mentors for the
  demo paths (iMAT to FDE, iMAT to consulting, aerospace to motorsport or defence), and an empty
  `team.csv` for the teammate who plays the accepting mentor. Emails use `example.com`.

## Commands

```bash
cd pool && npm install
npm run mock     # synthetic community files into data/
npm run ingest   # import every source found, normalise (Claude only if ANTHROPIC_API_KEY is set)
npm run status   # counts by source, level and missing field, and booked calls (no names)
npm run build    # typecheck + tests (no API key needed)
npx tsx src/cli.ts calls             # booked calls due now: count and ids only, never a phone
npx tsx src/cli.ts mentors 10        # ids, cities and current jobs of the first exported mentors
npx tsx src/cli.ts optout <email>    # add an address to the opt-out list
```

Needs Node 22.13 or later (`node:sqlite`). Environment (`.env.local`): `ANTHROPIC_API_KEY`,
`POOL_SECRET` (any long random string; without it a local one is created in `data/pool/`).

## Where the data lives and how to share it

Everything the pool reads or writes is under `data/` at the repo root, which git ignores:

| Path | What |
|---|---|
| `data/pool/pool.sqlite` | The store: people, sources, jobs, degrees, communities, mentor answers, bookings, requests, opt-outs, events |
| `data/pool/secret` | The opt-out hashing secret, created on first use when `POOL_SECRET` is not set |
| `data/communities/*.csv` | Community exports (today the synthetic files from `npm run mock`, plus `team.csv`) |
| `data/kit_hackathon_networking/` | The organisers' kit (unzip `resources/kit_hackathon_networking.zip`) |
| `data/nova/*.json` | Saved Nova Recruiter results (none yet) |
| `data/cache/pool/` | Claude answers, so a second ingest costs nothing |

Today the store holds only synthetic people (the kit and the mock files). To give a teammate the
same pool:

- **Rebuild it** (preferred, nothing leaves your laptop): pull the branch, unzip the kit into
  `data/`, then `cd pool && npm install && npm run mock && npm run ingest`. The mock is seeded and
  person ids are hashes of the source keys, so everyone gets the same people. With an
  `ANTHROPIC_API_KEY` the first ingest tags jobs and degrees (about 6 minutes, a few cents).
- **Or copy two things**: `data/pool/pool.sqlite` and `data/cache/pool/` into the same places on
  their laptop, and use the same `POOL_SECRET` (or copy `data/pool/secret`) so opt-outs still match.
  Send them privately (USB, a direct message), never through git.

Once Nova profiles are in the store it holds real people's data: share it only inside the team, for
the hackathon, and delete local copies after the event (`nova-data-rules`).

## Environment and keys

All in `.env.local` at the repo root (git-ignored; the CLI loads it):

- `ANTHROPIC_API_KEY`: normalisation (Haiku) and the level C conversation (Sonnet). Without it the
  pool works on raw values.
- `POOL_SECRET`: any long random string for opt-out hashing; the same value on every laptop that
  shares a store.
- Optional paths and clock: `POOL_DB` (the store, default `data/pool/pool.sqlite`), `POOL_CACHE`
  (default `data/cache/pool/`), `KIT_DIR` (default `data/kit_hackathon_networking/json`), `POOL_NOW`
  (pins the clock for tests and rehearsals), `POOL_CALL_WEEKENDS=1` (weekend call slots, for the
  Sunday demo).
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
