# Puente: find the person who already made your jump, and the friend who will vouch for you

## 0. Data findings that shape the design

- **The "exact twins" in `data/analysis/twins.json` are area matches, not real twins.** For R026 the three are R150, a steelworks process engineer in Bilbao; R166, a municipal clerk in Murcia; and R177, a foundation director in Valencia. For R047 they are R023, a CTO, and R173, a freelance SAP consultant.
  - The "21 of 30 have an exact twin" figure in CAREER_CHANGE.md section 3 therefore overstates. I would not put it on a slide.
  - This also means the 200 kit people are good for bridges and mentors but thin for trajectory twins. Nova Recruiter is the twin source, so it is part of the core design.
- **Reachability is real.** 22 of 30 can reach someone in their target area within two hops, and only 2 of 30 would dare ask. This is the number to use on slides.
- **The kit's work histories contain traps that make good verification demos.**
  - R029 (Lawyer, public and regulatory law, Madrid) interned at Enercia for 6 months in 2020-21 and now works at Quadra. A careless model says "R029 works at Enercia".
  - R022 (CTO, Madrid) was a data scientist at Enercia in 2020-22. The tie R153-R022 is "No", and R022 gets more than 50 messages a month, so he is not a viable target.

## 1. Name and pitch

**Puente.** "Tell us the career jump you want. We find real people who already made it, show the friend-of-a-friend who can vouch for you, and coach you to write the message yourself."

## 2. User and moment

**R026, Lucia P.**: 25-34, Madrid, strategy consultant at Lenbedia (financial regulation), previously 3 years in the US.
- She wants to move to strategy or sustainability at an energy company or startup. Her target companies (P26) are Enercia, Solenta and Lorvana.
- She is the best-documented persona: she was interviewed with `prompt_entrevista.txt` and her survey answers are rich.
- Her own history already contains energy. She was an analyst in energy-sector tech consulting at Nubeca, 2020-23. This is what the profile lacks, and the tool should point it out.
- Quote (interview, a hypothesis): "Escribir a alguien que no ves hace cinco años para pedirle algo me da mucho apuro." She wrote to about 15 people on LinkedIn, 4 replied and 1 took a coffee.
- P25 gives her own rule: "Si se nota que se lo ha currado respondo sin pensarlo."
- Why she works as the hero:
  - R029 is a trusted tie ("Sí") who mentors "Especializarte en regulatorio de energía" and offers intros.
  - R170, a headhunter, also has trust "Sí".
  - She is comfortable-ish (P15 = 3), so the demo does not rely on a shy persona.

Fallback heroes if the Nova snapshot for R026 comes back empty: R047 (over 45, interviewed) or R006. Never fake a case.

## 3. Core loop (6 steps)

**What Lucia experiences**
1. **Say the jump in your own words.** Chips appear (from, to, city, age band, "returned from abroad"). She edits them and ticks "Never route through my employer".
2. **Watch the Scout work.** A live trace of tool calls shows Claude reading dated histories.
   - It rejects the three area-level false twins with a reason for each.
   - It pulls the real twins from Nova.
   - It shows the route those twins took: how long it took and the intermediate step. The interviews asked for exactly this.
3. **See verified claims.** Every sentence about a person carries a source chip, such as `R029.historial#1.fin`. A counter reads "14 of 14 claims verified against the data".
4. **Pick the bridge.** The graph shows the user, the trusted tie, and the person at the target. Bridges are ranked by what makes people reply (P25): shared city, sector or origin, trust, recency of contact, and the bridge's own load (P24).
5. **Write your own ask.** She types a draft. Claude critiques it line by line against the target's stated reply triggers and asks her questions. It never writes the message.
6. **Send for vouch.** She sends a request card to the bridge. When the bridge accepts, they add their own line and forward it.

**What the other side experiences**
- **The bridge (R029)** sees a card with:
  - who is asking, shown as verified facts only;
  - Lucia's own message, unedited;
  - their monthly cap ("1 of 2 vouches this month");
  - a one-click No with no explanation needed;
  - what Lucia offers back (her P22 topic: going to the US and returning without a network).
- **The twin** gets the same card, with the bridge's vouch line on top. They also have a one-click No and a 20-minute call cap.
- **Demo caveat:** Nova profiles carry no contact route, so a Nova twin has no graph path. The live human hand-off is Lucia to the bridge, with a teammate on a second device. The twin's card is a labelled mock.

## 4. Screens (max 4)

1. **Jump.** A text box for the jump, an editable chip row, a discretion toggle, and a persona picker for demo cases.
2. **Scout.** Left: the streaming tool-call trace. Right: twin cards with a verdict (exact, partial or rejected), the reason, dated stage rows and source chips. A "Route" strip shows the timeline of how the twins moved. A banner shows the source: "200-person kit" or "Nova Recruiter (staging snapshot, fetched <time>)".
3. **Bridge.** A small graph (user, bridges, twin) with edge labels (trust, last contact, how they know each other). A ranked bridge list with the reason for each score. A blocked-path note, for example "R022 skipped: tie R153-R022 is 'No'; receives more than 50 messages a month".
4. **Ask and send.** A draft editor with inline comment margins, a "what they said makes them reply" panel quoting the twin's own P25, the request card preview, and a status line (sent, vouched, accepted). The bridge's view opens at `/bridge/R029` in a second tab.

## 5. Data used

- **Kit tables and fields:**
  - `respuestas`: id, edad_rango, ciudad, rol_actual, trayectoria, p09, p11, p14, p15, p22_puede_ayudar, p22_tema_mentoria, p24_mensajes_mes, p25_que_te_hace_contestar, p26_empresas_objetivo
  - `historial_laboral`: persona_id, orden, puesto, empresa_id, area, ciudad, inicio, fin, actual
  - `relaciones`: persona_a, persona_b, tipo_relacion, desde, ultimo_contacto, cercania, confianza_para_pedir_ayuda
  - `empresas`: empresa_id, nombre, descripcion, area
- **Derived files:**
  - `jumps.json`: the structured jump per changer. It seeds the chips and is used for eval.
  - `interviews.json`: quotes for the slides.
  - `twins.json`: not used as a ranking input. It is the baseline the Scout visibly beats.
- **The kit proves:**
  - the who-knows-whom graph, with trust and last contact;
  - the bridge logic and the other side's constraints;
  - partial twins and the hidden-asset reading of the user's own history.
- **Nova Recruiter adds:**
  - real twins at scale (anonymised career histories);
  - route statistics (time to move, intermediate role).
- **Nova, kit-alone mode:** pre-fetch with Claude Code tonight. Run the MCP for each demo case and save the results to `data/nova_snapshot/<id>.json`. The app reads the snapshot and labels it as such. The live Messages API MCP connector with an OAuth token is a timeboxed upgrade (see section 9).

## 6. Claude's role per step

| Step | Model | Mode | Why, and what it prevents |
|---|---|---|---|
| Parse the jump into chips | claude-haiku-5-5 | JSON schema output, no streaming | Mechanical, about 1 second. Stops keyword-only matching by forcing structured trajectory fields. |
| Scout: agentic loop over `search_people`, `get_history`, `get_ties`, `get_company`, `nova_search` | claude-opus-5-5 | Tool-use loop (max 8 turns), tool events streamed to the UI | Judging whether a trajectory is the same jump is the correctness-critical step. Compares dated stages, not keywords: R150 and R166 are rejected for stated reasons. |
| Claim verification | Deterministic code first, then haiku for semantic claims | Structured | Every claim must carry `{table, id, field, quote}`. The server checks the quote exists, and unsupported claims are dropped before rendering. "R029 works at Enercia" fails because the stage has an end date. Prevents invented facts (R047's "never"). |
| Bridge ranking | Code computes scores; claude-sonnet-5-5 writes the 2-sentence reason | Streaming | Scores come from P25 triggers present in the data, so they are reproducible. Sonnet only explains. |
| Coach | claude-opus-5-5 | Streaming. Schema is `{quote_from_draft, issue, trigger, question}`, with no field for message text | Taste and tone matter here. No ghostwriting: all 4 changers said they reject templates, and 76 of 159 delete AI-sounding messages unread. It refuses "write it for me". |
| Bridge and twin card summary | claude-sonnet-5-5 | Structured | Writes only facts from verified rows. |

Run the starter's `output_config: { effort }` low on haiku and sonnet, and medium on opus.

**Cache and fallback.**
- Cache every call keyed by input hash and effort level.
- On a timeout over 25 seconds or an API error, serve the cached run for that case and show a small "cached" badge. Never hide it.

## 7. The demo (5 minutes)

- **0:00-0:30, problem.** The Lucia quote, "15 messages, 4 replies, 1 coffee". Then the data: 93 of 200 want a career change, and 59 of the 93 want someone who made the same jump.
- **0:30-1:00, Screen 1.** She types her jump. The chips appear, and she ticks "not through my employer".
- **1:00-2:30, wow moment on Screen 2.** The Scout trace runs live.
  - The area-level matcher said R150, R166 and R177 are twins. Claude reads their dated histories and rejects all three with reasons (R166: administrative clerk for 20 years, Murcia).
  - Nova returns real twins with the route they took.
  - Claude notices Lucia's own Nubeca energy-consulting stage.
  - The counter reads "14 of 14 claims verified". Hover a chip and the source row opens.
- **2:30-3:15, Screen 3.**
  - Claude flags R022 as an ex-Enercia insider and shows why it blocks him: the tie R153-R022 is "No", and he gets more than 50 messages a month.
  - It recommends R029: trust "Sí", 6 months at Enercia legal in 2020-21 (marked as ended), mentors on energy regulation.
- **3:15-4:15, Screen 4.**
  - Lucia types a clumsy draft. Claude comments on it without rewriting, for example: "Your first line doesn't say the ask. She replies to short and concrete (P25)."
  - Lucia fixes it herself and sends.
  - A teammate on a second device sees the request card, adds one line and forwards.
- **4:15-5:00, business.** Who pays, the numbers, and any traction from the building.

**3 numbers on the slides**
1. **59 of 93** changers want someone who made the same jump (`jumps.json`, Claude-mapped from the 200 survey answers; a hypothesis, n = 93).
2. **22 of 30 can reach a person in their target area within two hops, but only 2 of 30 start that path with someone they would dare ask** (`twins.py`, area-level, n = 30; CAREER_CHANGE.md section 3).
3. **34 of 93 changers would pay; 19 of those up to EUR 10 a month, 10 more only if their company pays** (P18, n = 93). Supplementary business number: referred candidates are about 13 times more likely to be hired, and 95% of hires at Nova's clients do not come from published jobs (Ramon, kickoff, Nova's own claim).

## 8. Business

- **Who pays**
  - Changers pay a small amount, EUR 10 a month, only while searching. Interviews: up to 10-30 EUR (R026, R058, R051). R047 would not pay.
  - Companies pay for referral-quality intros: per accepted, vouched 20-minute call from a person who made the jump. This is my hypothesis, price to be tested at EUR 30-50 per accepted call.
  - Nova Recruiter is the supply-side partner: its profiles are the twin pool, and Puente's vouching layer adds trust, which is the scarce part (AI made outreach free; Ramon, kickoff).
- **Why now:** AI-written outreach is everywhere (91 of 200 get it often), so trust is the scarce good, and Nova's MCP makes the twin pool searchable.
- **First 100 users (targets, not forecasts)**
  - 30 from teams in this building who test it Saturday evening (Ramon: traction by Sunday scores).
  - 40 from Nova's community and fast-track network (prize and event contacts).
  - 30 from 3 niche career-change groups in Madrid.
- **Churn answer:** changers churn after they move, and that is the product.
  - Each person who completes a jump becomes inventory: a twin and a bridge, and they have a reason to stay (P22: everyone can mentor, and 40 reply to "pay it forward").
  - We give them free months for taking 1-2 calls a month. The capacity is small (R181: 1-2 a month, R170: 2-3), so the cap is a feature.
  - Recurring revenue comes from employers hiring changers, not from the changer.

## 9. Build plan (Fri 21:00 to Sun 15:30)

Team of 3-4. Roles:
- **A:** Scout tool loop, caching, Claude calls.
- **B:** data loader, graph, scoring, verifier, tests.
- **C:** UI screens, streaming trace, bridge tab.
- **D (or merged into B):** Nova spike and snapshot, slides, building tests.

| Block | Work | Demo-ready checkpoint |
|---|---|---|
| **Fri 21:00-23:00** | Spikes (below), loader, graph in memory | `curl /api/scout` streams a tool trace for R026 on kit data; `data/nova_snapshot/R026.json` saved |
| **Sat 09:00-13:00** | Screens 1-2, claim verifier, bridge scoring | Screens 1-2 work end to end on R026 with real data |
| **Sat 13:00-18:00** | Screens 3-4, coach, two-tab state, caching | Full loop working end to end by **18:00**, shown to someone outside the team |
| **Sat 18:00-22:00** | Building tests, fixes, first 1-minute video | At least 3 outsiders have tried it; video v1 recorded before the venue closes |
| **Sun 09:00-12:00** | Polish, 10 adversarial prompts (the Enercia and R166 traps, "write it for me"), cache all demo cases | **Freeze at 12:00**; only bug fixes after |
| **Sun 12:00-15:30** | 5 slides, 3 timed rehearsals, final video, run local `next start` with cache | Slides and video done; final rehearsal under 5:00 |

**Riskiest unknowns, spike first**
1. **Nova Recruiter results for R026's jump** (Fri night, Claude Code): do real twins (strategy consulting to energy) come back, with usable histories? If not, switch hero to R047 or R006.
2. **Opus tool-loop latency** (Fri night): the Scout must finish in under 45 seconds live; otherwise drop to sonnet for the loop and keep opus for the verdict.
3. **OAuth token for the Messages API MCP connector** (Sat 09:00-10:30 only, one person): if it is not working by then, kill it and stay on the snapshot.
4. **Verifier precision** (Sat morning): the stage-end-date trap (R029 at Enercia) must fail 10 of 10 times before anything else is built on it.

## 10. Cut list (not building)

- Login or accounts (persona picker only).
- Real email, LinkedIn or WhatsApp sending.
- A database (JSON files and in-memory state; one laptop running `next start`).
- Cloud deployment and public hosting.
- Auto-generated outreach messages; the coach never writes one.
- Live matching for all 93 changers (3 pre-checked demo cases).
- Payments, pricing pages, onboarding flows.
- A real twin-consent flow (a labelled mock card).
- Events, communities, a feed, a radar for hidden jobs.
- Mobile layout (laptop demo plus one second device for the bridge tab).

Files read: `docs/BRIEF.md`, `docs/CAREER_CHANGE.md`, `docs/ANALYSIS.md`, kickoff tips, `src/app/api/match/route.ts`, `src/lib/claude.ts`, `src/app/page.tsx`, and records from `respuestas`, `historial_laboral`, `relaciones`, `empresas`, `jumps.json`, `twins.json` and `interviews.json` under `D:/life/hackathons/nova anthropic dec 2026/nova-networking-hackathon/`.