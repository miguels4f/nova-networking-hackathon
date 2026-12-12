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
- [ ] For the call screens of the React web (`/charla/...`): create the pool request first, `cd pool && npx tsx src/cli.ts request <demo seeker id> <mentor id>` (prints the mentor's accept link). The chat's «Pedirle una charla» saves the request on the seeker's record only, not in the pool
