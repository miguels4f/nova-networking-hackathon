Source: research workflow run 2026-12-11 (web research, raw notes). Treat figures as company marketing unless a source says otherwise.

# Four data-and-API-first project ideas for the Nova hackathon

## Assumptions and sourcing

- **The dataset and API are unknown until 18:30 on Friday.** The only public statement about a Nova talent search API says a public API "is not yet available but is planned for enterprise customers" (https://novatalent.tech/nova-recruiter). The hackathon API is therefore probably an event-specific provision. I found nothing public that describes it.
- **Assumed profile fields.** Nova Recruiter lists these fields: experience, skills, education, inferred attributes, available contact channels, match scores and a Talent Score (https://novatalent.tech/nova-recruiter). The member-profile fields in the Nova Connect app and directory could not be found. Every field list below is therefore an assumption, and each idea names its fallback.
- **Search style.** Recruiter search accepts natural language, job descriptions or lookalike profiles (same page). The hackathon API may or may not work this way.
- **Judging.** Criteria for this event were not found. The comparable Opus 4.6 rubric weights demo 30%, impact 25%, creative Claude use 25% and depth 20%. It comes from a third-party copy and is unverified: https://huggingface.co/datasets/introvoyz041/postvisit/blob/main/data/docs/hackathon-rules.md. Winning projects in Anthropic's posts were concrete, measured and tied to a real user (https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon, https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon). Every idea below therefore ends with one number we can measure.
- **Prior art.** "Prior-art angle N" below refers to the six numbered underserved angles in the prior-art research you supplied. The tired ideas are the five listed there.
- **Pre-built code.** No rule is published for this event. The safe default from the research is to prepare ideas, tools and accounts, and not to bring project code. Each "prepare before" section follows that.

---

## Idea 1: Missing Seat

**One-liner:** Describe a project in a paragraph. Get a complementary team of three, with the reason each person fits and the gap each fills.

**Who it serves and the pain.** A Nova member in Madrid with a fintech idea. She is a strong backend engineer with no regulatory or go-to-market person. Gravity pairs members 1-on-1 for the first 3 months (https://www.novatalent.com/). She needs a set of people who cover each other, not one similar person.

**Core loop**
1. She pastes her intent. Claude extracts the role slots needed (for example "payments compliance" and "B2B sales in Spain") and her own coverage from her profile. This produces a gap analysis.
2. For each slot, Claude calls the search tool with several query variants and widens the search if results are thin.
3. Claude scores candidates per slot, then chooses the set so that skills overlap little with each other or with her, and every slot is covered.
4. She swaps one person, and the set is re-solved around the swap.
5. Output is a team card with a coverage matrix, and a quote from each person's profile as evidence for each fit.

**How it uses the dataset and API**
- **Assumed fields:** headline, skills, experience entries (title, company, dates), education and free-text bio. Location is useful but not required.
- **Fallback if the API is search-only:** Claude generates 10 to 20 keyword queries and unions the results.
- **Fallback if profiles are thin:** Claude infers roles from headlines. Evidence quotes then come from the headline only, and the card says so.
- **Fallback if the dataset is small or a static dump:** run set selection over the whole pool. With a few hundred profiles, Claude can read a 50-person shortlist directly.

**Claude's role**
- Structured extraction for slots and coverage.
- A tool-use loop with a `search_talent` tool, where the agent decides when to broaden or narrow.
- Set-level reasoning with explanations.
- A verifier pass that rejects any claim lacking a quoted profile span.
- An LLM is essential because complementarity is semantic ("regulatory" versus "compliance" versus "risk") and keyword search cannot express "someone who has what I lack."

**The 3-minute demo**
1. Type one sentence about a project.
2. A coverage matrix appears with the user's own column filled and the gaps in red.
3. Three slots fill live, each with a profile quote.
4. Click "swap" on one person. The set re-solves and the explanation changes.
5. Finish with "now run it on our own hackathon team," using profiles of teammates who consented. The tool names what the team is missing. The room laughs and remembers it.

**MVP scope (3-4 people, about 40 hours)**
- **In:** intent extraction, search loop, set selection, coverage matrix UI, citation check.
- **Faked:** saving teams, contacting people.
- **Cut:** auth, messaging, multi-user.

**Generic pieces to prepare before the brief**
- A written rubric for "good complement," with five example project paragraphs as test inputs. These are ideas, not code.
- A plan for the evaluation: a 10-case hand-labelled check of whether the set covers the slots.
- A cost estimate per run, so the 100 EUR credits last. Confirm the actual distribution at the opening.

**Main risks and mitigation**
- **Hallucinated fit.** Require a quoted span per claim and drop any claim that fails the check.
- **Rate limits or slow API.** Cache results, and precompute the demo personas the night before.
- **Privacy.** Show only fields the API returns. Demo on consented profiles or synthetic ones. Ask unknown 8 from the event research: may personal data appear in demos?

**Why it is not tired.** Almost all prior art is 1:1 matching. Team assembly is prior-art angle 5, and it avoids tired ideas 1 to 5.

---

## Idea 2: Both Sides Yes

**One-liner:** Two agents, each seeing only its own person's data, find a reason the receiver would accept. Nothing is sent until both humans tap yes.

**Who it serves and the pain.** A product designer from Milan who just moved to Madrid and wants three conversations with health-tech founders. The founders get many requests and have no reason to say yes. Recruiter-style outreach is measured by reply rates (https://novatalent.tech/nova-recruiter), and Boardy's overstepping complaints show that consent is the weak point (https://hackernoon.com/when-boardy-treated-my-trust-as-permission-to-send-an-email, anecdotal).

**Core loop**
1. The sender states a goal in free text. Search returns candidates.
2. A sender agent sees the sender's data and the candidate's public profile. A receiver agent sees only the candidate's profile and their three stated preferences. The two never share more.
3. The agents run at most two rounds to shrink the ask to something small and specific. If no mutual value exists, they drop the match and say why.
4. Both humans see a plain card, "what you would get, what it costs you (15 minutes)," and each must tap yes. The code, not the prompt, enforces this. Contact details are released only after both yes.
5. After yes, both get a short meeting brief with talking points.

**How it uses the dataset and API**
- **Assumed fields:** skills, experience, free-text bio, inferred attributes, and a contact-channel flag.
- **Fallback if there is no messaging or contact data:** an in-app inbox with two browser panes, for people in the room.
- **Fallback if no stated preferences exist:** the receiver fills a 20-second form of three preferences.
- **Fallback if the dataset is tiny:** the demo needs only two or three real people.

**Claude's role**
- Two role-separated agents with an information barrier. This is the reason to use agents, not decoration.
- Structured output for "mutual value" with reasons, and drafting of the receiver-side card.
- Tools: `search`, `check_consent`, `release_contact`.
- An LLM is essential because it must write why this specific person would care.

**The 3-minute demo**
1. Two laptops, with two volunteers from the audience as the sender and the receiver.
2. The sender types a goal. The receiver's screen shows a card with a shrunk ask, for example "15 minutes on clinic pricing."
3. The receiver taps yes. Contact is released and a meeting brief appears.
4. Show the audit log proving that nothing moved before both yes.
5. A decline with a reason visibly changes the next candidate list.

**MVP scope**
- **In:** two-pane web app, two agent calls, consent state in a small database, brief generation.
- **Faked:** real delivery (in-app only) and identity.
- **Cut:** voice, email, calendar.

**Generic pieces to prepare before the brief**
- A written consent state-machine spec and a one-page policy of what each agent may see. These are documents, not code.
- A protocol to measure acceptance: "would you accept this?" asked of teammates, with n stated honestly.

**Main risks and mitigation**
- **Crowded category.** Tobira AI already does human sign-off from both sides (https://www.producthunt.com/posts/tobira-ai). Mitigation: stay narrow. The product is the receiver-side value test plus the audit log, and it never sends.
- **Agents drift or leak.** Enforce the barrier in code by passing separate contexts.
- **Demo failure.** Script a fallback path with canned agent output.

**Why it is not tired.** It is not cold outreach (tired idea 3) and not a superconnector (tired idea 5), because nothing is sent. It maps to prior-art angles 2 and 6.

---

## Idea 3: Bridge Map

**One-liner:** Map the talent pool into named clusters, then show who has crossed from where you are to where you want to be.

**Who it serves and the pain.** A Nova member who has been a data analyst in Barcelona for five years and wants to become an ML engineer within 12 months. Her Gravity weeks and mentoring have ended, because they cover only the first 3 months (https://www.novatalent.com/). She does not know whom to talk to, so a person-search box gives her nothing.

**Core loop**
1. Sample the pool through the API with many queries, or load a dump. Claude normalises each profile into role, skills and seniority, and an embedding or skill-overlap graph groups them.
2. Claude names each cluster and describes the typical transitions between clusters.
3. She states "from" (her profile) and "to" (free text).
4. The system finds bridge people, meaning members whose career text shows a move from a cluster like hers into the target. It also lists the skill gaps.
5. Output is a path with three stepping-stone people and the first question to ask each.

**How it uses the dataset and API**
- **Assumed fields:** experience entries with titles and dates, skills, education and headline.
- **Fallback if the API is search-only:** seed 50 to 100 role-name queries and build the graph locally from the union.
- **Fallback if there is no career history:** use skills and headline for adjacency only, and change "who made the jump" to "who sits closest in the target cluster."
- **Fallback if the dataset is small:** fewer clusters. The map still works at 100 profiles and the route still lights up.

**Claude's role**
- Bulk structured extraction. Normalising free-text job titles is exactly where an LLM beats rules. Use a cheap model tier for this and check the cost with the real price list.
- Cluster labelling and transition descriptions.
- Path reasoning with an explanation per hop.
- An LLM is essential because titles such as "Data Wrangler" and "Analytics Engineer" need meaning, not string matching.

**The 3-minute demo**
1. A map of the pool, coloured by Claude-named clusters.
2. Type "I'm a data analyst, I want to be an ML engineer."
3. Her dot lights up, a route runs to the target cluster, and three bridge nodes glow.
4. Click a bridge and see the evidence quote and the first question to ask.

**MVP scope**
- **In:** cap at about 1,500 profiles, extraction, clustering, labelling, map UI, path search.
- **Faked:** precomputed clustering, cached for the demo.
- **Cut:** live updates, accounts.

**Generic pieces to prepare before the brief**
- An evaluation plan for cluster quality: label 30 profiles by hand and report agreement with n.
- Reading on graph layout options. Check the unknown on boilerplate before bringing any code.

**Main risks and mitigation**
- **Privacy of mapping individuals.** Show only API-returned fields, use initials in the demo, and do not store data beyond the event. Ask unknown 8.
- **Sparse data makes meaningless clusters.** Show a confidence value and merge small clusters.
- **Demo failure.** Precompute and cache all results.

**Why it is not tired.** The API is a person finder, and this produces navigation, which is prior-art angle 4. The Swarm maps relationship paths (https://clay.com/university/guide/the-swarm-integration). This maps career-adjacency paths instead.

---

## Idea 4: Second Opinion

**One-liner:** Turn a vague job need into explicit criteria, re-rank results with evidence, and audit what the default order buried.

**Who it serves and the pain.** A talent partner at a company that buys Nova Recruiter. Results are ranked by a "Talent Score" that the page does not explain (https://novatalent.tech/nova-recruiter). She cannot tell why candidate 3 beats candidate 17, or whether strong people with unusual CVs were pushed down. LinkedIn's AI search had similar relevance gaps (https://techcrunch.com/2025/11/13/linkedin-adds-ai-powered-search-to-help-users-find-people).

**Core loop**
1. She pastes a vague need or a job description. Claude asks one or two clarifying questions, then shows the inferred must-haves and nice-to-haves as editable chips.
2. Claude fans out several API queries (literal, synonym, lookalike, adjacent) and merges the results.
3. Claude scores each candidate per criterion, with a quote from the profile as evidence.
4. An audit view compares the default order with the rubric order. It lists promoted and demoted candidates and adds a serendipity slot with two non-obvious candidates and the reason they might still fit.
5. A candidate view shows each person a plain "why you were surfaced and what would strengthen your fit" explanation, so members see the logic too.

**How it uses the dataset and API**
- **Assumed fields:** skills, experience, education, and a native score or rank if the API provides one.
- **Fallback if the API has no native score:** compare keyword-query order against rubric order, or compare two prompt variants.
- **Fallback if results are few:** the audit still works with 20 candidates.
- **Fairness scope.** Do not infer protected attributes. The audit reports rank changes against stated criteria only, and it does not claim to prove fairness.

**Claude's role**
- Query clarification and structured criteria.
- Per-criterion scoring with citations, plus a verifier pass.
- Plain-language explanations for both recruiter and candidate.
- A measured result: agreement with a 20-profile set labelled by the team (state n honestly). The winners in the research tended to show a number, for example "74% to 81% against a human master's judgment."
- An LLM is essential because criteria like "has shipped under regulatory constraints" are not keywords.

**The 3-minute demo**
1. Type a vague job need. Claude asks one clarifying question.
2. Chips appear for the inferred filters, and the user edits one.
3. Two columns appear, default order versus ours. Click a promoted candidate and see the quote that justifies it.
4. Flip to the candidate view and show the "why you were surfaced" card.
5. End with the agreement number against the human labels.

**MVP scope**
- **In:** clarification step, fan-out search, rubric scoring with citations, two-column audit, candidate card, evaluation number.
- **Faked:** export, accounts.
- **Cut:** outreach, ATS integration.

**Generic pieces to prepare before the brief**
- A rubric template and a labelling protocol for the 20-profile check. These are documents.
- A cost estimate per scored candidate, to stay within the credits.

**Main risks and mitigation**
- **Looks like a dull re-ranker.** The candidate view and the serendipity slot carry the story. Lead the demo with those.
- **Fairness overreach.** Word the claims narrowly and say what was not tested.
- **API returns too little.** The audit compares whatever orders exist, and says plainly which two it compares.

**Why it is not tired.** It audits and explains rather than suggesting people (tired idea 1). It is prior-art angles 1 and 3, and it targets the business gap in "explainable Talent Score" from the Nova research.

---

## Suggested ranking if the brief fits

1. **Missing Seat** is the most robust demo and degrades best, because it works on a small dataset and with a search-only API.
2. **Both Sides Yes** has the strongest live moment but sits in the most crowded category. Pick it only if the brief stresses intros or consent.
3. **Second Opinion** fits best if the brief leans toward companies and recruiters and the API returns scores.
4. **Bridge Map** needs bulk access to profiles. Pick it only if the dataset is large or the API allows broad sampling.

## Questions at the opening that change these ideas

- Dataset and API terms: usage limits, whether data may be stored, GDPR rules, and whether personal data can appear in demos (unknown 8).
- Whether the API returns a native score or rank (needed for Second Opinion).
- Whether the API can list or sample profiles broadly (needed for Bridge Map).
- Whether we may bring boilerplate or Claude Code configuration (unknown 1), and how the 100 EUR credits are distributed (unknown 9).
- Judging criteria, team size, and whether a working prototype is required (unknowns 3, 5 and 10).

Event facts used above come from the Luma page (https://luma.com/claude-xmxw) and the aggregator listing (https://vibecoding.app/ai-events/claude-community-nova-hackathon-reinventing-networking-2026-12). The aggregator's date conflicts with Luma's, as the research notes.
