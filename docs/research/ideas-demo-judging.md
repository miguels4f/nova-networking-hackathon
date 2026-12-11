Source: research workflow run 2026-12-11 (web research, raw notes). Treat figures as company marketing unless a source says otherwise.

# Four demo-first ideas for the Claude Community x Nova Hackathon

## How I read the judging

No judging criteria were found for this event. Prizes, demo length and submission format were not found either (https://luma.com/claude-xmxw). The only public rubric I have is a third-party copy of the Built with Opus 4.6 rules. It weights Demo 30%, Impact 25%, Opus Use 25% and Depth & Execution 20% (https://huggingface.co/datasets/introvoyz041/postvisit/blob/main/data/docs/hackathon-rules.md). That copy is unverified and may not apply here. I treat it as a proxy.

Anthropic's winner posts say judges picked projects that were concrete, measured and tied to a real user. Examples are Medkit, where an agent grades clinician training against guidelines (https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon), and Tekton, where verifier sub-agents graded the output and all 20 tests passed (https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon). Those posts state what the projects were, not why they won.

Design rules for all four ideas:

- One live path that cannot break, with a recorded fallback.
- Claude does the work in an agent loop with tools and a verifier, not a single prompt.
- Every output cites the dataset field it came from.
- One number is shown in the demo (a measured score, a coverage figure, or a time saved).

## Shared assumptions about the unknown API

Nothing public describes the hackathon API. The only public statement is that Nova Recruiter's public API "is not yet available" (https://novatalent.tech/nova-recruiter). The Recruiter page lists these profile fields: experience, skills, education, inferred attributes, contact channels, match scores and Talent Score. Location is not explicitly listed (same page). Nova describes member-profile fields nowhere I could find.

All four ideas therefore:

- Assume a `search(query or filters) -> list of profiles` call.
- Assume each profile has free text or structured experience and skills.
- Use a thin adapter layer, so a different API shape costs about an hour.
- Fall back to the provided dataset file if the API is slow or limited.

## Idea 1: Crew

**One-liner:** Describe a mission; a Claude agent assembles a complementary team of Nova talent, with proof for each role.

**Who it serves and the pain.** A Nova member in Madrid has just decided to start a climate-hardware company and has a co-founder but no team. Nova search returns individuals. She has to guess which people fit together, and she cannot tell if she is missing a key role.

**Core loop**
1. The user states a mission in plain words.
2. Claude decomposes it into 4 to 6 roles with must-have skills. It marks the roles it is unsure of and asks at most two clarifying questions.
3. For each role, an agent calls the talent search API with several query variants and gathers candidates.
4. A composer step picks one candidate per role to maximise coverage and complementarity (skills that overlap too much are penalised). It gives a coverage score and names remaining gaps.
5. Verifier sub-agents re-read each pick's raw profile fields and flag any claim in the explanation that the data does not support. Unsupported claims are removed before display.

**Use of dataset and API.** It assumes free-text experience and skills per profile, plus ideally current employer and seniority. If the API returns thin profiles, role matching still works on skills and titles. If location is missing, drop the "same city" constraint and say so on screen. If there is no search call at all, load the dataset into memory and use embedding or keyword prefilter plus Claude ranking.

**Claude's role.** Claude performs mission-to-roles reasoning, which is open-ended and cannot be a form. It runs multi-query tool use per role and judges complementarity across a set, which is a set-level judgement rather than a per-person score. It writes grounded explanations, and it runs a separate verifier pass. Without the LLM there is no way to turn "build a climate-hardware team" into searchable roles.

**The 3-minute demo**
1. 0:00 to 0:20. The user types a real-sounding mission live.
2. 0:20 to 1:10. The screen shows the agent's plan and the parallel search calls, with the roles filling in. Two roles come back flagged "thin pool", which looks honest.
3. 1:10 to 2:00. The team appears as a lineup. Each card shows evidence quoted from the profile, and a coverage bar reads, for example, "5 of 6 roles covered, gap: regulatory affairs".
4. 2:00 to 2:40. The wow moment: the user says "swap the CFO for someone with startup experience, and keep the team under four countries". The team re-composes while the verifier panel shows it removing one unsupported claim.
5. 2:40 to 3:00. Close on the business case: the same loop works for a Nova Recruiter client building a project squad.

**MVP scope for 3 to 4 people, about 40 hours.** In scope: the agent loop with one role-decomposition prompt, a search adapter, a composer, a verifier pass, a single-page UI, and one fully rehearsed mission plus two backups. Cut or faked: saving teams, auth, outreach, and any optimisation beyond a greedy plus Claude reranking.

**Generic pieces to prepare before the brief**
- API keys and credit-budget tracking.
- A demo-recording setup and a fallback screen recording.
- A README skeleton listing libraries.
- A synthetic-persona test set and a 3-minute script template.
- A list of questions for the organisers.
- Ask first whether CLAUDE.md or other tooling may be brought. The rules are unknown, and the safe default is to bring ideas and accounts but no project code (https://guide.mlh.com/general-information/judging-and-submissions/rules-for-your-hackathon).

**Main risks and mitigation**
- **Privacy and consent.** Real member profiles on a projector. Ask the organisers whether personal data may appear in demos (question 8 of the research list). If not, blur the names and show only roles and evidence.
- **Data quality.** Profiles may be thin or the pool small for niche roles. Show "thin pool" openly rather than inventing a fit.
- **Demo failure.** API latency or rate limits. Cache the rehearsed mission's search results and keep a recorded run.

**Why it is not a tired idea.** It is not a chatbot suggesting people (tired idea 1) and not swiping or outreach. It addresses prior-art angle 5, set-level team assembly, where I could find no 1:1-only counterpart doing it. Almost all the prior art in the research is 1:1. The research draws that conclusion from its own search, so it could be incomplete.

## Idea 2: Second Call

**One-liner:** Turns every Nova introduction into a prepared first meeting and a tracked follow-through, so connections last past one call.

**Who it serves and the pain.** A Nova member in her first three months gets a weekly Gravity match. Gravity pairs members 1-on-1 for the first 3 months only, with no published matching method (https://www.novatalent.com/). She has the call, learns nothing she can use, and the thread dies. Lunchclub-style meetings show the same weak repeat value, though that cause is the research's own inference (https://www.articuler.ai/resources/compare/lunchclub-alternatives/).

**Core loop**
1. Before the call, Claude reads both profiles and writes a one-page brief: shared ground, three specific questions, and one thing each side could offer the other.
2. After the call, the member pastes or speaks her notes. Claude extracts commitments, open questions and a follow-up date as structured data.
3. Claude drafts the follow-up message for her to review, and sets nudges for both sides at timed intervals.
4. Each nudge checks the commitments and suggests a next step, such as a warm introduction to a third member found through the search API.
5. The thread score updates: did the commitments happen?

**Use of dataset and API.** It assumes profile text for both parties (experience, skills, education), and ideally a goal or interest field. The talent search is used in step 4 to find the third person. If goals are not in the data, Claude infers them from the profile and the member confirms with a click. If the API search is unavailable, step 4 picks from the dataset by local ranking.

**Claude's role.** Claude does structured extraction from messy notes, which a form cannot do. It drafts text, tracks state across steps, and uses tools (search, calendar stub, message stub) to act on commitments. It must also decide when a nudge is worth sending, which needs judgement about the specific commitments. Ranking by cosine similarity cannot turn "I said I'd send you the deck" into a reminder.

**The 3-minute demo**
1. 0:00 to 0:30. Two members' profiles are shown. A brief generates live, and the two questions Claude suggests are visibly specific to the pair.
2. 0:30 to 1:15. A 30-second role-played call is replayed as a short transcript.
3. 1:15 to 2:10. The wow moment: Claude pulls out 3 commitments, drafts the follow-up in the member's voice, and, because one commitment needs an expert nobody mentioned, searches the API and proposes a third person with a justification.
4. 2:10 to 3:00. A simulated "one week later" view. The nudge fires, shows which commitment lapsed, and suggests one next step. It ends on a thread-health panel.

**MVP scope**
- In scope: the brief, the notes-to-commitments extractor, the follow-up draft, one third-person suggestion, and a simulated clock for the nudges.
- Faked: the calendar, the call itself (a pre-recorded transcript, with live pasted notes as a bonus), and the message delivery.
- Cut: the mobile app, real notifications, and long-term memory beyond one thread.

**Generic pieces to prepare**
- A transcript-extraction test set built from invented conversations.
- A schema for commitments (who, what, due date).
- Accounts, recording and a script template.

**Main risks and mitigation**
- **Consent.** Notes about another person. Keep notes private to the member, send nothing automatically, and show a visible approve step. This addresses the overstepping complaint about Boardy (https://hackernoon.com/when-boardy-treated-my-trust-as-permission-to-send-an-email).
- **Data quality.** Sparse profiles give generic briefs. The extractor must quote the profile or say "no data".
- **Demo failure.** The live notes step may extract poorly. Rehearse with a fixed transcript and a safe fallback.

**Why it is not a tired idea.** It is prior-art angle 6, post-intro follow-through, where the research found event apps stopping at the match. It is not an intro maker (tired idea 5) or a cold-message writer (tired idea 3), and it keeps the member as the sender. Its business link for Nova is member engagement after the first three months, which is the stated inference in the research. It is inference, not a Nova statement.

## Idea 3: Glass Box

**One-liner:** A recruiter-search agent that asks clarifying questions, shows evidence per match, and scores its own rankings against a rubric.

**Who it serves and the pain.** A recruiter at a company using Nova Recruiter needs a senior data engineer in Spain. The Recruiter ranks by a proprietary "Talent Score" that the page does not explain (https://novatalent.tech/nova-recruiter). She cannot defend a shortlist to her hiring manager, and she cannot tell when a search was misunderstood. LinkedIn's AI search drew criticism for results that did not fit the query (https://techcrunch.com/2025/11/13/linkedin-adds-ai-powered-search-to-help-users-find-people).

**Core loop**
1. The recruiter pastes a job description or a one-line request.
2. Claude asks one or two clarifying questions, then shows the filters it inferred, which she can edit.
3. The agent calls the search API with query variants and gathers candidates.
4. A grader sub-agent scores each candidate against the stated criteria, one criterion at a time, citing the quote from the profile. A second verifier pass checks the citations.
5. She challenges any result ("why is this person above that one?") and the agent answers from the evidence. Final shortlist export.

**Use of dataset and API.** It assumes experience and skills text plus the API's own match score, if there is one. The plan includes showing Nova's score next to the explained score. If there is no native score, the demo shows only the explained one. If location is absent, it leaves location as an unverified criterion and says so.

**Claude's role.** Claude does criteria extraction, one-criterion-at-a-time judging with quoted evidence, a verifier pass and answering challenges. The LLM is essential because the value is the explanation and its audit, and a ranking function cannot give a justified answer to "why is she above him".

**The 3-minute demo**
1. 0:00 to 0:30. A real-sounding job request goes in. Claude asks one sharp question ("must they have managed a team?").
2. 0:30 to 1:20. A shortlist of eight appears, each row with green, amber or red criterion chips and quoted evidence.
3. 1:20 to 2:10. The wow moment: the recruiter clicks "why is she third?" and Claude answers from the chips. The verifier panel catches one claim that the profile does not support and strikes it, live.
4. 2:10 to 3:00. The scorecard shows a measured number: agreement with a small hand-labelled set of 10 to 20 profiles, labelled during the hackathon. The pitch is that this makes Nova's ranking auditable.

**MVP scope**
- In scope: the clarify step, the search adapter, the per-criterion grader, the verifier, the challenge box and the agreement score on a small hand-labelled set.
- Faked: export to an ATS and outreach.
- Cut: learning from feedback and multi-job projects.

**Generic pieces to prepare**
- Rubric-grading prompts as a plan, not as code.
- A labelling sheet template and an agreement-metric definition.
- A demo script template.

**Main risks and mitigation**
- **Privacy and fairness.** Judging people on inferred attributes risks bias. Restrict criteria to job-relevant evidence in the profile and state that sensitive attributes are never used. Ask the organisers about data rules.
- **Data quality.** Few labels, so the agreement number is small-n. Report n openly (the research asks that every measurement carry its conditions).
- **Demo failure.** The challenge step is live. Rehearse the two questions and keep a screenshot fallback.

**Why it is not a tired idea.** It is closest to tired idea 1, a chatbot that suggests people, so I flag that risk plainly. It differs in what it shows: the audit trail and the measured agreement, which map to angles 1 and 3 of the prior-art list (explainable matches and a refine loop). It also targets Nova's own stated gap, an unexplained score, and its B2B revenue side (https://www.eu-startups.com/directory/nova-talent/).

## Idea 4: Pathfinder

**One-liner:** Shows a Nova member the real career moves people like her made, and who made them.

**Who it serves and the pain.** A Nova member, an engineer three years into a Madrid scale-up, wants to move into product management in six months. Search tools find people. They do not show the routes between roles, so she has no idea which skills to add or who could tell her what worked.

**Core loop**
1. She states a target role and a timeframe.
2. The agent searches for members who made a similar move and reads their experience histories.
3. Claude extracts each person's transition as structured data: from-role, to-role, skills added, rough duration.
4. It clusters the transitions into two or three common routes and ranks each by how many people took it and how well the evidence supports it.
5. For each route it lists her skill gaps and the two members most worth contacting, with a reason each might say yes.

**Use of dataset and API.** It assumes dated work-experience entries in each profile. This is the weakest assumption, because the Recruiter page lists "experience" but does not say whether it is dated or structured (https://novatalent.tech/nova-recruiter). If dates are absent, the idea degrades to "skills that co-occur in people who hold the target role", which still works but is less impressive. If the pool is under about 500 profiles, show the evidence per person instead of cluster counts.

**Claude's role.** Claude does structured extraction of transitions from free text, normalises varied job titles, clusters routes, writes the gap analysis, and drafts the "reason to say yes" for each contact. Title normalisation and transition reading are why an LLM is needed. A keyword filter cannot see that "head of growth" to "product lead" is the route.

**The 3-minute demo**
1. 0:00 to 0:25. The member states the move, with her own profile on screen.
2. 0:25 to 1:20. A progress view shows the agent reading histories, then three route cards appear, for example "via technical product owner, 7 people, median 14 months".
3. 1:20 to 2:15. The wow moment: she clicks a route and sees it drawn as a path from her profile to the goal. Skill gaps are marked, and each step lists the people who took it with quoted evidence.
4. 2:15 to 3:00. She picks one person and Claude drafts a request framed around what is in it for that person. She edits and approves it. A closing line gives Nova the business case: mentoring and engagement beyond the first 3 months.

**MVP scope**
- In scope: the extraction of transitions, the clustering by Claude, the route cards, the gap list and one drafted request.
- Faked: the path graphic (a simple chart), and sending.
- Cut: long-term tracking and multi-goal planning.

**Generic pieces to prepare**
- A target-role taxonomy of common roles.
- A transition schema (from, to, skills, duration).
- A UI shell plan and a script template.

**Main risks and mitigation**
- **Privacy.** It shows what named people did. Display first names or roles only if the rules ask, and never contact anyone automatically. Ask whether the data may be stored (question 8).
- **Data quality.** Missing dates and sparse histories. Fall back to co-occurrence and state "low evidence" on thin routes.
- **Demo failure.** Extraction over many profiles takes time. Pre-extract the rehearsed pool and run only the clustering live, with a fallback to the cached result.

**Why it is not a tired idea.** It is prior-art angle 4, talent-pool navigation. The research notes the API is a person finder, so route output is a different shape. It is not a 1:1 matcher, a swipe tool or an outreach writer. It also makes use of Nova's mentoring and engagement story. That story is an inference in the research, not a Nova statement.

## Which to pick, by my lens

1. **Crew.** The strongest live demo, with the set-level reasoning and verifier loop that hit the "beyond a basic integration" criterion. It has the clearest Nova path, because it is a Recruiter-style squad builder.
2. **Glass Box.** The best answer to depth and a measured number, but the highest risk of reading as "another people search".
3. **Second Call.** The most distinctive angle, but the demo depends on a role-played call and has less Nova-data dependence.
4. **Pathfinder.** The best story if the dataset has dated histories. It is a poor choice if it does not, so check that first when the brief opens.

## What could not be confirmed

- Judging criteria, weights, prizes and team size for this event.
- Whether personal data can appear in demos.
- The API's shape and fields.
- Pre-existing-code rules.
- The 100 EUR credit mechanics.

The research found none of these. Ask the organisers at the opening; the question list is in the event research.
