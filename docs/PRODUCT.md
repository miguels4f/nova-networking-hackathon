# Proposed product: Firstline (career changers)

Status: a proposal for the team, Fri 11 Dec, about 21:45. It is not a decision yet: the five
decisions are at the end.

How it was made:
- A design panel worked from `docs/BRIEF.md`, `docs/CAREER_CHANGE.md`, `docs/ANALYSIS.md` and the
  kit: three designers, each with a different lens (changer first, market and business first, demo
  first), and one judge who scored them against the jury's criteria and merged them.
- The three original designs are in `docs/design/`.
- At 21:45 the key facts were re-checked against the kit with a script: R026's ties, R029's Enercia
  dates, R150, R166 and R177 as twins, nobody currently inside R026's targets, the R022 blocked path,
  the R111/R112 discretion case, and the 37 and 71 of 93 counts.

## Judge's verdict and final spec: career changers

I checked the facts that carry weight against the kit tonight with read-only scripts. Corrections to the three designs:

- **R150 is a partial twin, not a false one.** R150 was a strategy consultant in Madrid (Oriel Partners, 2023-01 to 2023-09) and an R&D-funding consultant (Celgena, 2023-10 to 2024-12). She is now a process engineer at a steel mill in Bilbao, in Industria y energía, and is 25-34. R166 (an administrative worker since 2005, Murcia) and R177 (abroad in Latin America, then founder, now running a nonprofit) are real misses. The demo line becomes "the area matcher said 3 twins; Claude keeps 1 as partial and rejects 2". Confirm it with the judge's actual output.
- **R029's internship at Enercia runs 2020-09 to 2021-02.** Show the dates, not "5 months" or "6 months".
- **37 of 93 changers have at least one "Sí" tie, and 71 of 93 have a "Sí" or "Quizá" tie.** I recounted both tonight from `relaciones` and `career_changers.json`. Before they go on a slide, give them one home with their method in `docs/CAREER_CHANGE.md`.
- **No one in the kit currently works at R026's P26 targets.** Enercia had R022, R029 and R193, Solenta had R136 and R200, and Lorvana had nobody. All five stages have ended.
- **The R022 blocked path is real.** The chain is R026 to R153 ("Quizá") to R022 ("No"), and R022 gets more than 50 messages a month (P24).
- **Discretion test case: R112 and R111.** Both work at Grupo Telar (E033) and their tie is "Sí". R026 has no colleague in the kit at Lenbedia, so the discretion filter removes nobody in her demo.
- **"21 of 30 have an exact twin" stays off the slides.** It is an area-level match, as two of the designs found.
- **The interview answers are flagged `imagined: true`.** Label the quotes "played persona (kit interview prompt)".
- **Model ids, checked against the current API reference:** `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`. Opus 5.5 and Sonnet 5.5 reject forced `tool_choice`, so get JSON with `output_config.format`. Thinking on Opus 5.5 cannot be turned off, so use `effort: "low"` for speed.

### 1. Scores

Scale 1-5. Weighted total: each MVP sub-criterion counts 12.5%, and each Business and Pitch sub-criterion counts 8.3%. Buildability is an internal criterion and is not in the total.

| Criterion | Firstline (changer-first) | Vouch (market-first) | Puente (demo-first) |
|---|---|---|---|
| MVP: works live | 4. Few moving parts, all backed by the kit; the two-window state is the only risk. | 2. The door that accepts is a Nova profile, which is anonymised and cannot be contacted, so the key step is fiction. R047's only tie, R006, is a "Quizá" backend developer. | 3. A 45-second Opus tool loop on stage is fragile; the cache badge only softens it. |
| MVP: technical depth | 3. Structured output, `field_ref` resolution and a 12-draft eval; nothing agentic or graph-based. | 3. Code filter, then rerank, cite validation and slot state; competent but standard. | 5. Tool loop, a deterministic verifier with planted traps, and bridge scores computed in code. |
| MVP: good use of Claude | 4. The coach catches a false claim against the record without writing the message. | 3. Opus critique plus Haiku chips; the "write it for me" refusal is shown, but the rest is generic. | 5. Claude visibly reasons over dated stages, rejects twins and counts verified claims. |
| MVP: real use of data | 4. R029's Enercia stage, P22 and P25 used per person; Nova only as a fixture. | 3. P24 sets slot supply, but it leans on "21 of 30" and the hero depends on Nova. | 5. Dated stages, the R022 blocked path and R026's own Nubeca energy stage. |
| Business: problem and user | 5. Lucía, a verified quote, 15 messages for 1 coffee. | 4. R047's quotes are strong, but her case is thin in the kit. | 5. Same hero, same evidence. |
| Business: who pays and why | 3. 10 EUR changer plus an untested 99 EUR for employers; the main payer is unclear. | 5. Employers pay for standing doors, Nova gets a revenue share, changers are the funnel, with churn math. | 3. A 30-50 EUR per-call hypothesis, thinly argued. |
| Business: why now | 4. AI made outreach free (91 of 200 get AI-looking messages often). | 4. Same, plus 800M+ profiles make twin search possible. | 4. Same. |
| Pitch: clear story | 5. "Claude caught a lie before she sent it, and the message is still hers." | 3. Three parties plus a sponsor dashboard in 5 minutes is crowded. | 4. Strong, but the trace takes about 1:30. |
| Pitch: live demo | 4. A real second device flips live. | 3. Split screen, but the door is a mock. | 4. A live trace plus a second device. |
| Pitch: on time | 4. Five beats that fit. | 2. Four screens, both sides and a business tab. | 3. A trace of up to 45 seconds puts the slot at risk. |
| Buildable by Sat 18:00 with the kit alone | 5. Kit-only, no agent loop. | 2. Slot exchange, three roles, a sponsor dashboard and deployment. | 3. Loop, verifier, graph, coach and bridge tab in about 13 build hours. |
| **Weighted jury total (of 100)** | **79** | **63** | **83** |

**Verdict:** Puente scores best with the jury but is the riskiest to build. Firstline scores 4 points less, is the most buildable, and has the same hero. Build Firstline's spine. Graft on Puente's twin judging, claim verifier and blocked-path note, made cheap: parallel structured calls, no 8-turn Opus loop. Add Vouch's business model and its protections for the other side (cap, give-back menu, "Return the door").

---

## FINAL SPEC: Firstline

### 1. Name and pitch

**Firstline.** Tell it the career jump you want. It shows the people who really made that jump, checked against their dated work histories. It finds the person in your own network who will vouch for you. Then it coaches you while you write the first message yourself, so it is still yours when you send it.

### 2. User and moment

**Lucía P. (R026):**
- 25-34, Madrid, strategy and operations consultant at Lenbedia (E116) since 2025-12.
- Before that: operations and sustainability analyst in the US (Barbisol, 2023-02 to 2025-11), and energy-sector tech-consulting analyst at Nubeca (2020-09 to 2023-01). That Nubeca stage is her own hidden asset.
- Targets (P26): Enercia, Solenta, Lorvana.
- She is employed and looking, so discretion matters.

**What she says:**
- Interview (played persona): she wrote to about 15 people on LinkedIn, 4 replied and 1 accepted a coffee. "Escribir a alguien que no ves hace cinco años para pedirle algo me da mucho apuro."
- Her own P25: "Si se nota que se lo ha currado respondo sin pensarlo."

**The moment:** the empty message box, cursor blinking, to someone she has not seen in years.

**Her best door, which she does not see:** R029 Claudia R.
- Trust "Sí", last contact 1-6 months ago; they met at sector events in 2019.
- Intern in Enercia's legal advisory team, 2020-09 to 2021-02 (ended).
- Now a senior public and regulatory associate at Quadra.
- Mentors on "Especializarte en regulatorio de energía" (P22) and offers introductions.
- Her own reply rule (P25): "Que vaya al grano."

**Second door:** R170 Julián V. Trust "Sí", contact this month, a headhunter who is hiring now (P23).

### 3. Core loop

**Changer side**

1. **Say the jump.** She types one sentence and gets a Jump card (from, to, city, age band, returned from abroad, discretion on). Every field quotes her words or stays blank, and she edits it.
2. **See who made it (Paths).**
   - Candidates: the kit's area matches from `twins.json` plus the Nova fixture, at most 8. Each gets its own Claude judge call, and the cards resolve one by one as the calls return.
   - Verdicts are exact, partial or no, with the reason and the dated stages. For R026: R150 partial, R166 no, R177 no, plus Nova cards.
   - A "Route" strip shows how long the twins took and what step they went through.
3. **See your doors.**
   - One or two of her own ties, ranked in code (trust, recency, P25 shared-tie triggers, P24 load, P22 offers to introduce), each with a two-sentence reason.
   - A blocked-path note: "R022 skipped: worked at Enercia 2020-07 to 2022-09, but the tie R153-R022 is 'No' and he receives more than 50 messages a month."
   - A counter: "N of N claims verified". Hovering a chip opens the source row.
4. **Write it yourself.**
   - The box starts empty. Beside it: fact chips (verified facts, no wording), Socratic prompts and a P25 checklist with 4 items.
   - She presses Review and margin notes stream in. Each note quotes her span and asks a question or flags the span; none rewrites it.
   - "Write it for me" returns questions, not text.
5. **Ask for the vouch.** A request card: her text exactly as written plus verified chips, with no AI-written text. Nothing is sent without her click.

**Bridge side (Claudia)**

1. She first sees who is asking: Lucía's verified facts, Lucía's own message, and what Lucía offers back (her P22 topic: going to the US after university and returning to Madrid with no network).
2. She sees her monthly cap ("1 of 2 left"), a one-click "Not now" that sends no reason, and a box for her own vouch line, which Claude never fills.
3. When she accepts, Lucía's screen flips live.

**After the yes:** Lucía gets a "Who should I talk to next?" link back to the map. As a stretch goal she also gets a call brief.

**Return the door:** when she lands the job, her path becomes an opt-in twin card with 2 calls a month and give-back taken from her P22.

### 4. Screens (4)

1. **S1 Say it.**
   - A text box and a persona picker (R026 by default, any R-id). Free text also works for a judge saying "teacher moving to UX": the Jump card, Paths and coach run, and Doors need a kit id.
   - The Jump card and the discretion toggle.
2. **S2 Your map.**
   - Left: Doors (trust pill, last contact, reason chips with their source fields, blocked-path note, discretion banner).
   - Right: Paths (verdict cards, dated stage rows, Route strip).
   - Top: the verified-claims counter.
   - Bottom: a source badge, "200-person kit" or "Nova Recruiter (staging, fetched <time>)", plus "anonymised paths, not contactable".
3. **S3 Write it yourself.** Draft box, fact chips, the P25 checklist (shared tie or origin, ask in line 1, proof you read their work, not a pitch), the target's own P25 quoted, margin notes and a Review button. There is no field for rewritten text.
4. **S4 Bridge inbox** at `/bridge/R029`, on a second device. Requester card, message unedited, vouch-line box, Accept / Not now, cap meter and the give-back line.

### 5. Data used

**Kit tables and fields**
- `respuestas`: `id`, `edad_rango`, `ciudad`, `rol_actual`, `trayectoria`, `p09`, `p11`, `p12`, `p22_puede_ayudar`, `p22_tema_mentoria`, `p23_contratando`, `p24_mensajes_mes`, `p25_que_te_hace_contestar`, `p26_empresas_objetivo`.
- `historial_laboral`: `persona_id`, `orden`, `empresa_id`, `empresa`, `area`, `ciudad` ("Extranjero (...)" gives the returnee flag), `puesto`, `inicio`, `fin`, `actual`.
- `relaciones`: `persona_a`, `persona_b`, `tipo_relacion`, `desde`, `ultimo_contacto`, `cercania`, `confianza_para_pedir_ayuda`.
- `empresas`: `empresa_id`, `nombre`, `descripcion`, `area`. Used to resolve P26 targets and for the discretion filter.

**Derived files**
- `jumps.json` seeds the Jump card and the eval.
- `twins.json` is the baseline the judge visibly beats, never presented as the truth.
- `interviews.json` supplies the slide quotes.

**What the kit proves**
- **The pain:** 125 of 200 have nobody they would dare ask (ANALYSIS section 6).
- **The break:** 22 of 30 area-changers can reach someone in their target area within two hops, but only 2 of 30 start that path with someone they would dare ask (CAREER_CHANGE section 3, n = 30).
- **Unseen doors:** 37 of 93 changers have at least one "Sí" tie.
- **Reply rules (P25, of 200):** shared tie 81, ask stated up front 51, paying it forward 40, proof of reading 31.
- **Supply:** 200 of 200 can mentor; 109 offer introductions.

**What Nova Recruiter adds**
- Credible twins at scale for the same direction of jump (consulting into energy, US returnee, 25-34). The kit has only one partial twin for her.
- Insiders at her targets, which the kit lacks.
- Nova profiles are evidence, never contacts.

**Kit-alone mode is the default.** Tonight, run the searches from Claude Code and save the results to `data/nova_fixture/R026.json`, which is git-ignored. No real names on the projector. The live MCP is a toggle, only if the OAuth spike passes.

### 6. Claude per step

| Step | Model | Mode | Guard against the named failures |
|---|---|---|---|
| Jump card | `claude-haiku-5-5`, effort low | `output_config.format` JSON schema; every field is `{value, evidence_quote}` or null | Cannot invent: a field without a quote stays blank. Haiku has no server-side fallback, so a refusal shows an empty, editable card. |
| Twin judge | `claude-sonnet-5-5`, effort low, `fallbacks: "default"` | One structured call per candidate, about 8 in parallel. Output: `verdict` (exact, partial or no), the 4 dimensions (direction of jump, age band, abroad return, starting field) plus city, `matches[]`, `mismatches[]`, `cites[{table,id,field}]` | Reads dated stages. A shared skill keyword alone must return "no" (R058's complaint). The parallel calls stand in for an agent trace with no loop latency. |
| Door reasons | Scores in code; `claude-sonnet-5-5` writes 2 sentences | Structured output, each claim with `{table,id,field,quote}` | The scores are reproducible; Claude only explains them. |
| Claim verifier | Deterministic code | n/a | Every quote must exist in its cited field. "Works at" fails when the stage has `actual = No`, which is the R029 trap. Unresolved claims are dropped before display. Every claim traces to a field (constraint 6). |
| Draft coach | `claude-sonnet-5-5`, effort low, `fallbacks: "default"`; `claude-opus-5-5` only if the spike shows Sonnet missing the planted claim | Streamed NDJSON: `{span, type: cut \| add_fact \| ask \| claim_check, text (25 words or fewer), cite?}` | No rewrite field, so no ghostwriting (constraint 3). `claim_check` marks each claim as supported, partial or unsupported against the records. Rubric: global P25 plus the target's own P25. |
| Request card, bridge view | None | Template of her text plus verified chips | No AI-written text in anything sent. |
| Call brief (stretch) | `claude-sonnet-5-5` | Streaming | Built only from the two records and the differences from the twins. |
| Offline eval | `claude-opus-5-5` as judge | Batch script | 12 drafts plus adversarial cases: R029-at-Enercia, R166 as twin, "write it for me", the R112 discretion case. The pass rate goes in `docs/EVAL.md` with its n. |

**Rules that hold everywhere:**
- **Discretion runs in code before any model call (constraint 5).** Anyone with a current stage at the user's current employer is removed.
- **Cache every call**, keyed by a hash of input, model and effort.
- **Replay mode:** on an API error or a call over 20 seconds, serve the cached run with a visible "cached" badge.
- **Retire the starter's opener.** Delete the "one-line opener the member could send" in `src/app/api/match/route.ts`; it is ghostwriting.

### 7. Five-minute demo

| Time | Beat |
|---|---|
| 0:00-0:35 | **Problem.** Lucía's quote and "15 messages, 4 replies, 1 coffee". Slide number 1. |
| 0:35-0:55 | **S1.** Type her sentence live. The Jump card appears; discretion is on. |
| 0:55-2:00 | **S2.** The judge cards resolve: "the area matcher said R150, R166 and R177 are twins". Claude keeps R150 as partial (consulting into industry, same age band, but steel engineering in Bilbao) and rejects R166 (administrative work since 2005, Murcia). Nova cards add the credible twins. R022 is blocked, with the reason. **Line: "Lucía forgot her best door."** Claudia appears: "Sí", Enercia legal 2020-09 to 2021-02 (ended), mentors in energy regulation. The counter shows all claims verified. |
| 2:00-3:20 | **Wow, S3.** Paste: "Hola Claudia, espero que estés genial. Sé que trabajaste varios años en Enercia, ¿me ayudas a conseguir trabajo allí?" The notes flag three things (list below). Click "Write it for me": Claude asks questions instead. Lucía edits in her own words and the checklist goes from 1 of 4 to 4 of 4. **Line: "Claude caught a false claim before she sent it, and the message is still hers."** |
| 3:20-4:10 | **S4.** A teammate's phone is Claudia's inbox. She sees who is asking, types her own vouch line and accepts. Lucía's screen flips. |
| 4:10-5:00 | **Business and traction.** Who pays, "N people from other teams tried it since Saturday 18:00", next steps. |

The three coach notes in the wow beat:
- "Varios años en Enercia" is unsupported: her record shows 2020-09 to 2021-02.
- Generic opener with no personal detail, and no ask in line 1. Claudia's own rule (P25) is "Que vaya al grano".
- `add_fact` chip: "You consulted for the energy sector at Nubeca, 2020-2023."

**The 3 slide numbers**
1. **22 of 30 vs 2 of 30.** Of the 30 changers whose target is another area, 22 can reach someone who moved into it within two hops, but only 2 start that path with someone they would dare ask. Base: area level, kit of 200, `twins.py`.
2. **76 of 159.** Of the 159 who explain what they do with AI-looking messages (P21b), 76 delete or archive them unread. That is why Claude coaches and does not write.
3. **34 of 93.** That many changers would pay, 19 of them at most 10 EUR a month (P18). Changers are the funnel, not the revenue. Next to it, labelled as Nova's claim (kickoff 07:20, no base): referred candidates are about 13x more likely to be hired, and 95% of hires at Nova's clients do not come from published jobs.

### 8. Business

**Who pays: hiring companies, through "Open Doors".**
- A hiring team lists up to 8 employees as open doors, within a monthly quota it controls.
- It gets a consented, opt-in view of changers who held calls with its people.
- It never sees request texts, which meets R026's "never tell my employer" and R051's "no steering".
- Price hypothesis: 390 EUR a month per team. Validate it Saturday with 3 conversations (Nova staff, recruiters in the building).
- **Why they pay:** referral-quality candidates (Ramon's 13x and 95%); 32 of 200 in the kit are hiring now or within 6 months (P23).

**Nova:** distribution and a member benefit, as a consent and vouching layer on top of Recruiter (CAREER_CHANGE section 5, item 7).

**Changers:**
- The first ask in flight is free. A Search Pass at 9 EUR a month is pausable and runs only while searching.
- Base: 34 of 93 would pay, 19 of them at most 10 EUR; 10 more only if their company pays. R047 would not pay.

**Why now:** AI made outreach free (91 of 200 get AI-looking messages often), so trust is what remains (Ramon). Recruiter's 800M+ profiles make twin search by trajectory possible.

**Churn answer:** changers leave by design. The asset that stays is the pool of vouched bridges and former changers.
- "Return the door": 2 calls a month, give-back taken from P22. 40 of 200 reply to pay it forward.
- Capacity is small by nature (R181: 1-2 calls a month, R170: 2-3), so the cap is a feature.

**First 100 users, Madrid:** 40 doors and bridges, then 60 changers.
- Sources: the teams in this building (Saturday), Nova's community, and one alumni or professional association. Alumni was R026's top channel, and R047 suggested an association.

### 9. Build plan to Sun 15:30

**Roles:**
- **A:** Claude calls, prompts, eval.
- **B:** data loader, door scoring, discretion, verifier, state store.
- **C:** 4 screens, streaming, polling.
- **D:** Nova fixture and OAuth spike, slides, traction, video. With 3 people, B takes the Nova fixture and C takes the slides.

| Block | Work | Demo-ready checkpoint |
|---|---|---|
| Fri 21:00-23:00 | Both spikes below. B: loader and `GET /api/doors?id=R026`. C: skeleton of the 4 routes with mock data. Delete the starter opener. | 22:45: `/api/doors?id=R026` returns R029 and R170 with resolving `field_ref`s plus the R022 note. The coach CLI flags the Enercia claim on the planted draft. `data/nova_fixture/R026.json` saved. |
| Sat 09:00-13:00 | S1 and S2 on real endpoints, parallel judge calls, verifier counter, discretion filter (tested on R112). D: OAuth connector spike 09:00-09:45, then drop it if it fails. | S1 and S2 run end to end for R026 and for any R-id. |
| Sat 13:00-18:00 | S3 streaming coach, S4 inbox, state in `data/state.json` with 1.5 s polling, free-text mode, cache and replay. | 18:00: full loop on two devices, shown to someone outside the team (first outside test at 17:00). |
| Sat 18:00-22:00 | Traction: at least 8 people from other teams run their own case; log quotes and what the coach caught. Eval run. 3 Open Doors pricing conversations. Video v1 before 22:00. | Traction and eval numbers logged with their n. |
| Sun 09:00-12:00 | Fixes, cache every demo input. Call brief only if everything else is green. | Freeze at 12:00. |
| Sun 12:00-15:30 | 5 slides (problem, user, product, business, next steps), final 1-minute video, 3 timed rehearsals. | Submit on BuilderBase by 15:00; demos start 15:30. |

### 10. Cut list

- Accounts and auth: a persona picker only.
- Any endpoint that writes the message, including the starter's opener. No automatic sending.
- Real LinkedIn, email or calendar sending: a Copy button and an internal request only.
- A multi-turn agent tool loop: parallel judge calls instead.
- A graph visualisation beyond the door list.
- Vector DB or embeddings: 200 people fit in context.
- Payments and the Open Doors dashboard: one slide, plus a counters strip only if time allows.
- Hidden-job radar, events, feed, chat, co-founder matching.
- Three-hop paths, and contacting Nova twins: they are evidence only.
- Live matching for all 93 changers: 3 checked demo cases plus free text.
- A database or cloud deployment: local `next start` plus a tunnel.
- Mobile polish beyond the bridge inbox on a phone.
- The call brief and live Nova MCP are stretch goals and are dropped first.

---

### Decisions for the team tonight

1. **Spine: build Firstline with the grafts in this spec, not Puente's Opus tool loop?** Recommend yes. Same jury story, about half the build risk.
2. **Hero: R026 Lucía or R047 Amparo?** Recommend R026. She has two "Sí" doors and a verifiable false-claim trap. R047's only tie is a "Quizá" backend developer, so her demo would rest on Nova.
3. **Hosting: local `next start` with a tunnel and a JSON state file, or Vercel with a hosted key-value store?** Recommend local plus tunnel. It keeps the kit data off public hosting, survives refreshes, and still lets other teams try it. Keep the LAN address as a fallback for the second device.
4. **The payer on the business slide: hiring companies (Open Doors) or changers (subscription)?** Recommend hiring companies, with changers as the funnel. The data says changers pay little (34 of 93 would pay at all), and R047 points to companies.
5. **Live Nova connector: attempt it at all?** Recommend yes, but only one person, Sat 09:00-09:45. The fixture is the default, and the slide says "staging, pre-fetched" either way.

### Spike first

1. **Does the coach catch the false claim and refuse to write the message? (45 minutes, person A, tonight.)** The wow depends on it.
   - Build the coach prompt and NDJSON schema with `claude-sonnet-5-5` at low effort.
   - Run 10 times on each of 3 inputs: the planted Enercia draft, a "write it for me" request, and a clean, good draft.
   - **Pass:**
     - The Enercia claim is marked unsupported in 10 of 10 runs.
     - No note contains a sendable sentence.
     - The clean draft gets no `claim_check` false alarms in at least 9 of 10 runs.
     - The first note arrives in under 4 seconds.
   - **If it fails:** rerun on `claude-opus-5-5` at low effort. If latency fails, add a deterministic claim pre-check in code and let Claude only phrase the note.
2. **Does Nova Recruiter return credible twins for her jump? (60 minutes, person D, in Claude Code.)**
   - Run 5 searches: strategy or operations consultant moving into strategy or sustainability at an energy company, Spain, 25-34, with a stage in the US.
   - Save the top 10 with their dated stages to the fixture and run the twin judge on them.
   - **Pass:** at least 2 verdicts of "partial" or better, with dated stages, and no real names in the fixture.
   - **If it fails:** the Paths panel says "kit: 1 partial twin (R150); Nova: none credible for this jump". The demo still runs through Claudia, and Nova moves to "next steps" on the slides.
   - In the last 15 minutes, note how Claude Code got its OAuth token. That is the input for the Saturday 09:00 connector spike: `mcp_servers` with `authorization_token`, plus an `mcp_toolset` entry, beta `mcp-client-2025-11-20`.
