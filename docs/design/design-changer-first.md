# FIRSTLINE: design from the career changer's worst moment

I read the BRIEF, CAREER_CHANGE, ANALYSIS, the kickoff tips, the starter code and the JSON, and wrote nothing to disk. Three flags before the design:

- **The kit's "twins" for R026 are not credible twins.** `twins.json` lists R150 (steel-mill process engineer, Bilbao), R166 (municipal clerk, Murcia) and R177 (foundation director, Valencia). They are matched at the level of the kit's 15 areas only. The kit proves the pain and the bridge structure, not the twin. The design is built around that gap.
- **The kit has no current insider at Lucía's target companies.** I checked R026's P26 targets (Enercia E022, Solenta E023, Lorvana E545). Five people in the kit ever worked at them, and all five have `actual = No`.
- **Three numbers below are mine, from a quick pass today.** They are 37 of 93, 71 of 93 and the zero insiders above. Re-run them with a script before they go on a slide.

## 1. Name and pitch

**Firstline.** It finds the one person in your network who can vouch for you and shows who already made your jump. Then it coaches you to write the first message yourself, so it is still yours when you hit send.

## 2. The user and the moment

**Lucía P., R026**: 25-34, Madrid, strategy consultant at a financial-regulation consultancy (Lenbedia, since 2025-12). She spent 3 years in the US and wants to move into energy. She is employed, so discretion matters.

Pain, P12: "Escribir a alguien que no ves desde hace cinco años para pedirle algo me da mucho apuro."

Interview R026: she wrote about 15 people, 4 replied and 1 accepted a coffee. She uses AI for her CV but writes her LinkedIn messages herself, "me daría mucho apuro que se notara".

The moment is the blank message box with her cursor blinking in it.

## 3. The core loop

1. **Say it in one sentence**, typed. Example: "Strategy consultant in Madrid, want energy, my network froze after the US." Firstline shows a Jump card (from, to, city, constraints, discretion on) and she confirms or edits it.
2. **See her map.**
   - **Doors:** one or two mutual contacts she would dare ask, each with the reason it is her door. For Lucía:
     - R029 Claudia: trust Sí, last contact 1-6 months ago. She interned at Enercia's legal department in 2020-09 to 2021-02 and is now a senior public and regulatory associate. In P22 she offers to mentor "especializarte en regulatorio de energía".
     - R170 Julián (Sí, contact this month), who knows R198 Beatriz, an industrial-SME recruiter hiring "ahora mismo" (the tie is Quizá, weak).
   - **Paths:** 3 trajectories of people who made her jump, from Nova Recruiter. The kit adds a note saying whether any credible twin exists among the 200.
3. **Write it herself.** The box starts empty. Beside it are Socratic prompts (why her, what did you read, what exactly is the ask in 20 minutes) and fact chips. A chip is a verified fact she may use, for example "Claudia interned at Enercia, 5 months, legal", and it supplies no wording. She types, presses Review, and margin notes stream in.
4. **Ask Claudia to vouch.** Firstline builds a request card from her own text plus verified facts, with no AI prose. Nothing is sent without her click.
5. **Claudia's side (the bridge).**
   - She sees who is asking before anything else: the profile facts, Lucía's own message, and what Lucía offers back (her P22 mentoring topic: going to the US after university and coming back to Madrid with no network).
   - She sees a monthly cap ("1 of 2 left"), a one-click "Not now" that gives the requester no reason, and a box to add her own vouch line.
   - Her accept flips Lucía's screen live.
6. **After the yes.** Lucía gets a call brief (stretch): 5 questions grounded in Claudia's record, plus what her profile lacks compared with the paths. At the end, "Who should I talk to next?" opens the next door. When Lucía lands the job, her seat flips to bridge (see section 8).

## 4. Screens

- **S1 Say it:** one box, a persona picker (R026 default, and any R-id), and the Jump card with its confidence.
- **S2 Your map:**
  - Left: Doors, with a trust pill, last contact, the "why this person" chips (each shows its source field on hover) and a "discretion on, no one from Lenbedia" banner.
  - Right: Paths, three cards with the dated stages, what is the same and what is different. One card is honest: "No credible twin among the 200."
  - Bottom: Nova badge, "anonymised paths, not contactable".
- **S3 Write it yourself:** the draft, the fact chips, the P25 triggers checklist ("shared place or origin", "ask in line 1", "proof you read their work", "not a pitch"), and margin notes. Each note names its issue type, quotes the span and asks a question or says cut. There is no rewrite field.
- **S4 Bridge inbox (Claudia):** the requester card, the message exactly as Lucía wrote it, a vouch-line box, Accept / Not now, the cap, and the reciprocity line.

## 5. Data used

- **`respuestas`:** `id`, `edad_rango`, `ciudad`, `rol_actual`, `trayectoria`, `cambios_recientes`, P9, P11, P12, P13, P22, P24, P25, P26. For P25, the global stats go to the coach rubric. A candidate's own P25 answer shapes what the coach asks about the draft.
- **`historial_laboral`:** `persona_id`, `orden`, `empresa`, `area`, `ciudad` (the "Extranjero (...)" values give the returnee flag), `puesto`, `inicio`, `fin`, `actual`. Dated stages are what make trajectory matching possible.
- **`empresas`:** `empresa_id`, `nombre`, `descripcion`, `tamano`. Used to resolve P26 targets and the discretion filter.
- **`relaciones`:** `cercania`, `confianza_para_pedir_ayuda`, `ultimo_contacto`, `tipo_relacion`, `desde`. This is the trust graph.
- **Derived:** `jumps.json` for the Jump card; `twins.json` only as a pre-filter, never shown as truth.

**What the kit proves:**
- The pain: 125 of 200 have nobody they would dare ask. Only 2 of 30 area-changers start the path with someone they would dare ask.
- The doors exist but are unrecognised: 37 of 93 changers have at least one "Sí" tie, and 71 of 93 have a "Sí" or "Quizá" tie (my count, to verify). Lucía has two "Sí" ties and had not seen either as a door.
- The reply rules (P25) and the mutual-contact structure.

**What Nova Recruiter adds:**
- Real twin trajectories at scale (consulting to energy, returned from the US).
- Insiders at the target companies, who are missing from the kit.
- Honest market information.

Nova profiles are anonymised, so they are evidence and never contacts. The 200-person kit alone still runs the whole loop: the Paths panel shows "no credible twin here" and still routes through Claudia.

**Offline fallback for Nova.** Run 5 searches for Lucía in Claude Code tonight and save them as a JSON fixture in the git-ignored `data/` folder. The app reads that fixture. Live MCP is a toggle, only if the OAuth spike succeeds.

## 6. Claude's role per step

| Step | Model | Output | How it avoids the named failures |
|---|---|---|---|
| Jump card | claude-haiku-5-5 | Structured JSON; every field carries the user's `evidence_quote` or is null | Cannot invent: an unquoted field is blank |
| Door ranking | claude-sonnet-5-5 | Structured JSON; each reason has a `field_ref` such as `R029.historial[0]` | Code resolves every ref and drops claims that do not resolve |
| Twin judging | claude-sonnet-5-5 | Structured JSON: yes / partial / no, plus the 4 dimensions (direction of jump, age band, abroad return, starting field) | Reads dated stages, not keywords. A match on a skill term alone must return "no" |
| Draft coach | claude-sonnet-5-5 | Streamed NDJSON, one note per line: `{span, type: cut / add_fact / ask / claim_check, text ≤ 25 words}` | No rewrite field, so it cannot ghostwrite. A `claim_check` marks each claim supported, partial or unsupported against the records |
| Request card | none | Template of her text plus verified chips | No AI prose |
| Call brief (stretch) | claude-sonnet-5-5, streaming | 5 questions plus profile gaps | Grounded in the two records and the path deltas |

The rest of the safeguards:
- **Discretion is in code, not in a prompt.** Anyone whose history includes the user's current employer is removed before the model sees the data.
- **Opus is not in the hot path.** Use claude-opus-5-5 offline as a judge for a 12-draft eval (planted fabrications and a "write it for me" bait). That gives a defensible technical-depth point.
- **The starter `route.ts` asks for "a one-line opener the member could send". That is ghostwriting and the interviews reject it. Delete it.**

## 7. The demo (5 minutes)

- **0:00-0:40, the problem.** Lucía's quote, then the slide numbers.
- **0:40-1:10, S1.** Type her sentence live. The Jump card appears.
- **1:10-2:00, S2.** The line to deliver: "Lucía forgot her best door." Claudia appears with her Enercia internship and regulatory mentoring. Then the honest Paths panel.
- **2:00-3:30, the wow, S3.** Paste Lucía's real kind of first draft, in Spanish: "Hola Claudia, espero que estés genial. Sé que trabajaste varios años en Enercia, ¿me ayudas a conseguir trabajo allí?"
  - The margin notes flag three things:
    - "espero que estés genial" is the pattern 76 of 159 delete.
    - "varios años en Enercia" is unsupported: her record shows an internship of 5 months.
    - "conseguir trabajo" is a pitch, and there is no ask in line 1.
  - Lucía edits in her own words. The chips and the triggers checklist light up from 1 to 4 of 4.
  - **The sentence for the jury: "Claude caught a lie before she sent it, and the message is still hers."**
- **3:30-4:30, S4.** A teammate on a second window or device is Claudia. She sees who is asking, adds a vouch line and accepts. Lucía's screen flips live to the call brief.
- **4:30-5:00, business and close.**

**The 3 numbers on the slides:**
1. 76 of 159 who explain (P21b) delete or archive AI-looking messages unread.
2. 2 of 30 area-changers start the path with someone they would dare ask, while 22 of 30 reach a person who made the move within two hops. Label it "area-level, kit of 200, `twins.py`".
3. 95% of hires at Nova's clients do not come from published jobs, and referred candidates are about 13x more likely to be hired. This is Ramon's claim (kickoff 07:20), not ours.

## 8. Business

- **Payers:**
  - **Changer:** 10 EUR a month, only while searching, with a pause button. Of the 93 changers, 34 would pay (19 up to 10 EUR, 13 at 10-30, 2 above 30), and 10 more only if their employer pays. R047 would not pay.
  - **Hiring companies:** they pay for vouched, referral-quality candidates. I would test 99 EUR a month per hiring team or a success fee well under an agency fee. These prices are unvalidated hypotheses.
  - **Nova:** a member benefit and distribution, and a consent layer on top of Nova Recruiter.
- **Why now:** AI made outreach free, so trust is what is left (91 of 200 receive AI-looking messages often, and Ramon's kickoff argues the same).
- **First 100 users:** seed supply first, 40 bridges and then 60 changers. Bridges join to pay it forward (40 of 200 reply for that reason, and all 200 can mentor), and each brings one changer. Start in Madrid with Nova's community and the other teams in the building.
- **Churn answer:** changers leave after they move, so they are not the business. The asset that does not churn is the pool of vouched bridges. On landing, the changer's seat flips: their path becomes an opt-in twin card, capped at 1-2 calls a month, with give-back chosen from their P22. The recurring revenue is the hiring side.

## 9. Build plan to Sun 15:30

Roles for a team of 3-4: frontend, Claude and API, data and graph, and pitch, testing and slides (the data person covers that if there are only 3).

**Fri 21:00-23:00. Checkpoint: a terminal demo works.** `GET /api/doors?id=R026` returns Claudia and Julián with `field_ref`s, and the coach CLI catches the planted lie on 3 test drafts. Spikes, in this order:
1. Structured output and streaming with the three model names (30 min).
2. Nova MCP from Claude Code: 5 searches for Lucía's jump, saved as a fixture, and a judgement of whether the twins are credible.
3. The MCP connector with an OAuth token from the web app, boxed to 45 min, with the fixture as the default if it fails.

**Sat 09:00-13:00. Checkpoint: S1 and S2 run on real endpoints.** Persona picker, Jump card, doors with chips, discretion filter and paths from the fixture.

**Sat 13:00-18:00. Checkpoint: end to end by 18:00.** S3 with the NDJSON coach, S4 with two windows, and server state that survives a refresh (use a local JSON file or SQLite). A free-text profile must also work, so a judge can say "I am a teacher moving to UX". At 17:00 run the first test with another team.

**Sat 18:00-22:00. Checkpoint: traction.**
- Get at least 8 people from other teams to run their own case, and record quotes and what the coach caught.
- Run the 12-draft eval.
- Build the call brief if time allows, and record a first 1-minute fallback video.
- Add a replay mode that serves recorded Claude responses if the API dies in the room.

**Sun 09:00-12:00. Checkpoint: freeze at 12:00.** Fixes only, the 5 slides, and the final video by 11:00. After 12:00, only config changes and rehearsal, 3 timed runs. Submit by 15:00.

**Riskiest unknowns:**
1. Whether Nova returns credible twins for consulting to energy.
2. The OAuth connector from the web app.
3. Whether the coach reliably refuses to ghostwrite and catches fabrications.
4. Two-window state. In-memory state does not survive serverless deployment, so demo from a local server (plus a tunnel for other teams) or use a hosted key-value store.
5. Coach latency, which should stay under 6 seconds with a manual Review button, not keystroke-by-keystroke.

## 10. Cut list

- Accounts or auth.
- Any message-generation endpoint, including the starter's "one-line opener".
- Real sending to LinkedIn or email: a Copy button and an internal request only.
- Graph visualisation, feeds and chat.
- Vector DB or embeddings: 200 people fit in context.
- Payments: a pricing slide only.
- Hidden-opportunity radar and events.
- LinkedIn scraping.
- Three-hop paths.
- The employer dashboard: a slide only.
- The call brief and live Nova MCP are stretch goals and go first if time runs short.

Files read (all under `D:/life/hackathons/nova anthropic dec 2026/nova-networking-hackathon/`):
- `docs/BRIEF.md`
- `docs/CAREER_CHANGE.md`
- `docs/ANALYSIS.md`
- `docs/DECISIONS.md`
- `docs/kickoff/KICKOFF_TRANSCRIPT.md`
- `src/app/api/match/route.ts`
- `src/lib/claude.ts`
- `src/app/page.tsx`
- `data/kit_hackathon_networking/json/`
- `data/analysis/`