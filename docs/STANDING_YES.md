# Standing Yes: the 20/10 version, Fri 11 Dec 2026

Status: proposal for the team, Fri about 23:30; nothing here is decided until we agree on "Decide tonight" below. It builds on the base agreed at 22:00 (`docs/meetings/2026-12-11-team-base.md`) and fixes the flaws found in its review (`docs/meetings/2026-12-11-base-review.md`). Method: the 11-star exercise, where you imagine the experience from 1/10 to an absurd 20/10, then back off to what three people can build and demo honestly by Sun 12:00.

**Standing Yes.** The guide said yes before you asked. Claude turns your years into the language of the job you want, you ask one concrete question in your own words, and everyone who is helped hands over to the next person, the way one nurse hands a shift to the next.

Daniela (R054) is a synthetic kit persona (1 of 200). On stage her quotes are labelled "played persona (kit)" and a teammate plays her.

## How we got here
We looked at six angles through three lenses: build depth (weight 0.5), community buyer (0.25) and stage (0.25). The scores are judgement, not measurement.

| Angle | Core move | Build | Buyer | Stage | Weighted |
|---|---|---|---|---|---|
| Standing Yes | the guide's consent is shown before the ask | 6.5 | 6 | 8 | 6.75 |
| Handover | Claude judges and translates dated history | 7.5 | 5 | 6 | 6.5 |
| Relevo | shift-handover metaphor, live hop on stage | 6 | 4 | 8.5 | 6.125 |
| Open Door (answer reuse) | one recorded answer serves many | 6.5 | 5 | 5 | 5.75 |
| Relay | chain ledger and community view | 5 | 6 | 6.5 | 5.625 |
| Doors and demand pile | anonymous demand pulls in guides | 5 | 7 | 5.5 | 5.625 |

- **Spine:** Standing Yes (highest weighted).
- **Grafted:**
  - from Handover: translation pinned to dated stages with a cite-or-drop verifier, the insurer-stint reframe, the no-draft coach and EVAL.md.
  - from Relevo: the handover metaphor, the SYNTHETIC / REAL / CACHED chips, a standby G2 and a 40-second cut-off.
  - from Relay: the ledger schema, the k of N counters and the "table 4" line.
  - from Doors: the closing line "nobody wrote to a stranger", plus slots and caps as unit-tested code.
- **Dropped as fatal:**
  - the recorded-answer library: it reads as a canned FAQ and carries voice-consent liability.
  - the demand pile: it needs 3 askers on one theme in a cold building.
  - the roster photo, the SBAR card, rehearsal, voice, routing and the baton note.

## The ladder for Daniela
- **1 star (today):**
  - She writes to 4 or 5 strangers and 2 answer (P13).
  - Writing to strangers "siento que molesto" (P12).
  - She searches "nurse clinical informatics" because nobody told her the title. Recruiters drop her for "no tech experience" (P9).
- **5 stars (our base):** she sees paths, keeps 3 and sends a request. The guide accepts and a call is booked. It works, but she still freezes at the send button and has to guess whether the guide minds.
- **7 stars (Sunday):**
  - Claude reads her 6 dated stages (2019-06 to 2026-10) and names the title "Clinical Application Specialist". It puts her OR work into what that interview listens for, each line pinned to a stage.
  - It reads the 2024-02 to 2024-08 insurer job she calls "a mistake" (P13) as her only process work outside the bedside, tagged "Claude's reading".
  - She writes one concrete question. Claude says "too general: which moment in the OR?" and never writes it for her.
  - Before she sends, she sees the guide's standing yes. A 15-minute window opens between her late shift and sleep (P17).
  - After "helped", she gets one unticked click to answer up to 2 questions a month for 90 days.
- **10 stars:** she is expected. On her night off a guide who already read her question is waiting and will ask her one thing about the OR. Then a nursing student's concrete OR question reaches her, and she says yes because concrete questions do not feel like bothering (P25).
- **15 stars:** three guides, 15 minutes each, carry her to the job: the title, the real interview questions, and how to talk about night shifts. The day she signs, her "the jump I made" slot opens. Her lineage shows who helped her and who is waiting below her.
- **20 stars:** she presses one button, once. Everyone who made her jump has left a standing, consented yes with a budget, and five 15-minute talks land in her free windows within 48 hours. In her city, asking for help is the default door, not an act of courage.

## The 20/10 moment
She presses send expecting silence. Her screen reads: "Marta said yes on Saturday at 14:12 to 2 questions this month. This is 1 of 2. You are not bothering her." The fear in her P12 is answered by a person who said yes in advance. Marta is a role-played guide. The proof is the next screen: real people in this building who passed it on.

## The Sunday cut: 7 stars
### What we build, in this order
- **CP1, Sat 10:30.**
  - Kit loader with R054's record: 6 stages plus P9, P11, P12, P13, P17, P22b and P25.
  - Recruiter fixture: aggregates only, no names. A card is hidden below 5 backing profiles.
  - /api/jump returns zod-valid JSON.
- **CP2, Sat 13:00.**
  - Path judge, reusing Firstline's twin judge: keep or reject, with a quoted date and a counter line.
  - /api/translate: each line cites a stage id, and Firstline's claim verifier drops uncited lines.
  - EVAL.md: agreement with 20 hand labels, reported as k of 20.
- **CP3, Sat 16:00.**
  - Question coach. It returns a verdict, a reason and a hint, and a test asserts it never returns a paste-ready question.
  - Guide opt-in: unticked, budget default 2 a month, timestamp stored.
  - Request states: accept, decline, 14-day expiry. Caps: 3 open per asker, 2 per guide a month, reassignment after 7 days.
  - Consent receipt.
  - Slot intersection in plain code, with unit tests that include a night-shift week. The rota toggles between 2 synthetic JSON files.
  - Copilot opener streamed live, using only the facts both sides ticked.
  - Pass: two browsers, 3 clean runs, each under 2:30.
- **CP4, Sat 20:00.**
  - The "helped" click, then the opt-in offer.
  - Append-only ledger: parent, child, topic, ask time, answer time, helped.
  - Chain page with hollow nodes and k of N counters.
  - Chips on every screen.
  - QR opt-in that takes a first name or nothing.
  - Cache keyed by input hash, so the demo runs with wifi off. Tag demo-v1 by 21:30.
- **Owners.** A: API, Claude calls, cache and state. B: UI, guide side, receipt and ledger page. C: fixture, labels and EVAL, testers Sat 17:00 to 19:00, then the pitch.

### Five-minute spine
- 0:00 Hook and problem: "Nurses never leave a patient without a handover. Careers get none." 125 of 200 have nobody they would dare ask for help. Daniela's P12 and P13.
- 0:40 Claude reads her: paths, the translation, and the insurer reframe if it passed the verifier.
- 1:40 The ask: she writes her own question, the coach pushes it to concrete, the guide taps yes on laptop B, and the receipt, the window and the opener appear.
- 2:40 The chain:
  - Split screen: a grey SYNTHETIC row for Daniela and green REAL rows from the building.
  - "This chain happened in the last 40 hours, in this room, and the person at the end is sitting at table 4."
  - Optional live hop to G2 with a 40-second cut-off, then the QR.
- 3:30 Business. 4:30 Close: "Nobody wrote to a stranger."

### Live vs cached
- **LIVE:** judge, translation and verifier, coach, opener. Also request state and caps across two browsers, slot intersection, and ledger writes from real people.
- **CACHED, chip on screen, said aloud:**
  - Recruiter aggregate paths. No Recruiter person is ever contacted or named.
  - R054 and R055 kit records (synthetic).
  - The rota (invented JSON).
  - Any month-8 screen (ILLUSTRATIVE).
  - The hero run's Claude outputs, as the wifi-off fallback.
- The guide on laptop B is a teammate, said aloud. The ledger topics are the people's own real ones.

### Cut (binding)
- No roster photo, calendar OAuth or notifications.
- No rehearsal, voice, answer reuse, demand pile, routing, baton note or SBAR card. The 10-star and later steps are slides.
- No live Recruiter MCP call (unverified).
- The curtain is one pitch line and a toggle, off below 5 people.
- No payments, and no university UI beyond one slide.

## Who pays and how it grows
- **The community pays, not the member.** 100 of 200 would not pay and 19 more only if their company pays. 81 of 200 would pay something (P18).
- **Order:**
  - Nova pilot first: a new module that grows a consented guide pool and never exposes Recruiter profiles.
  - Universities next, as a channel hypothesis: 0 of 200 kit records name a university.
  - Outplacement as a white-label (ET art. 51.10).
- **Price (hypothesis, untested):** a 12,000 EUR one-year pilot for up to 1,000 members, under the 15,000 EUR excl. VAT minor-contract limit (LCSP arts. 118 and 29.8). We drop pay-per-conversation because it can be gamed. Guides are never paid.
- **Loop:** every person helped gets one unticked offer to answer up to 2 questions a month for 90 days, so guide supply grows with use.
- **Metric:** of askers answered and rated helpful, the share who answer the next asker within 30 days, reported as k of N.
- **Renewal slide**, from the real ledger: chain depth, median hours to first answer, guide budget used.
- **Line:** "Alumni platforms match you with whoever registered. We show who made your move, show you they already said yes, and every person helped becomes a guide." PeopleGrove (500+ institutions), Paird, ADPList (40K+ mentors) and Nova's weekly 1:1 (as heard) exist, so we never say nobody does this.

## Risks
### The three biggest
1. **The hero fixture is thin.** It rests on 3 profiles Javier reviewed; the file is not in the repo and is unverified.
   - Answer: a gate at Sat 10:00. Daniela stays only with about 8 genuine paths, each with 5 or more backing profiles. Otherwise switch to R026, who has 3 twins (R150, R166, R177). The pipeline is hero-agnostic.
2. **The proof depends on people acting in time.** The kit shows reciprocity in only 3 of 200 P25 answers, and the pay-it-forward theme in 40 of 200.
   - Answer: G0 guides G1 Sat morning, and G2 from another team before Sun 12:00.
   - Name a standby G2 and a standby asker. Keep the 40-second cut-off. Rehearse Sun 14:00.
   - Report k of N with no extrapolation.
3. **Claude breaks our own promise** by inventing a reframe or drafting a message. 91 of 200 get AI-looking messages often or almost always (P21).
   - Answer: the cite-or-drop verifier; the reframe is shown only if it survives; EVAL with n; a no-draft test.
   - Test the receipt wording with 3 or more outside testers. If it feels patronising, fall back to "she opted in".

### Others
- **Consent:**
  - Explicit opt-in; default-on is invalid under Planet49.
  - No cold messages.
  - Area, age band and city are unique for 105 of 200, so buckets under 5 are hidden.
- **Saturation:** 34 of 200 get 21+ messages a month and hold 22 of the 32 who hire (P24, P23). The caps are visible in the UI.
- **Model access:** claude-opus-5-5 is unverified for our key. Use a 1-token test and keep a smaller model as fallback.
- **Business** is the weakest 25%: one slide, one hypothesis, Nova first.

## Decide tonight
1. Adopt the name, the spine, the 7-star cut and the cut list.
2. Javier exports the fixture fields tonight to a git-ignored file. We commit a paths.sample.json fallback. The R054 or R026 gate is Sat 10:00.
3. Name G0 (a teammate or Nova staff), the first G1 ask on Sat morning, the standby G2 and the standby asker.
4. Confirm the A/B/C split.
5. Put one price on the slide.
6. Pick the receipt wording to test: A "You are not bothering her", B "She opted in".
7. Run the 1-token model test. Send the questions to Nova for Sat morning: Recruiter use beyond recruiting, the missing isNova hits, MCP access from our app.