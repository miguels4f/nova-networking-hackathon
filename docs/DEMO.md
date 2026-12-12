# Demo script (5 min, then 3 min Q&A) - fill with the `hackathon-demo` skill

Format (organisers' deck): build stops and we submit Sun 15:30 on BuilderBase (repo link, up to 5
slides: problem, user, product, business, next steps; a 1-minute backup video). Demos from 15:30, 5
minutes for presentation and live demo together, then 3 minutes of questions. The jury wants a
live demo, not the video, and on time.

| Time | What we say | What we show |
|---|---|---|
| 0:00-0:45 | Problem and user, with one quote and one number from the data (`docs/ANALYSIS.md`) | Slide 1-2 |
| 0:45-3:15 | Live flow | The product |
| 3:15-4:00 | How it works: Claude, the data, Nova Recruiter | Slide 3 |
| 4:00-4:40 | Business: who pays, why now | Slide 4 |
| 4:40-5:00 | Next steps and team | Slide 5 |

Fallback video (1 min): (path)
Happy-path inputs:

## Checklist
- [ ] Warm cache for the rehearsed inputs
- [ ] No real names from Nova Recruiter on the projector
- [ ] Backup video recorded and on the laptop
- [ ] Three timed run-throughs under 5 minutes
- [ ] Laptop charged; resolution and font size checked on the projector
- [ ] Before the demo, sign in to meet.jit.si in the demo Chrome (Mario as moderator): meet.jit.si does not start a call until a moderator has signed in
- [ ] For the call screens of the React web (`/charla/...`): create the pool request first, `cd pool && npx tsx src/cli.ts request <demo seeker id> <mentor id>` (prints the mentor's accept link). Since 12 Dec 20:35 the community Routes tab (/comunidad/) sends real requests through the pool and emails the mentor (anyone on `EMAIL_ALLOWLIST`)
- [ ] The outside demo mentor is on `EMAIL_ALLOWLIST` on Railway: never send them a rehearsal request. It emails them for real, and a mentor who has not confirmed their profile takes one open request at a time, so one unanswered rehearsal hides them from the list. Rehearse with any other mentor (their mail is a dry run)
- [ ] The demo seeker says their job as a consultant ("I'm an industrial engineer working as a consultant at Indra, and I want to be the CEO of a startup"), signs in with Google (the intro card shows their name and photo) and picks the Tecnología route: the demo mentor's consulting stage is what matches (first in 45 of 45 wordings on the team database, 12 Dec)
