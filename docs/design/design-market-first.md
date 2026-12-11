# Vouch: slots-first career-change introductions

## 1. Name and pitch
**Vouch.** A career changer gets a vouched introduction to someone who made their exact jump, into a slot that person chose to open. Employers pay to keep those doors open, because referred candidates are about 13x more likely to be hired and 95% of Nova clients' hires never come from published jobs (kickoff, 07:20).

The supply side's time is the scarce inventory. So the product is a slot exchange with a vouch step, not a matcher.

## 2. User and moment
**R047, Amparo T.**, 45-54, Madrid, head of compliance at a clinical research company. She wants to move to tech or AI compliance.

- Pain, in her words (`interviews.json`): "With someone who made exactly that jump, no... I would not know who to ask." She also says: "If the message sounds like a template, I will not send it."
- Her payer quote: "It would make sense for a tech company looking for profiles like mine to pay, or a professional association."
- The moment: it is Sunday night and she has the CV, but nobody she dares ask. Her only weak tie in the data is R006 (met at an event in 2020, closeness medium, trust "Quizá").

Data warning from my own check of `twins.json`:
- Her four area-level twins (R023, R151, R153, R173) resemble her poorly. R151 is a 25-34 KYC analyst who went into sales. R023 is a CTO.
- The same happens for R026, where the "twin" R166 is a municipal clerk.
- So area-level "twins" are close to keyword matching. The matcher must read the dated stages in `historial_laboral.json`.
- Where the kit has no real twin, the product says so. That is where Nova Recruiter earns its place.

## 3. Core loop

**Changer side (6 steps)**
1. She describes the jump in her own words. Claude shows a "trajectory card" built from her dated stages, with a visible "what I don't know" list. She edits it.
2. She sees 3 doors: people who made the same jump. Each shows a resemblance score, what matches, what does NOT match (age band, role, city), the tie path, and "1 of 2 slots left this month". Current-employer colleagues are filtered out.
3. She writes her own ask, with a cap of 3 asks in flight. Claude critiques the draft against P25 and never writes a replacement paragraph.
4. The ask goes first to the bridge (R006 or similar), who adds one line of their own. Then it goes to the door as a one-screen card.
5. The door accepts into a slot, or clicks "not this month". A booked call follows.
6. After the call she pastes her own notes. Claude returns profile gaps and "who to ask next". When she lands a job, one tap makes her a door (see section 8).

**Door and bridge side**
- The door sets slots per month (default 2) and what they want back, from a menu: nothing, a language exchange (R181), candidates or SME doors (R170), or hiring referrals.
- Their queue is capped at 2x their slots. Cards show who is asking (verified fields only), the one concrete output requested, and the tie path.
- Decline is one click and carries no obligation to reply.
- The bridge sees the card and writes one vouch line in their own words. Claude offers nothing for that line (R170: it has to be "someone I really know who vouches").
- Both get an outcome note ("she got an interview"). Vouches that lead to held calls earn door credit, which raises the bridge's own queue priority.

## 4. Screens (4)
1. **My jump.** Free-text box, trajectory card with an editable "unknown" list, and a discretion toggle (hide my employer's sector and colleagues).
2. **Doors.** 3 cards, each with a source badge (Kit or Nova Recruiter), a resemblance chip, matches and mismatches, a tie-path strip, a slot meter, and evidence chips (field-level, hover shows the value). A compose pane sits beside the cards, with the streaming critique and 4 live rubric chips: ask in first line, shared tie named, proof I read their work, not a pitch.
3. **Door queue.** The second window in the demo, with the card, slot meter, give-back menu, vouch box, and accept or "not this month".
4. **Open Doors (sponsor).** For employer and Nova. It shows doors opened, calls held, and consented candidates by jump type, plus the price card. Candidates are anonymised until they accept.

## 5. Data
**Kit tables and fields**
- `respuestas`: ciudad, edad_rango, rol_actual, p01, p10, p11, p18, p22, p22_tema_mentoria, p23, p24, p25, p26.
- `historial_laboral`: puesto, area, inicio, fin, actual, ciudad (788 stages).
- `relaciones`: cercania, confianza_para_pedir_ayuda, ultimo_contacto, tipo_relacion (415 ties).
- `empresas`: for the current-employer filter.
- Derived: `jumps.json` (93 of 93 mapped) and `twins.json`.

**Slot supply is read from P24.** Only 34 of 200 receive more than 20 messages a month; 94 receive 1-5.

**What the kit proves**
- The mechanism works end to end: path, slots, vouch, cited card.
- Supply exists: 200 of 200 offer mentoring, 109 offer intros.
- The gap is real: 21 of 30 area-changers have an exact-area twin, but only 2 of 30 start a path with someone they would dare ask.

**What Nova Recruiter adds**
- Role-level twins at scale (lawyer to AI-governance, 45+, Spain), which the kit cannot supply.
- Real career histories to resemble-match against.
- It is also the demo's honesty line: "the kit has no real twin for her, Recruiter does".
- Build rule: Recruiter results are pre-fetched via Claude Code Fri night into `data/fixtures/recruiter_twins.json` and badged "Nova Recruiter (staging, pre-fetched)". The live web OAuth connector is a stretch goal, not a dependency.

## 6. Claude per step

| Step | Model | Mode | How it avoids the named failures |
|---|---|---|---|
| Trajectory card (user, plus offline for all 200) | claude-sonnet-5-5 | Structured JSON, no streaming | Every field has a `cite {table,id,field}` and a required `unknown[]`. |
| Resemblance rerank | claude-sonnet-5-5 | Structured JSON | Code first filters and orders the top 8 (area, stage order, dates, city, age band, ties). Claude scores 0-3 with `matches[]` and `mismatches[]`. Code rejects any cite that does not exist or does not match the value. This is not keyword matching. |
| Ask critique | claude-opus-5-5 | Streaming | It is correctness-critical and the visible wow moment. The system prompt says: critique only, quote the user's own lines, ask one question per weakness, offer at most a "fact chip" from the door's record. It may not write a replacement sentence. Tested on 6 sample drafts. |
| Live rubric chips | claude-haiku-5-5 | Structured, debounced | Fast boolean checks against P25. |
| Door card | claude-sonnet-5-5 | Structured | Each line has a cite; code strips uncited lines. Claude writes nothing for the bridge's vouch line. |
| After-call gaps | claude-sonnet-5-5 | Structured | Built only from the user's own notes. |

Discretion is code, not prompt: the employer filter runs before any model call. The Open Doors dashboard uses no Claude.

## 7. Demo (5 min)
- **0:00-0:40, problem.** Number 1 below, plus the quote from R047.
- **0:40-1:30, step 1.** R047's trajectory card appears, and we edit one wrong line live.
- **1:30-2:30, step 2.** Three doors appear. The best has a mismatch chip: "age band differs". We show a Nova Recruiter door that closes the role-level gap.
- **2:30-3:30, wow.** Split screen, two browsers. Left: she types her ask. Claude critiques it; we click "write it for me" and Claude declines and asks questions. She rewrites it and sends it. Right: the bridge's window lights up, types one vouch line, and forwards. The door's window shows "1 of 2 slots left", and the door clicks accept. A call is booked. The wow is both sides of one ask happening live, with every claim traceable.
- **3:30-4:30, business.** Switch to the Open Doors tab. The counters tick: 1 ask, 1 vouch, 1 call. Then the price and who pays.
- **4:30-5:00, traction.** "N asks from other teams since Saturday evening", the ask, and next steps.

**Three numbers on slides**
1. **21 of 30 vs 2 of 30.** Of the 30 who want a different area, 21 have an exact-area twin within the 200, but only 2 would dare ask (`CAREER_CHANGE.md` section 3; base 30 of 93).
2. **76 of 159.** Of the 159 who explain what they do with AI-looking messages, 76 delete them unread (P21b).
3. **13x, and 32 of 200 hiring.** Referred candidates are about 13x more likely to be hired (Nova, kickoff 07:20; no base given). 32 of 200 are hiring now or within 6 months (P23; 20 now, 12 later).

## 8. Business
**Who pays.** Employers, through **Open Doors**. These are my price hypotheses, not dataset facts.
- A hiring team lists up to 8 employees as open doors, in a quota they control. It pays EUR 390 a month.
- It gets a consented, opt-in view of changers who held calls with its people.
- It is cheaper than an agency fee (assumed 15-25% of salary, unsourced).
- Candidates are anonymised until they accept. The employer never sees request texts, which meets R051's "no steering" and R026's "never tell my employer".

**Nova.**
- Nova's business is headhunting and Recruiter. "Trajectory search plus a warm path" is a sourcing mode keyword filters miss (R058's complaint).
- Nova gets a consented candidate pool, a feeder for Recruiter, and a member benefit.
- Proposed split: Recruiter clients get a "Bridge" tab, and Nova takes a revenue share.

**Changers.** Free for 1 ask in flight. "Search Pass" is EUR 9 a month, pausable.
- Base: 34 of 93 would pay. 19 of those pay up to EUR 10, and 10 more only if their company pays.
- This is the funnel, not the revenue.

**Associations.** Professional and alumni bodies (R047's suggestion; alumni was R026's top channel) could pay per member.

**Why now.**
- AI made outreach free. 91 of 200 get AI-looking messages often.
- Trust is now the scarce input (Ramon).
- Recruiter's 800M profiles make role-level twin search possible.

**First 100 users, Madrid, jumps into tech.**
- 15 of the 93 changers want to move into tech (7 of them in Madrid). With n=15, count cases, not percentages.
- Target 40 doors and 60 changers.
- Sources: the hackathon room (other teams as doors and changers on Saturday), Nova staff and community, 5-10 recruiter-type doors like R151 and R170, and one Madrid compliance or alumni association.

**The "changers churn" problem.** We treat changers as a flow, not a stock.
- **Return the Door.** One tap on landing turns their trajectory card into a door profile with 2 slots a month. This is the freshest, most credible supply, since P25 says 40 of 200 reply to pay it forward. R058: "yo estuve ahí hace nada".
- **Rough math, a hypothesis to test.** If a search needs about 2-3 held calls, one landed changer who gives 2 slots a month for 3 months serves about 2 more changers.
- **Payer is not the churner.** Employers pay for standing doors, which persist while individuals come and go.
- **Landed members** keep free alumni status and are the bridge for the next person in their old network.

## 9. Build plan to Sun 15:30
Roles: A matching and Claude, B frontend, C Recruiter, business and slides, D (if present) queue and persistence.

**Riskiest unknowns, spiked first**
1. **Twin quality in the kit.** Fri 21:15-22:00: Sonnet scores resemblance for 93 changers x top 8 and picks the demo pair. If no 3/3 pair exists, the demo is R047 plus the Recruiter fixture.
2. **Recruiter fixture.** Fri 21:00-22:30, C: via Claude Code, pre-fetch 5 role-level twins for R047 into the fixture file. Time-box the web OAuth connector to 45 min on Sat morning, then drop it if it fails.
3. **Shared state across two browser windows.** A `globalThis` singleton store with a JSON file write.
4. **Structured outputs and cite validation** on the installed SDK, and Opus first-token latency (target under 5 s; fall back to Sonnet).
5. **Ghostwriting refusal** tested on 6 drafts.

| Block | Demo-ready checkpoint |
|---|---|
| Fri night (to 23:00) | Spikes 1 and 2 done. Page: pick R047, see the trajectory card and 3 candidates with valid cites, as JSON in the terminal. |
| Sat morning (to 13:00) | Screens 1 and 2 work. The critique streams. Replace the starter route's "send all profiles to the prompt" with the code filter then rerank. |
| Sat afternoon (by 18:00) | End to end, deployed: ask, bridge vouch, door accept, two windows, slot counter. Other teams can use it from 18:00. |
| Sat night (venue to 22:00) | Open Doors tab live. At least 5 real asks from other teams. Ask Nova staff and 3 recruiters "would you sponsor doors?" and log the answers as traction. Evening: slides drafted. |
| Sun morning (to 12:00 freeze) | Polish, demo script, fixtures frozen. |
| Sun 12:00-14:00 | 5 slides, the 1-minute video (screen recording), 3 rehearsals. Submit on BuilderBase by 14:30. Buffer to 15:30. |

## 10. Cut list
- No auth, billing, email or real calendar integration. The slot and booking are internal state only.
- No Stripe. The price card is a slide and a hypothesis.
- No messaging inside the app.
- No feed, no profile pages, no search bar.
- No "Hidden opportunity radar" (option C), no co-founder matching.
- No Claude-written messages and no auto-send of any kind.
- No live OAuth Recruiter connector as a dependency.
- No decline-reason analytics and no reputation scores beyond door credit.
- No Haiku or Claude calls on the employer dashboard.
- No mobile polish beyond a readable laptop layout.

Files read: `docs/BRIEF.md`, `docs/CAREER_CHANGE.md`, `docs/ANALYSIS.md`, the kickoff transcript key lines, `src/app/api/match/route.ts`, `src/lib/claude.ts`, `src/app/page.tsx`, and the JSON records in `data/kit_hackathon_networking/json/` and `data/analysis/`, all under `D:/life/hackathons/nova anthropic dec 2026/nova-networking-hackathon/`.