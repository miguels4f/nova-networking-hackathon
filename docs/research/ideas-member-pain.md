Source: research workflow run 2026-12-11 (web research, raw notes). Treat figures as company marketing unless a source says otherwise.

# Four member-pain ideas for the Nova networking hackathon

## Assumptions shared by all four ideas

**Dataset and API fields.** The only public description of Nova's search data is the Recruiter page. It lists experience, skills, education, inferred attributes, contact channels, match scores and a "Talent Score" (https://novatalent.tech/nova-recruiter).
- That page does not list location. It also says the public API is not yet available (same URL), so the hackathon API is probably event-specific. I found no public description of it.
- I therefore assume a person record has free-text experience (title, company, dates), skills, education, and perhaps a headline and location. I assume the API takes a natural-language or filter query and returns ranked records.
- Every idea below keeps working if the API is only a keyword or filter search. Claude then does the query expansion and the ranking.

**Judging.** No criteria are published for this event. A third-party copy of a comparable Claude event's rules weights Demo 30%, Impact 25%, Claude use 25% and Depth 20% (https://huggingface.co/datasets/introvoyz041/postvisit/blob/main/data/docs/hackathon-rules.md). That copy was not checked against the original.

**Eval step.** Anthropic's winner posts show measured results: "74% to 81%" and "81.3% predicted vs 83.8% actual" (https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon, https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon). Each idea therefore includes a small, cheap eval step.

**Pre-existing code.** No rule is published for this event. The safe default is to prepare ideas, accounts and synthetic test data, and to bring no project code (https://guide.mlh.com/general-information/judging-and-submissions/rules-for-your-hackathon).

**Privacy.** The dataset terms and GDPR rules are unknown (open question 8 in the event research). Every idea is built so that no message is sent and no person is contacted without a human clicking approve.

---

## Idea 1: Landing Month

**One-liner.** A 30-day plan for a new arrival in a city: who to meet, in what order, and why each one will say yes.

**Who it serves and the pain.** A Nova member who just moved from Berlin to Madrid to join a scale-up as head of data.
- They know nobody in their field locally. Nova's directory spans 30+ cities with Madrid named (https://www.novatalent.com/), and Gravity pairs members one-to-one weekly, but only for the first 3 months (same page).
- They do not need one introduction. They need a sequenced first month so they stop being a stranger.

**Core loop.**
1. The member states their situation in free text or by voice: role, goals, what they can offer, and available evenings.
2. A Claude agent runs 5-10 searches through the API. It looks for people in the target city across four roles: a peer, a one-step-ahead mentor, a connector, and someone who recently made the same move.
3. Claude builds a 4-week meeting ladder: 6 people, ordered so that early meetings produce warm context for later ones ("meet A in week 1 because A knows B").
4. For each person it writes a "why you, why now" card that cites profile evidence, plus a "reason to say yes" written from the other person's side.
5. The member approves a draft, and the plan updates after each meeting (met, skipped, no reply).

**Dataset and API use.** It assumes location or city, current role, skills, and experience history with dates. If location is missing, Claude infers the city from the company and role text and says so on the card. If the API only returns keyword hits, Claude runs many narrow queries and merges the results.

**Claude's role.**
- It runs an agent loop with tool use against the search API, deciding which query to try next from what came back.
- It does structured extraction of "has made a similar move" from experience histories.
- It ranks the candidates and explains each ranking.
- It plans the ordering across the four weeks, which needs reasoning about dependencies.
- It drafts messages written from the receiver's point of view.
- An LLM is essential because the matching signal is free-text career history, and the plan needs judgement, not a similarity score.

**The 3-minute demo.**
1. A teammate plays the new arrival and speaks 20 seconds of context.
2. The screen shows the agent's live search trace: queries, hits, discards.
3. A 4-week ladder appears, with each person's card showing the evidence from the dataset.
4. The presenter clicks one card and the "reason to say yes" draft appears. It reads: "You moved from Lisbon to Madrid in 2022, and they are about to do the same."
5. The presenter marks person 2 as "no reply" and the plan visibly re-orders.
6. Final slide: an eval showing how often an independent Claude judge, given the card evidence alone, agreed the match was plausible.

**MVP scope (3-4 people, about 40 hours).**
- In: the agent loop with 3 tools (search, get profile, draft), a card UI, the ladder, one re-plan step, and the eval on 20 synthetic arrivals.
- Faked or cut: the calendar integration, real sending (copy-to-clipboard only), voice input (typed is fine), and multi-city support (only Madrid).

**Generic pieces to prepare before the brief.**
- A tool-use agent skeleton pattern, written as prompts and notes rather than code.
- A rubric for an LLM judge of match plausibility.
- 20 synthetic arrival personas, written by hand, with expected good matches.
- A card layout sketch.

**Main risks and mitigation.**
- Privacy: the cards expose profile data. Show only fields the dataset terms allow, and use synthetic or consenting profiles in the demo.
- Data quality: if location is absent the idea weakens. The fallback is to pivot to "first month in a new role or industry", which needs no location.
- Demo failure: record a fallback video of one full run, and cache the API responses for the demo persona.

**Why it is not a tired idea.**
- It is not a chatbot that suggests people (tired idea 1) and not event matchmaking (4). The output is a sequenced plan, not a recommendation list. Happenstance returns "ranked people, with the path to each person" (https://happenstance.ai/about), and nothing found plans across time.
- It uses the "reason to say yes" angle that the prior-art research flags as underserved.

---

## Idea 2: Path Twins

**One-liner.** Find the three people who made your exact career jump 12 to 24 months ago, and what they did differently.

**Who it serves and the pain.** A Nova member, an ML engineer with 6 years of experience, who wants to become a founder or a staff engineer within a year.
- Mentoring is included only for the first 3 months (https://www.novatalent.com/).
- Generic mentor matching is mostly form-based and programme-based (the prior-art research marks this as its own inference). The member cannot tell which advice comes from someone who just did the same jump.

**Core loop.**
1. The member names a target role or situation ("from IC engineer to founder of a deep-tech startup").
2. Claude searches the dataset for people whose histories contain that transition, using the search API for candidates and its own extraction to confirm the transition.
3. Claude builds a structured "transition table": role before, role after, months between, skills gained, and gaps in the middle (for example a master's degree, or a job at a particular type of company).
4. It shows three "twins" who completed the jump, three "peers" mid-jump, and a short list of "forks" (the two or three decision points where the paths split).
5. For each twin it prepares five questions the member should ask, grounded in the table. The member requests an intro through a human-approved draft.

**Dataset and API use.** It assumes dated experience entries (title, company, start, end) and skills. If dates are missing, Claude orders the roles by text and flags lower confidence. The Talent Score and match scores, if exposed, are used only as a tiebreaker. It does not rely on them, since Nova does not explain them (https://novatalent.tech/nova-recruiter).

**Claude's role.**
- It does structured extraction: it turns messy, free-text histories into a typed transition schema, with a confidence value and the source sentence for each field.
- It clusters transitions and finds the forks.
- It generates grounded questions.
- An LLM is essential because "made the same jump" is a semantic judgement across wildly varied titles. A keyword match on "founder" would miss most of the true twins and include many false ones.

**The 3-minute demo.**
1. The presenter types "IC engineer to founder in under 2 years".
2. A transition table builds live. Each row links to the evidence text in the profile.
3. The map highlights the fork: "4 of 5 twins joined an early-stage startup first, none went straight out."
4. The presenter clicks a twin, and five tailored questions appear.
5. Finish with the measured result. A teammate hand-labels 30 profiles as twin or not twin, and the slide shows Claude's precision and recall against that, next to a keyword baseline. This echoes the measured-improvement pattern in the winner posts.

**MVP scope (3-4 people, about 40 hours).**
- In: the transition extraction schema, the table and fork view, the question generator, and the 30-profile eval.
- Faked or cut: the intro-sending flow (a draft only), the live peer-in-transition ranking (a static top 3), and any mentor-availability data.

**Generic pieces to prepare before the brief.**
- A hand-written JSON schema design for career transitions.
- A labelled-eval protocol (how to label, how to score) and a spreadsheet template.
- A prompt-testing checklist for extraction with confidence values.
- A set of fictional career histories to test extraction.

**Main risks and mitigation.**
- Privacy: the tool shows named people's career paths. Show aggregate forks first and individual cards only on click, and use only data the event terms permit.
- Data quality: sparse or undated histories make the extraction unreliable. Show a confidence value and say plainly when evidence is thin.
- Demo failure: pre-run the extraction on the demo population and keep the extractions cached.

**Why it is not a tired idea.**
- It is talent-pool navigation, not person search. This is angle 4 in the prior-art research: "who could become X in 6 months."
- The output is a map of paths, not a list of people, which a chatbot (tired idea 1) or a swipe (2) cannot give.
- LinkedIn's AI search is a search box that returned results that did not fit the query (https://techcrunch.com/2025/11/13/linkedin-adds-ai-powered-search-to-help-users-find-people).

---

## Idea 3: The Missing Seat

**One-liner.** Describe an idea and Claude finds the two people who complete your founding team, and flags where you will clash.

**Who it serves and the pain.** A Nova member, a strong backend engineer with a hardware-adjacent idea, who has no co-founder and no designer. Everyone she knows is in her own role, and she does not know what she is missing.

**Core loop.**
1. The member describes the idea and her own strengths in a few paragraphs.
2. Claude lists the capabilities the project needs, finds the gaps in her own profile, and states the gaps as roles ("hardware lead with production experience", "go-to-market with B2B sales in industrial").
3. A search agent finds candidates for each gap. It retrieves them, then assembles a set rather than a list, scoring combinations for coverage and for overlap.
4. For each proposed trio, Claude runs a "pre-mortem": the most likely points of friction (two people who have each only led, no one who has shipped).
5. The member picks a trio and gets a one-page "why this team" brief for each candidate, to send with human approval.

**Dataset and API use.** It assumes skills, experience history and company types. It uses the "talent search" call once per gap. If the API returns only a single flat list, Claude does the set assembly itself from the pooled results. If skills are not structured, Claude infers them from experience text.

**Claude's role.**
- It decomposes the idea into capabilities, which is reasoning, not retrieval.
- It runs an agent loop that searches, evaluates coverage and searches again if a gap remains.
- It does structured scoring of team combinations, with a written explanation of each.
- It writes the pre-mortem.
- An LLM is essential because "complementary" is not a similarity score. A vector match returns people like you, which is the opposite of what a team needs.

**The 3-minute demo.**
1. The presenter reads a 30-second idea.
2. Claude shows the capability map, with the presenter's own coverage shaded and three gaps showing red.
3. The agent searches live. Trios appear, each with a coverage chart.
4. The presenter opens the pre-mortem of the top trio: "Two of three have only worked at large companies, so no one has been through a first-customer sale."
5. The presenter then changes one constraint ("must be in Madrid") and the trio re-forms.

**MVP scope (3-4 people, about 40 hours).**
- In: the capability decomposition, the gap-driven search loop, the trio scoring, and the pre-mortem.
- Faked or cut: the invitation flow, any availability or intent data (we cannot know who wants to co-found), and larger teams than three.
- A significant limit is that the dataset almost certainly does not say who wants to co-found. The demo should state this and present results as "people whose backgrounds fit", not "people who are available".

**Generic pieces to prepare before the brief.**
- A list of how startup-team gaps are usually described, as a prompt note.
- An LLM-judge rubric for "does this team cover the need".
- A pre-mortem prompt design.
- Five fictional startup ideas with expected ideal teams.

**Main risks and mitigation.**
- Privacy and consent: proposing a person as a co-founder without their knowledge is intrusive. The product shows candidates only as backgrounds, and nothing is sent without approval from both sides.
- Data quality: no intent signal. Present this as a limit and cut it in the pitch.
- Demo failure: team scoring can look arbitrary. Show the evidence for each score on screen.

**Why it is not a tired idea.**
- Almost all the prior art is 1:1, and group assembly is angle 5 in the prior-art research.
- Boardy's complaint was that some matches were "not fully relevant" (https://searchfunder.com/post/been-experimenting-with-boardyai-searchfunder-usecase, seen only via a search summary). This idea addresses that by showing the evidence, and it avoids the "superconnector" voice or iMessage assistant (tired idea 5).
- I did not find a co-founder-matching product in the prior-art research, but that is a gap in the research, not proof that none exists. Check this before pitching it as new.

---

## Idea 4: Warm Thread

**One-liner.** After a good first meeting, Claude remembers what you promised, finds a reason to reconnect, and keeps the give-and-take balanced.

**Who it serves and the pain.** A Nova member who is 4 months in and just lost the Gravity weekly matches and mentoring (they cover only the first 3 months, https://www.novatalent.com/). She had 12 good conversations, and by now she has followed up on two. People rarely get stronger connections from one meeting.

**Core loop.**
1. After a meeting, the member records a 30-second voice or text note ("promised to send the grant template, she is hiring a data lead, she likes climbing").
2. Claude extracts the commitments, open loops, offers on both sides, and personal context into a relationship record.
3. A weekly "thread review" scans the records and finds reasons to reconnect. A reason is a moment: a promised item is due, a skill in the dataset matches an open need, or a second person in the network should meet the first (a double introduction).
4. It scores the balance, so the member sees where she has only taken, and suggests a small "give" for each.
5. It drafts a short message in the member's voice for approval. The member sends it from her own account.

**Dataset and API use.** This idea depends least on the API. The dataset supplies the profile context, and the search API finds the third person for a double introduction ("this person is a data lead who fits her open need"). If the API is poor, the idea still works from the member's own notes, and the demo uses a handful of dataset profiles as the contacts.

**Claude's role.**
- It does structured extraction from messy spoken notes into commitments, offers and needs.
- It reasons over many records to find the moment worth acting on.
- It writes a message in the member's own voice, learned from two or three of her real messages.
- An LLM is essential because the record is unstructured speech and the value is in judgement about timing and tone. A reminder app can only fire a date.

**The 3-minute demo.**
1. The presenter speaks one 30-second meeting note live.
2. The record appears with the commitments highlighted.
3. A time slider jumps 3 weeks forward on a prepared set of 12 earlier meetings. The week's review shows 3 suggested reasons, each tied to a stored note and a dataset fact.
4. One suggestion is a double introduction: it finds a second member through the API and shows why both would want the meeting.
5. The presenter shows the give-and-take balance and approves one draft.

**MVP scope (3-4 people, about 40 hours).**
- In: the extraction of notes into records, the weekly review, the balance view and the draft step. For the double introduction, a single search call.
- Faked or cut: the real time progression (a slider over seeded data), calendar and email integration, and voice input beyond a simple transcribe-and-paste.

**Generic pieces to prepare before the brief.**
- A schema sketch for the relationship record, on paper.
- Three sample voice notes, written as text, for testing.
- A "write in my voice" prompting approach and a small test of how it reads.
- A written rule that no message is ever sent without a click.

**Main risks and mitigation.**
- Privacy: the notes hold personal observations about other people. Keep records local and per-member, and do not use real people's notes in the demo.
- Voice drift: the drafts could read as generic, which is the "AI slop" complaint (https://www.ibtimes.co.uk/linkedin-users-criticise-ai-generated-content-1832509). Keep drafts short and anchored in one specific memory.
- Demo failure: the time jump relies on seeded data. Present it plainly as a replay of a prepared history.
- The Boardy lesson applies: one user said Boardy treated trust as permission to email on their behalf (https://hackernoon.com/when-boardy-treated-my-trust-as-permission-to-send-an-email). This design never sends.

**Why it is not a tired idea.**
- It is the post-intro follow-through angle (angle 6 in the prior-art research). It is not AI-written cold outreach (tired idea 3), because every message goes to someone the member already met.
- Lunchclub-style meetings had little durable value after the first call. That is the research's inference, not a sourced finding.
- Event apps stop at the match (same research). This starts at the match.
- It also serves Nova's own interest. A one-time EUR 79 member needs a reason to stay engaged after the first 3 months (the Nova research marks this as inference).

---

## Ranking for the team (my view, not sourced)

1. **Path Twins** has the strongest measured result and depends only on the dataset, not on intent signals. It fits the "concrete, measured, tied to a real user" pattern of the winner posts.
2. **Landing Month** has the most visually clear demo, and the agent trace shows off Claude's tool use.
3. **Warm Thread** is the most distinct from the prior art and the most useful to Nova's business, but its demo is the most staged.
4. **The Missing Seat** has the sharpest "wow" but the weakest data. It is limited by having no intent signal.

All four should be re-checked once the brief reveals the actual dataset fields, the API terms and the judging criteria. The event pages I could cite are https://luma.com/claude-xmxw and https://vibecoding.app/ai-events/claude-community-nova-hackathon-reinventing-networking-2026-12. The research could not verify prizes, team size or the 100 EUR credit figure.
