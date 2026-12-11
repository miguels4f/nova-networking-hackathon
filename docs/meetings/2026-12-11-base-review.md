# Review of the base, Fri 11 Dec 2026, about 23:00

The proposal that answers this review: `docs/STANDING_YES.md`.

This reviews the base agreed at the 22:00 meeting, plus Pablo's chain and Javier's curtain, from six angles: jury, data, business, mechanism, build and prior art. Every load-bearing claim was then rechecked: kit counts recomputed in Python (csv module, utf-8-sig) from the kit CSVs and derived JSON, external facts against primary sources (BOE, EUR-Lex, vendor pages, Fortune). Sources: BRIEF.md, the kickoff key points, meetings/2026-12-11-team-base.md, meetings/2026-12-11-base-summary-and-open-items.md, research/ideas-y-contexto-javier.md, PRODUCT.md, CAREER_CHANGE.md and ANALYSIS.md. Only claims that survived the recheck are used, with corrected values where the recheck corrected one. Claims that could not be checked are marked "unverified". Nobody called the Nova Recruiter MCP, and nobody changed any repo file. All scores are judgement, not measurement.

## Verdict
The base is plausible but not solid yet. As it stands we would score about 4.75 of 10 weighted. It could reach about 7 if we make five decisions tonight and show the chain with real people in the building.
- MVP 5/10. No app code yet: the starter was removed at 22:38, so there is no kit loader, request state or guide side. Also, the hero Daniela (R054) has no twin and no kit route.
- Business 4/10. The payer is unresolved across three documents. The kit cannot show the university's pain, and PeopleGrove already sells alumni matching.
- Pitch 5/10. The problem numbers and quotes are strong, but there is no single image yet. "AI shows paths, you send a request" is what many teams will build.

## What is strong (keep)
- The problem is real in the data. 125 of 200 have no tie they would dare ask for help ("Si" trust; relaciones.csv, ties counted both ways). 34 of 200 get 21+ messages a month, and those 34 hold 22 of the 32 who are hiring (respuestas.csv P24, P23).
- The request flow with accept or decline answers the brief's "without being a pest" and the saturation problem above.
- The hero's own words back two features. Daniela's P17: "a 15-minute call in slots that fit my shifts". Her P13: she wrote to 4 or 5 people and 2 answered (respuestas.csv, R054).
- The age pattern supports older guides and younger askers. Wanting a mentor (P10) by age band: 7 of 9 at 18-24, 30 of 71 at 25-34, 20 of 62 at 35-44, 5 of 44 at 45-54, 0 of 14 at 55+. Offering introductions (P22), same bands: 2 of 9, 29 of 71, 34 of 62, 33 of 44, 11 of 14 (respuestas.csv by edad_rango). Caveat: P10 allows at most 3 picks, and the 18-24 band is only n=9.
- B2B fits the data. 100 of 200 would not pay and 19 more only if their company pays (P18).
- The chain is the only idea that answers "meaningful relationships", and it fits in one sentence.
- We already have assets: Firstline's twin judging and claim verifier (PRODUCT.md), and Javier's Recruiter searches (unverified, they live on his machine).

## Flaws, most serious first
1. **The hero has no data path.**
   - Evidence: there are only 2 nurses in the kit, R054 and R055 (regex over roles, history and formacion). Not one of the 273 area transitions goes Salud to Tecnologia; 7 leave Salud and none reach tech (historial_laboral.csv, adjacent stages). R054 has 0 exact twins (twins.json). Her only 1-hop contact into tech is R157, a talent acquisition manager she knows weakly ("Quiza" trust). He gets 50+ messages a month and answered P19 No. He is an insider, not a twin. R054 also answered P18 No (would not pay) and P19 No (would not take an interview). Interviewing P19 No rows is a convention, not a kit rule (LEEME.md).
   - Fix: Daniela's 20 paths must come from a cached Recruiter fixture, and we say so on stage. If that fixture cannot give about 8 genuine nurse-to-clinical-informatics paths, switch the hero to R026, who has 3 exact twins: R150, R166, R177.
2. **Nobody agrees where guides come from, and default availability is not consent.**
   - Evidence: the meeting says "opt in" at 05:23 and "available by default" at 06:19. Javier's sec 8 says guides today would be cold Recruiter strangers, since no profile came back isNova=true (unverified; Javier's file is not in the repo). The CJEU's Planet49 ruling (C-673/17) says a pre-ticked box is not valid consent. That was a cookie case, but the Art. 4(11) test applies generally. This is not legal advice.
   - Fix: guides opt in explicitly, with a stated budget. Recruiter supplies aggregate paths only, never contactable people. Pitch line: "we never cold-message real people".
3. **The chain is unbuilt and the kit does not show it** (full section below).
   - Evidence: in the kit, 66 changers are paired with an exact twin, and only 2 of those pairs know each other, both with trust "No" (twins.json joined to relaciones.csv). Explicit reciprocity wording appears in 3 of 200 P25 answers and in 0 of 200 for P04, P13 and P22b.
   - Fix: show it live with real people, plus a labelled illustrative screen.
4. **The business case is thin and our numbers are inconsistent.**
   - Evidence: there are three payer stories (see the contradictions section). The kit cannot show the university pain: 0 of 200 formacion entries name a university, and only 11 of 415 ties are classmates. CAREER_CHANGE.md says changers pay less, 34 of 93 vs 47 of 107. That gap is not significant (chi-square 1.12, p about 0.29), so drop it. "The user does not pay" also overstates it: 81 of 200 would pay something.
   - Fix: one buyer order, one price hypothesis, one answer to "why not PeopleGrove".
5. **The guides who matter most have the least capacity.**
   - Evidence: 31 distinct people are exact twins of some changer. 10 of those 31 get 21+ messages a month, against 34 of 200 overall. 12 of the 31 said P19 Si (twins.json, respuestas.csv). The guide capacities in CAREER_CHANGE.md (R181 1-2 calls a month, R170 2-3) come from simulated interviews flagged imagined, n=2.
   - Fix: give each asker 3 open requests at a time, with a slot refilling only on answer, decline or 14-day expiry. Give each guide a self-set budget, default 2 a month. Route the load across guides so the top one is not flooded.
6. **The curtain breaks in small niches.**
   - Evidence: area + age band + city is unique for 105 of 200 and under 3 for 169 of 200. The sequence of employer ids is unique for 195 of 200, and adding role titles makes all 200 of 200 unique (respuestas.csv, historial_laboral.csv). A card reading "OR nurse, Valencia, 25-34" names R054 to R055. The Australian government trial (BETA, 2017, about 2,100 public servants) found de-identified shortlisting did not raise diversity. Goldin and Rouse is contested.
   - Fix: keep the curtain as an optional toggle for written first contact only, and turn it off when the bucket has fewer than 5 people. Give it one line in the pitch, not a pillar.
7. **It reads as "coach plus intro button"** (our own meeting, 04:32).
   - Fix: the metric is conversations both sides rate useful and the follow-up that happens, not paths shown.

## Where our documents contradict each other, and the version we recommend
- **Guide availability.** The meeting and summary say available by default (opt-out). The meeting at 05:23 says opt in. Javier says guides "who accepted", and also cold Recruiter strangers. **Recommend explicit opt-in.**
- **Hero.** PRODUCT.md uses R026. Javier's doc and Pablo's chain example use R054 (Daniela). **Recommend the rule in Decision 1.**
- **Payer.** The meeting says communities, fee per member. Javier says Nova first, then base fee plus pay per useful conversation. PRODUCT.md has individuals at 10-30 EUR a month. **Recommend a Nova pilot first, universities as expansion, outplacement as an agency white-label.** Pay-per-conversation can be gamed, so drop it.
- **First contact.** The meeting has the invitation showing age and the copilot naming both people. The curtain hides name, photo and age. In the simulated interviews, guides want to see who asks. **Recommend a written, coached question first, never ghostwritten. On accept, identities are revealed and a call is offered from the guide's slots. The copilot opens the call only with facts both people agreed to share.**
- **Chain trigger.** The voice note says emergent gratitude. Javier says a commitment made when you ask. PRODUCT.md says "Return the door". **Recommend an offer right after the asker confirms "helped".**
- **Open-text figures.** Javier's doc gives 72, 46, 73, 39, 69 (his coding files are not in the repo, so unverified). themes.json and ANALYSIS.md give 76, 40, 67, 40, 53. **Recommend citing the repo coding and naming it.**
- **The 81 of 200.** CAREER_CHANGE.md labels it "shared tie". It is the shared_identity theme (place, school, sector, language or origin), not mutual contacts.
- **Status.** Javier says "nothing decided"; the meeting says the base is agreed (11:41). Javier also says the criteria are unpublished, but BRIEF.md has them.
- **Demo time.** BRIEF.md line 37 says AGENTS.md has 17:00, but AGENTS.md now says 15:30, so the BRIEF note is stale. Use 15:30.
- **Nova price.** research/nova.md says 79 EUR once. Javier says one-off or annual is unclear. "Nova's KPI is connections" appears only in Javier's doc (unverified).
- **Spam math.** The meeting's "800 DMs" at 03:21 does not match its own example: 40 paths x 5 people = 200.

## The chain (Pablo's addition)
**What works.** It is the one answer to "meaningful relationships", and it builds our own consented guide supply. Pablo's example already shows the version that works on day one: a nursing student asking Daniela about nursing. That is give-back about who you are now, and it needs no months-long wait. The kit has this exact hop. R055 writes in P25 that if someone starting in nursing writes to her, she always answers, and R054 and R055 are tied as ex-colleagues ("Quiza"). Daniela herself says the same in P25: ask her something concrete about the operating room, the ICU or any unit she has worked in and she answers gladly, "because I don't feel I'm bothering". Her P22b topic is finding your way through Valencia's nursing job pools.

**What breaks.**
- Reciprocity is almost absent as a motive: 3 of 200 explicit hits in P25 (R004, R044, R146).
- The pay_it_forward theme is 40 of 200 (20 of the 93 changers), but only about 23 of those 40 mention having been helped or having been there. The other 17 just say they answer juniors. So the motive is "I help people starting out", not "I repay".
- A newly changed person is at their busiest.
- Experienced guides are older (P22 rises with age), but 330 of 415 ties sit within one age band, and only 22 span three or more bands.
- Saturated people are the likeliest guides and the worst ones (flaw 5).
- "200 of 200 offer mentoring" is a simulation artefact: everyone ticked it. A better pool is people who changed area, frame their P22b topic as a change and offer introductions: about 16 of 200 (one count, not rechecked).
- There is no rigorous large-scale data on mentees later becoming mentors. A few small studies point the same way.

**Minimal design.**
- After a conversation, the asker confirms "helped" and is offered one click: "answer up to 2 written questions a month for 90 days". It is explicit opt-in, you can decline silently, and one question is open at a time.
- An unanswered question is reassigned after 7 days.
- Two topics: "what I am" (available now) and "the jump I made" (unlocked once the move is done).
- A ledger records generation, ask time and answer time.

**Demo.**
- Act 2, about 50 seconds. Daniela confirms "helped" and opts in. A nursing student's search now shows her with a "helped 1 person" badge.
- Then the real ledger from the building: guide G0 is a consenting teammate or Nova staff member, G1 asks on Saturday, opts in, and answers G2 from another team before Sun 12:00.
- Label kit personas synthetic. Label "month 8" screens illustrative.

**Metric.**
- Main: activation. Of askers answered and rated helpful, the share who answer the next asker within 30 days, reported as "k of N" with no extrapolation.
- Secondary: median time to first answer, share answered within 7 days, chain depth, and guide budget used.

## Universities: verdict, competition, the slide
**Verdict.** Universities make sense as a channel and buyer hypothesis, not as a data-backed claim. The kit names no university (0 of 200 formacion), and only 11 of 415 ties are classmates. Keep "same school pulls" as a hypothesis (meeting, 07:59). The meeting itself noted it is more elitist. A university's real reason to buy is the chain: a guide pool that grows itself, not an alumni directory that goes stale.

**Competition.**
- PeopleGrove: 500+ institutions in its Dec 2025 release, 600+ on its homepage today. The 650+ figure in Javier's doc is a 2023 number. Say "institutions", not "universities".
- Gravyty/Graduway, Ten Thousand Coffees and Firsthand match on goals, industry or function (vendor pages; listing prices unverified).
- Paird already markets transition-based matching ("shared pivot trajectory"): mentees pay and mentors approve. Never say "nobody does this".
- ADPList: 40K+ mentors and 601K+ accounts (stats page, 11 Dec 2026). Mentees pay 5.70 USD a month billed yearly, at their first booking.
- Lunchclub's growth plateaued in 2022, and it pivoted into Lighter around 2022 (Fortune).

**Procurement.**
- A Spanish public university can buy a service as a minor contract under 15,000 EUR estimated value, VAT excluded. It lasts at most 1 year and cannot be extended (LCSP arts. 118, 29.8).
- DA 54 raises that to 50,000 EUR only for contracts that are not general services. The university decides.

**Slide.**
- "Alumni platforms match you with whoever registered. We show who actually made your move, and every person helped becomes a guide for the next one."
- Nova pilot first. University pilot under the minor-contract threshold. Outplacement as a white-label for agencies' plans.
- Outplacement facts: ET art. 51.10 requires the plan for collective dismissals of more than 50 workers, for at least 6 months, through authorised firms. Firms in concurso (insolvency) are exempt, and workers are not obliged to use the plan. The kit shows 2 of 200 currently laid off, so do not size the market from it.

## A sharper base (one paragraph we could all sign) and the 5-minute demo spine
For members of a community (Nova first, then universities), we show career changers the real paths of people who made their move. Claude judges each path against dated history and shows its evidence. The changer keeps 3 and sends a short written question that the guide accepts or declines. Every guide opted in explicitly, with a monthly budget. On accept, they book a call from the guide's slots, and a copilot opens it with facts both agreed to share. Everyone who is helped is offered a small guide slot, so the community grows its own guides. The community pays; the user does not.

Spine:
- 0:00 Problem: 125 of 200, plus Daniela's quotes.
- 0:40 Paths: goal parsed into zod-valid chips, 20 cards. Claude keeps some and rejects the rest, each with a quoted reason and a counter.
- 1:40 Request: written question. The guide accepts on a second browser (we say aloud that a teammate is role-playing). Slot picked, copilot opener streamed live.
- 2:40 Chain: Daniela opts in, then the live ledger from the building.
- 3:30 Business: payer order, price hypothesis, PeopleGrove line.
- 4:30 Next steps.

## Build plan to Sun 12:00 and the work split
- **Fri tonight.** Cut list and split written into DECISIONS.md. One 1-token API call with claude-opus-5-5 and our key: the id exists in the docs, but access is unverified. Javier exports fixture fields only (no names) to a git-ignored file, and we commit an invented paths.sample.json as a fallback.
- **CP1, Sat 10:30.** Pass: npm run build passes, the kit loader reads the 3 CSVs, and /api/jump returns zod-valid JSON for the hero.
- **CP2, Sat 13:00.** Pass: 20 cards render, the judge quotes evidence for each, and the agreement with 20 hand labels is in EVAL.md with n.
- **CP3, Sat 16:00.** Pass: request, accept, slot and opener on two browsers, 3 clean runs from reset, each under 2:30.
- **Sat 17:00-19:00.** Pass: 3+ people from other teams complete it unaided. Log their quotes and the guide-opt-in yes count (k of N). Chain G1 starts.
- **CP4, Sat 20:00.** Pass: chain screen, ledger and caps work, and the whole demo runs from cache with wifi off. Tag demo-v1 by 21:30.
- **Sun 09:00-12:00.** Pass: G2 answered before 12:00, first timed pitch at 10:30. Freeze at 12:00, then npm run build and npm start on the demo laptop.
- **Sun 12:00-15:30.** Backup video and slides. Three timed runs, all under 5:00. Submit on BuilderBase before 15:30.

Split: 2 builders plus 1 hybrid. Builder A owns the API (parse, judge, cache, verifier, copilot, state). Builder B owns the UI (cards, guide view, slots, chain). Hybrid C (suggest Javier, who holds the Recruiter account and the business research) owns fixture, labels and eval until Sat 15:00, then slides, pricing, the tester sessions and the pitch. With all three on product, business and pitch (50%) get only the 3.5 hours after freeze.

## Decisions for the team
1. **Hero:** Daniela only if Javier's fixture has about 8 or more genuine nurse-to-clinical-informatics paths by Sat 10:00. Otherwise R026. Either way, say where the paths come from.
2. **Guide consent:** explicit opt-in with a budget. Drop "available by default".
3. **One differentiator on stage:** the chain. The curtain becomes an optional toggle and one line.
4. **First contact:** a written, coached question; the call comes after accept.
5. **Payer order:** Nova pilot, then universities, with outplacement as a channel. Drop pay-per-conversation.
6. **Price:** one number on the slide, labelled as a hypothesis. A university pilot under 15,000 EUR for one year.
7. **Caps:** 3 open requests per asker, 2 a month per guide by default.
8. **Figures:** cite the repo's themes.json coding only.
9. **Split:** 2 builders plus 1 hybrid, confirmed by Sat 09:30.
10. **Ask Nova by Sat morning:** can Recruiter data be used beyond recruiting, why there were no isNova hits, and whether the MCP can be called from our app (all unverified now).

## Numbers checked
| Claim | Status | Value | Method |
|---|---|---|---|
| Want someone who made same jump | corrected | 59 of 93 (jumps.json wants, coded); 52 of 93 by P11 path_mirrors | jumps.json, themes.json |
| Changers pay less | corrected | 34 of 93 vs 47 of 107, not significant (p about 0.29) | P18 counts, chi-square |
| Would not pay / company only / any pay | confirmed | 100 / 19 / 81 of 200 | P18 Counter |
| No "Si" tie to ask help | confirmed | 125 of 200 (48 with no Si or Quiza) | relaciones.csv, both directions |
| Get 21+ msgs, hold hirers | confirmed | 34 of 200, 22 of 32 hirers, 11 are changers | P24, P23 |
| Mentor wish / intro offer by age | confirmed | 7/9, 30/71, 20/62, 5/44, 0/14; 2/9, 29/71, 34/62, 33/44, 11/14 | edad_rango groups |
| Ties within one age band | confirmed | 330 of 415; 22 span 3+ | relaciones joined to ages |
| Classmate ties / universities named | confirmed | 11 of 415 / 0 of 200 | tipo_relacion, formacion |
| Nurses | confirmed | 2 (R054, R055) | regex roles and history |
| Salud to Tecnologia transitions | confirmed | 0 of 7 Salud exits (273 total) | historial_laboral adjacent stages |
| R054 twins, contact | confirmed | 0 twins; R157 insider, 50+ msgs, P19 No | twins.json, respuestas |
| R054 P18, P19 | confirmed | No, No; 80 of 200 P19 Si | respuestas.csv |
| Reciprocity wording | corrected | 3 of 200 in P25 (raw 4, one "por favor") | regex, read hits |
| pay_it_forward theme | confirmed | 40 of 200, 20 of 93; about 23 of 40 explicit | themes.json, regex |
| Twins' load and willingness | confirmed | 31 twins; 10 get 21+ msgs, 12 P19 Si | twins.json, respuestas |
| Same-route pairs who know each other | corrected | 12 of 219 pairs (4 Si); 2 of 66 changer-twin pairs | area_transitions, relaciones |
| Re-identification | confirmed | 105 of 200 unique; 169 under 3; 200 of 200 with roles | group sizes |
| Changers employed | confirmed | 75 of 93 by others; 81 with civil servants; 5 seeking | career_changers joined to P1 |
| Laid off now | corrected | 2 of 200 (R196, R197) | read keyword hits |
| Guide capacity R181, R170 | confirmed, simulated | 1-2, 2-3 a month, imagined, n=2 | interviews.json |
| Javier's 72, 46, 73, 39, 69 | unverified | repo: 76, 40, 67, 40, 53 | themes.json |
| 10 of 21 twins younger | not rechecked | computed Fri 22:10 | twins.json joined to edad_rango |
| isNova, MCP from app, fixture | unverified | ask Javier and Nova | MCP not called |
| ET 51.10, RD 1483/2012 | confirmed | over 50 workers, 6 months min, concurso exempt | BOE |
| LCSP minor contract | corrected | under 15,000 EUR excl. VAT; 50,000 only if not general service | BOE arts. 118, 29.8, DA 54 |
| Default-on consent | confirmed | invalid (Planet49) | EUR-Lex |
| PeopleGrove size | corrected | 500+ (Dec 2025), 600+ homepage | release, homepage |
| Path-matching gap | corrected | Paird does transition matching | joinpaird.com |
| ADPList | corrected | 40K+ mentors, 601K+ accounts; mentees pay 5.70 USD/month | adplist.org |
| Lunchclub | corrected | plateau 2022, pivot about 2022 | Fortune |
| Blind auditions | confirmed | contested; BETA 2017 against | Gelman, BETA |
| Model id claude-opus-5-5 | unverified for our key | exists in docs | 1-token test needed |
