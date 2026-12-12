# Road to 10: what lifts the jury score from here

Proposal, Sat 12 Dec, about 15:45. Not a decision: if the team adopts it, add a row to
`docs/DECISIONS.md`. The product stays as `docs/IDEA.md` describes it. This file is only about how
to win with it. Jury criteria: `docs/BRIEF.md` (MVP 50%, business 25%, pitch 25%).

## Where we stand (snapshot, Sat 15:35)

Our estimate against the jury criteria: about 7 of 10, up from 6.5 for IDEA.md on paper at noon.
This is judgement, not a measurement. The build moved fast. The risk now is four pieces built in
parallel and no end-to-end path yet.

| IDEA.md part | State | Where |
|---|---|---|
| 1. Entry and interview | Built: voice (ElevenLabs + Claude), memory across sessions, work personality, Google sign-in with demo mode. Live at https://caminos-production.up.railway.app | `main` |
| 2. Paths and mentor match | Built on kit data. Destinations are sectors, and "FDE" needs the Nova pool's job titles (`caminos/README.md`), so the iMAT-to-FDE hero does not run on `main` yet | `main` |
| 3. Connections | Partly built: requests with caps and opt-out, booking, onboarding, signed mentor pages. No email provider chosen yet | `data/communities-mentor-onboarding` |
| 4. Community | Built as a separate app (circles, paired-iPhone demo) | `feat/comunidad` |
| 5. Metrics | Not started | |

The IDEA.md change "the seeker writes nothing, the agent drafts the email" is on
`data/communities-mentor-onboarding`, not on `main`. Until it is merged, anyone building from `main`
builds the older version.

## The demo loop: one owner, running by Sat 20:00

The seeker signs in and does the interview, sees FDE paths from Nova data and picks a mentor. The
request goes out, the mentor opens the link on a second phone and accepts, and the seeker's screen
shows the accept. All of it on Railway by **Sat 20:00**. Until then, no new features.

## The moves, ranked by how much they lift the score

More features will not get us to 10. Proof that it works with real people and real data will, plus
one moment on stage the jury remembers.

### 1. Real traction from the building
Lifts: business, pitch, "works live".
- Ramon asked for exactly this at the kickoff: test with other teams, and traction by Sunday scores
  better (`docs/BRIEF.md`).
- Once the loop runs on Railway, one of us works the venue with a QR code until 22:00, and again on
  Sunday 09:00-14:00. Participants who changed careers sign up as mentors; students do the
  interview and send requests.
- In the pitch we report it as k of N, for example "since Sat 20:00: 23 seekers, 14 mentors,
  9 requests, 6 accepted". Small honest numbers beat no numbers.

### 2. A real accept on stage from someone outside the team
Lifts: live demo, story.
- Sunday morning, onboard a Nova staff member or an event mentor as a mentor, with their consent.
  On stage the request reaches their phone and they tap accept in front of the jury.
- A teammate on the second phone is the fallback.
- Not a juror: memorable, but it can look like gaming the jury.

### 3. Open with Nova's own data
Lifts: real use of data. Two Nova people sit on the jury and know their data.
- The hook: "74 Comillas alumni work as FDE or AI/ML engineer in Spain today, at least 2 from
  iMAT (Nova Recruiter MCP search #3639). No first-year student knows."
- For that, the hero has to run on saved Nova results through the pool. That is the dependency
  `caminos/README.md` names.

### 4. Numbers for what Claude does
Lifts: technical depth, good use of Claude.
- Run the check IDEA.md already specifies ("Cómo elegimos al mentor"): the team ranks the mentors for
  20 seekers by hand and we compare with the agent, reported as "top 3 agree in k of 20".
- Add "N of N reasons cite a profile field; uncited reasons dropped: M".
- One person, about 2 hours on Sunday morning. Results and method go in `docs/EVAL.md`. Without
  these numbers, our use of Claude looks like every other team's.

### 5. A buyer signal
Lifts: "who pays", our weakest 25% (universities, no price, no evidence yet).
- Today: anyone on the team who knows someone at a university careers or alumni office (Comillas is
  the obvious one) sends one line with a price: "X EUR per student a year, a pilot with one degree.
  Would you try it?" Any reply by Sunday is a quote for the slide.
- Next to it, evidence that the category sells: PeopleGrove reports 500+ institutions (Dec 2025
  release; 600+ on its homepage), checked Fri 11 Dec. Category: `docs/research/prior-art.md`.
- [pending] Find a public price anchor before setting X.

### 6. Jurors try it during Q&A
Lifts: "works live" beyond the script.
- A QR code on the last slide. A juror types their own jump and sees real paths on their phone.
- Text input by default: voice in a noisy room is a risk.
- Only if the Railway deploy is stable at the Sun 12:00 freeze.

### 7. One person, one loop, no feature tour
- Five beats: the hook number (74), a 20-second interview, paths with cited reasons, the request,
  the live accept, then traction and who pays.
- Have the answer to "isn't this Boardy?" ready: Boardy connects people inside its own network who
  signed up. We find who made your exact path from real Nova trajectories and your university's
  alumni, even before they are on the platform, and the university pays.
- Rehearse twice with a timer. Record the required 1-minute backup video Sun 12:00-13:00.

## Not now (next-steps slide)
- The level C AI call to mentors.
- The chat-only UI rework (`claude/project-thread-8fag76`).
- Integrating the community app into caminos. In the pitch it gets 30 seconds as a second-device
  prototype.
- A metrics dashboard.

## Timeline

| When | What |
|---|---|
| Sat now to 20:00 | The loop end to end on Railway (one owner); the buyer message goes out |
| Sat 20:00-22:00 | Traction in the venue (closes 22:00) |
| Sun 09:00-12:00 | Traction, the ranking check, onboard the stage mentor, fixes |
| Sun 12:00 | Feature freeze |
| Sun 12:00-14:00 | Backup video, slides, two timed rehearsals |
| Sun 15:30 | Submission and demos |
