# Demo script (5 min, then 3 min Q&A) - fill with the `hackathon-demo` skill

Format (organisers' deck): build stops and we submit Sun 15:30 on BuilderBase (repo link, up to 5
slides: problem, user, product, business, next steps; a 1-minute backup video). Demos from 15:30, 5
minutes for presentation and live demo together, then 3 minutes of questions. The jury wants a
live demo, not the video, and on time.

Full run-of-show, trailer, deck, spoken script and Q&A: `docs/PITCH.md`. Timings below match it.

| Time | What we say | What we show |
|---|---|---|
| 0:00-0:30 | Trailer (a person talks to their "future self") | Trailer video |
| 0:30-0:50 | Problem and user, with one number from the data (`docs/ANALYSIS.md`) | Slide 1-2 |
| 0:50-3:00 | Live flow (steps 1-9 below, call skipped) | The product |
| 3:00-3:30 | Community: the mentor sees how it went (depends on the feature built on 12 Dec night) | The community, mentor view |
| 3:30-3:55 | How it works: Claude, the data, Nova Recruiter | Slide 3 |
| 3:55-4:35 | Business: who pays, why now | Slide 4 |
| 4:35-5:00 | Next steps and team | Slide 5 |

Fallback video (1 min): (path)
Happy-path inputs: the persona and lines below (Miguel's own career, shared by him for the demo).

## Live flow (0:45-3:15): an aeronautical engineer who wants to become a Forward Deployed Engineer

Status 12 Dec, 21:30: **this is the persona we demo** (Miguel's choice, for now). It runs in demo mode:
sign in with **Skip sign-in (demo)**, never Google. In demo mode the request goes to no mentor and no
inbox; a "Simulate the mentor's yes" card stands in for the mentor, so steps 6-7 work with any mentor
and nobody real is contacted. The consultant persona with the outside demo mentor (checklist) is the
alternative, only if the team switches back.

Run on the live app with these exact inputs on 12 Dec (demo account, real Claude, mentors from the
pool): the interview closed after the 4th answer, Tecnología came first (20 people), the mentor list
had 5 aero/engineering-to-AI paths, one ending in Forward Deployed Engineer, and the journey reached
the community. Timings below are what the app took; the talking is on top.

Setup: Chrome on https://caminos-production.up.railway.app/comunidad/index.html?demo=1 (since the merge of Javi's React community, `/comunidad/?demo=1` shows his Founders/Comillas demo instead), window wider than
1000 px, **Skip sign-in (demo)**. `?demo=1` adds the presenter panel on the right of the phone: one
button per step below (it starts a new demo user, says the four lines, opens the mentors, asks,
simulates the mentor's yes, approves, marks the chat done, gives feedback, joins) and buttons to jump
between screens. Steps light up only when they apply, and the panel never acts on a Google account.
Speak with the mic (natural voice); if the room is noisy or the voice fails, type the same lines.

| # | Presenter says (voice or typed) | The app | Wait |
|---|---|---|---|
| 1 | "I'm an aeronautical engineer in Madrid. I studied aeronautical engineering, then did aerodynamic and structural analysis at Volkswagen Motorsport, two years at Airbus, and now two years at Indra." | The agent reflects and asks what made them want to change | ~3 s |
| 2 | "It has become repetitive. I miss people: convincing, negotiating, and a new intellectual challenge every day. I want to move into AI, in a technical role close to clients, like a Forward Deployed Engineer." | Reflects, asks about worries or limits | ~3 s |
| 3 | "My worry is that my profile looks too niche outside aerospace. I'll stay in Madrid, I can study in the evenings, and I'd like to keep a similar salary." | Asks for the question for a mentor | ~3 s |
| 4 | "If I could ask someone who made that move: how did you land your first AI job with clients coming from engineering, and what did you learn first?" | Wraps up and shows the routes (Tecnología first) | ~5 s |
| 5 | Tap **Tecnología** | Five people who started in engineering and now work in AI, with the reasons they fit ("started where you are, in aeronautics"; "based in Madrid") | ready (ranked in the background while you talk over the routes) |
| 6 | Tap the **Forward Deployed Engineer** path (or the first one), keep the question, **Request intro** | The intro the agent writes, then the "Demo mode" card with **Simulate the mentor's yes** | ~3 s |
| 7 | **Simulate the mentor's yes**, then approve one of the three times | "Your chat is booked for …" ("Demo mode: no email is sent.") | instant |
| 8 | Say: "fast-forward to after the chat". Tap **I had the chat**, answer once: "It went great. She told me to start with Python and LLM APIs, build two small AI workflows for real problems, and use my engineering background as my selling point." Then **Done** | Conclusions card: match, advice, next steps, a draft post | ~15 s for the analysis: say what it does (reads the chat and the feedback, rates the mentor for the next seekers) |
| 9 | **Join the Forward Deployed Engineer community** → **Join** | The app unlocks; Home shows the community with the first post | ~1 s |

What not to do on stage: don't type the question to the agent as a question ("How did you…?"
alone): say "If I could ask someone who made that move: …", or the agent answers it instead of
saving it. Don't mention what you studied only as a job title: say "I studied …". Each line
carries two or three of the nine things the agent needs, which is why it closes after four.

Rules that keep it short (in the code): the agent closes as soon as it has the nine profile fields,
and never after more than 8 answers; the feedback chat closes after three answers or on **Done**.

## Checklist
- [ ] Warm cache for the rehearsed inputs
- [ ] No real names from Nova Recruiter on the projector
- [ ] Backup video recorded and on the laptop
- [ ] Three timed run-throughs under 5 minutes
- [ ] Laptop charged; resolution and font size checked on the projector
- [ ] Before the demo, sign in to meet.jit.si in the demo Chrome (Mario as moderator): meet.jit.si does not start a call until a moderator has signed in
- [ ] For the call screens of the React web (`/charla/...`): create the pool request first, `cd pool && npx tsx src/cli.ts request <demo seeker id> <mentor id>` (prints the mentor's accept link). Since 12 Dec 20:35 the community Routes tab (/comunidad/) sends real requests through the pool and emails the mentor (anyone on `EMAIL_ALLOWLIST`)
- [ ] The outside demo mentor is on `EMAIL_ALLOWLIST` on Railway: never send them a rehearsal request. It emails them for real, and a mentor who has not confirmed their profile takes one open request at a time, so one unanswered rehearsal hides them from the list. Rehearse with any other mentor (their mail is a dry run)
- [ ] Only if the team switches back to the consultant persona: the demo seeker says their job as a consultant ("I'm an industrial engineer working as a consultant at Indra, and I want to be the CEO of a startup"), signs in with Google (the intro card shows their name and photo) and picks the Tecnología route: the demo mentor's consulting stage is what matches (first in 45 of 45 wordings on the team database, 12 Dec)
- [ ] Voice agent updated after the last prompt change (`railway run --service caminos -- npm --prefix caminos run voice:setup`)
- [ ] Mentor names: pool mentors from Nova show as "your mentor" or a neutral label, never a real name; check the mentor list on the projector before the demo
