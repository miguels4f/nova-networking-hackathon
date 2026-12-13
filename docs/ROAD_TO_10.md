# Road to 10: what lifts the jury score from here

Proposal for the team. First written Sat 12 Dec 15:45, updated Sat 22:08 (the 15:45 version is in
git history). Not a decision: if the team adopts it, add a row to `docs/DECISIONS.md`. The product
stays as `docs/IDEA.md` describes it. This file is only about how to win with it. Jury criteria:
`docs/BRIEF.md` (MVP 50%, business 25%, pitch 25%).

## Status, Sat 22:08

Our estimate against the jury criteria: **about 7.5 of 10** (MVP 8, business 6.5, pitch 7), up
from 7 at 15:35. This is judgement, not a measurement.

**Done since 15:35: the demo loop works end to end on the live app.**
- The full flow runs: interview, routes from 1,000 Nova profiles plus the kit, mentors with
  reasons, a real intro email (ZeptoMail, `EMAIL_ALLOWLIST` only), the mentor accepts and offers
  times, the seeker approves one, the call inside Routes, then feedback, conclusions and the
  community.
- The seeker never sees a decline. That is our hook, and it is built.
- At 22:08, `/`, `/comunidad/`, `/comunidad/index.html?demo=1`, `/entrevista` and `/api/config`
  all answered in about 0.3 s.
- `docs/DEMO.md` has the exact lines tested on the live app, with timings.
- `docs/kickoff/ORGANISERS_TALK_2026-12-12.md` maps the 19:53 talk point by point. Of its 10
  points, 5 were already handled, 4 shipped the same evening, and 1 is a line for the market
  slide. That table is a slide as it stands.

## Rule from now: no new features

Only fixes on the demo path until the Sun 12:00 freeze. Features were still landing at 21:44 (voice
glow, reminders, the React community). `feat/jaas` (Jitsi as a Service) stays unmerged: the demo
skips the call ("fast-forward to after the chat").

## What keeps us from 9, and the fix for each

Ranked by how much each lifts the score.

### 1. The key moment is simulated
Lifts: live demo, story.
- Today's demo runs in demo mode: the presenter panel clicks "Simulate the mentor's yes".
- The real path exists: a real email reaches an allowlisted mentor, who accepts on their phone. The
  jury wants it live. **Use the real yes for the climax**, from someone outside the team if
  possible (a Nova staff member or an event mentor, with their consent; not a juror, which can look
  like gaming the jury), otherwise a teammate. Keep the simulated yes as the fallback.
- The `docs/DEMO.md` checklist applies: rehearse with a different mentor, and never send the stage
  mentor a rehearsal request.

### 2. The hero and the payer do not match
Lifts: business (problem and user, who pays).
- The hero is an aeronautical engineer at Indra moving to FDE. The payer is universities. Someone on
  the jury will ask "why does a university pay for him?"
- Fix it in one line: universities pay for students **and alumni**, and he is an alumnus. Or demo a
  Comillas student, which Javi's React demo already is.

### 3. Three front doors
Lifts: live demo, and jurors trying it themselves.
- `/` redirects to Javi's React demo (Founders/Comillas) at `/comunidad/`.
- The Routes agent flow is at `/comunidad/index.html` (`?demo=1` adds the presenter panel).
- The React seeker web is at `/entrevista`.
- **Pick one** for the pitch, the repo link and the QR code for jurors, and point `/` at it.

### 4. No traction yet
Lifts: business, pitch. Ramon asked for it at the kickoff: traction by Sunday scores better
(`docs/BRIEF.md`).
- Saturday's window closed at 22:00. Sunday 09:00-13:00 is what is left.
- Other teams run the real interview on the live app. Report it as k of N in the pitch, for example
  "since Sun 09:00: N seekers, M routes shown, K requests". Small honest numbers beat no numbers.
- [pending] Check whether a mentor can sign up without first receiving a request. If not, only
  seekers count.

### 5. No numbers for what Claude does
Lifts: technical depth, good use of Claude.
- `docs/EVAL.md` is still an empty template.
- `docs/DEMO.md` already has one measurement: the demo mentor came first in 45 of 45 wordings on
  the team database (12 Dec). Move it to `docs/EVAL.md` with its method.
- If there is time: "N of N reasons cite a profile field", and the ranking check from IDEA.md
  ("Cómo elegimos al mentor"): the team ranks the mentors for 20 seekers by hand, reported as "top 3
  agree in k of 20".

### 6. Business is still the weakest part
Lifts: who pays.
- No price, no buyer signal and no slides yet.
- A buyer signal: anyone on the team who knows someone at a university careers or alumni office
  (Comillas is the obvious one) sends one line with a price: "X EUR per student a year, a pilot
  with one degree. Would you try it?" Any reply by Sunday is a quote for the slide.
- Evidence that the category sells: PeopleGrove reports 500+ institutions (Dec 2025 release; 600+
  on its homepage), checked Fri 11 Dec. Category: `docs/research/prior-art.md`.
- [pending] A public price anchor before setting X.

### 7. The pitch
- Open with Nova's own data: "74 Comillas alumni work as FDE or AI/ML engineer in Spain today, at
  least 2 from iMAT (Nova Recruiter MCP search #3639). No first-year student knows." It also ties
  the opener to the university payer.
- Use the organisers' talk table as the "we listened" slide.
- Have the answer to "isn't this Boardy?" ready: Boardy connects people inside its own network who
  signed up. We find who made your exact path from real Nova trajectories and your university's
  alumni, even before they are on the platform, and the university pays.
- A QR code on the last slide so a juror can try it during Q&A, once item 3 is settled. Text input
  by default: voice in a noisy room is a risk.
- Slides (up to 5), the 1-minute backup video and two timed run-throughs: see the timeline.

## Timeline, Sunday 13 Dec

| When | What |
|---|---|
| 09:00-12:00 | Traction in the venue; the EVAL.md line; rehearse the real yes with the stage mentor's flow (not their address); fixes on the demo path only |
| 12:00 | Feature freeze |
| 12:00-14:00 | Slides, the backup video, two timed run-throughs under 5 minutes |
| 15:30 | Submission and demos |
