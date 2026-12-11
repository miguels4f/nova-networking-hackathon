Source: research workflow run 2026-12-11 (web research, raw notes). Treat figures as company marketing unless a source says otherwise.

# Judging the 12 ideas for the Claude Community x Nova Hackathon (Madrid, 11 to 13 Dec 2026)

## 1. Rubric

**No published criteria for this event.** The Luma page (https://luma.com/claude-xmxw) gives the schedule: demos Sunday at 15:00, about 50 seats, and "you will be put in teams". It also says "ship a working prototype by Sunday". It gives no criteria, prizes or team size.

**I use the closest sourced rubric instead.** That is the Built with Opus 4.6 hackathon rubric, from a third-party copy of the official rules that nobody checked against the original (https://huggingface.co/datasets/introvoyz041/postvisit/blob/main/data/docs/hackathon-rules.md):

- Demo 30%
- Impact 25%
- Claude use 25% (the original says "Opus 4.6 Use")
- Depth and Execution 20%

**I add one internal criterion, "Survives an unknown brief".** It asks whether the idea still works if the dataset is a flat file, location or dates are missing, or the API is keyword-only. I scale the judges' four criteria to 80% and give this one 20%.

**Final weights:** Demo 24, Impact 20, Claude use 20, Depth 16, Survives 20. The weighted score is out of 5.

**Supporting pattern.** Anthropic's winner posts show winners that are concrete, measured and tied to a real user, for example "74% to 81%" and "all 20 tests passed" (https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon, https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon). The posts describe the projects but not why the judges picked them.

## 2. Merged ideas and scores

**The 12 ideas reduce to 7:**

| ID | Merged idea | Source ideas |
|---|---|---|
| A | Team assembly | Missing Seat (member-pain 3), Missing Seat (data-api 1), Crew (demo 1) |
| B | Explainable recruiter search | Second Opinion (data-api 4), Glass Box (demo 3) |
| C | Post-meeting follow-through | Warm Thread (member-pain 4), Second Call (demo 2) |
| D | Career transitions | Path Twins (member-pain 2), Pathfinder (demo 4) |
| E | Landing Month | member-pain 1 |
| F | Both Sides Yes | data-api 2 |
| G | Bridge Map | data-api 3. Kept apart from D because it needs bulk access to profiles. |

| Idea | Demo | Impact | Claude use | Depth | Survives | Weighted | Why this total |
|---|---|---|---|---|---|---|---|
| A. Team assembly | 5 | 4 | 5 | 4 | 5 | **4.64** | Set-level reasoning plus a verifier is clearly "beyond a basic integration". It works on a CSV or a small pool, and the live "run it on our own team" moment fits a hackathon where teams are formed on site. |
| B. Explainable recruiter search | 4 | 4 | 4 | 5 | 4 | **4.16** | It answers Nova's unexplained "Talent Score" (https://novatalent.tech/nova-recruiter) and the B2B side that brings in most revenue (https://www.eu-startups.com/directory/nova-talent/), with a clean agreement number. Its risk is looking like "another people search". |
| C. Post-meeting follow-through | 3 | 4 | 4 | 3 | 5 | **3.80** | It is the most distinct from prior art and barely needs the API. It fits the gap after Gravity's first 3 months (https://www.novatalent.com/). The demo depends on staged history. |
| D. Career transitions | 4 | 4 | 4 | 5 | 2 | **3.76** | It has the best measured result (precision and recall against a keyword baseline), but it collapses if experience entries are not dated. |
| E. Landing Month | 4 | 3 | 5 | 3 | 3 | **3.64** | It makes strong agentic use of Claude, but serves a narrow user (people moving city) and depends on a location field. |
| F. Both Sides Yes | 4 | 3 | 4 | 3 | 4 | **3.64** | The information barrier is a good idea, but the category is crowded (Tobira AI, https://www.producthunt.com/posts/tobira-ai) and the live demo with two laptops is fragile. |
| G. Bridge Map | 4 | 3 | 3 | 3 | 2 | **3.04** | The map looks good, but Claude mostly does bulk labelling, and the idea needs broad sampling of profiles that the API may not allow. |

## 3. Top 3, in order

1. **A. Team assembly**, renamed Keystone below.
2. **B. Explainable recruiter search**, called Glass Box.
3. **C. Post-meeting follow-through**, called Second Call.

If the dataset turns out to have dated experience entries, D (career transitions) replaces C as number 3.

### Number 1: Keystone

**Name:** Keystone, "the people your team is missing, with proof".

**Pitch for team formation.** "Describe a mission in one paragraph and Keystone finds the people your team is missing from the Nova network: one per gap, each with a quote from their profile, and a verifier that strikes any claim the data does not support. We finish by running it live on our own hackathon team, and it works whatever shape Nova's dataset turns out to be."

The Luma page says teams are assigned (https://luma.com/claude-xmxw). If so, use the pitch to align your team in the first 10 minutes rather than to recruit.

**Architecture**

- **Search adapter.** It exposes `search_talent(query, filters)` and `get_profile(id)` over whatever Nova provides: the API, or a local full-text index if the data is only a CSV or JSON dump. Every response is cached to disk, keyed by query, so the demo gives the same results every time. Confirm first that storing the data is allowed.
- **Profile normaliser, `claude-haiku-5-5`.** It reads each profile once and fills a fixed schema: roles, skills, seniority, and a short verbatim quote as evidence for each skill. Haiku because this is mechanical, high-volume extraction. At USD 0.10 per million input tokens and USD 0.50 per million output tokens (https://platform.claude.com/docs/en/about-claude/pricing, figures from a cached copy dated 2026-11-03; check the live page), 1,000 profiles cost well under USD 1 by my estimate.
- **Mission planner, `claude-opus-5-5`, effort `high`.** It turns the mission into 4 to 6 roles with must-have skills, works out the user's own coverage, and asks at most 2 clarifying questions. The output is structured. Opus because this one call shapes everything after it, so quality matters more than price, and it runs once per mission.
- **Role search agents, `claude-sonnet-5-5`, effort `medium`.** One tool loop per role, run in parallel. Each agent tries query variants and widens the search when the pool is thin. Sonnet because there are many calls and the task is well specified, at half Opus's price (USD 2 and 10 per million tokens against USD 4 and 20, same pricing page).
- **Team composer: code first, then Opus.** A plain greedy set-cover over the normalised skills proposes the 3 best teams. It covers every role and penalises overlapping skills, and it is reproducible and free. Opus 5.5 then picks one team, explains each pick, and writes a short pre-mortem of likely friction.
- **Verifier: Sonnet 5.5 plus a string check.** A separate context sees only one claim and the raw profile. Code also checks that every quoted span appears verbatim in the profile. Any claim that fails either check is struck before display, and the strike is shown on screen.
- **UI.** One page: a coverage matrix (your column filled, gaps in red), a live trace panel (queries, hits, discards), team cards with evidence, and swap or constraint controls that re-run the composer.
- **Eval.** 12 missions with hand-labelled required roles. It reports Keystone's role coverage against a baseline (the top keyword hit per role), and the unsupported-claim rate before and after the verifier, with n stated.

**Credit estimate (mine, not sourced).** One full mission costs about USD 0.50 to 1 at the prices above, so the app itself fits easily inside the credits. The real drain is Claude Code during development: see Risks.

**Build plan**

| Block | Work | Demo-ready checkpoint |
|---|---|---|
| Fri night (19:00 to 24:00) | Read the brief and decide go or pivot by 20:00 using section 4. Build the adapter against the real API or file. Cache 200 or more profiles and fix the schema. | One command takes one mission and prints real candidates for each role, with hard-coded roles. |
| Sat morning | Planner, normaliser and per-role search agents. Plain cards in the UI. | Mission text produces roles, then 3 candidates per role, each with an evidence quote, in the browser. |
| Sat afternoon | Composer, coverage matrix, swap and constraint re-solve, verifier with on-screen strikes. | The full happy path works for the rehearsed mission. If work stopped here, this would be the demo. |
| Sat night | Label the 12-mission eval and run it against the baseline. Trace panel, pre-mortem. Record the first fallback video. Sleep. | The headline number is on a slide and the fallback recording is saved. |
| Sun morning | UI polish. A "why they would say yes" line from the receiver's side, taken from idea F. Two more rehearsed missions, a warm cache, and a privacy mode that hides names. Feature freeze at 12:00. | Three timed full rehearsals under 3 minutes. |
| Sun final sprint (12:00 to 15:00) | No new features. README listing all libraries, repo, submission, final fallback video, laptop and network check. | Submitted by 14:30, with both the live path and the video ready. |

**3-minute demo script**

- **0:00 to 0:20.** The problem: "Nova finds you people one at a time. Gravity pairs you 1-on-1, weekly, for your first 3 months (https://www.novatalent.com/). A team needs a set of people who cover each other, and you often cannot see what you are missing."
- **0:20 to 0:50.** Type a mission live, for example: "Climate-hardware startup in Madrid; I'm a backend engineer." Claude asks one clarifying question. The coverage matrix appears with three red gaps.
- **0:50 to 1:30.** The trace panel shows the parallel searches per role. One role is flagged "thin pool", stated plainly rather than filled with a weak fit. The team cards fill in, each with a quote from the profile.
- **1:30 to 2:05.** The wow moment. Say "swap the commercial lead for someone with startup sales, keep it in Spain". The team re-forms, and the verifier visibly strikes one claim the profile does not support.
- **2:05 to 2:30.** Run it on our own hackathon team, using only teammates who consented. Keystone names what we lack.
- **2:30 to 3:00.** The number: role coverage against the keyword baseline, and unsupported claims before and after the verifier, with n stated. Close with the business case: the same loop builds project squads for Nova Recruiter clients.

**Five questions for the organisers at the opening**

1. What are the judging criteria and weights, who are the judges, and is the 15:00 demo live or a video, and how long? Which matters most to Nova here: members, companies or events?
2. What are the data terms? May we cache API responses locally for the weekend? Is this real member data? May real names and profiles appear on the projector? What are the rate limits?
3. What shape is the API? Natural-language or filter queries? Does it return a native score? Can we list or sample profiles broadly? Are experience entries dated, and is location included?
4. How are the credits given out (the 100 EUR figure could not be verified publicly)? Per person or per team, API credits or Claude Code, and is there a spending cap?
5. How do we submit (repo public or private, deadline, platform)? May we bring boilerplate or Claude Code configuration such as CLAUDE.md and skills, or must everything start at kickoff?

### Number 2: Glass Box

Glass Box is merged from Second Opinion and Glass Box. A recruiter pastes a job need. Claude asks one clarifying question and shows the inferred criteria as editable chips. It searches with several query variants and grades each candidate one criterion at a time, citing the profile. A verifier strikes unsupported claims. The view shows the default order against the explained order, and the recruiter can ask "why is she third?". The closing number is agreement with 20 hand-labelled profiles. It reuses Keystone's adapter, normaliser and verifier almost entirely.

### Number 3: Second Call

Second Call is merged from Warm Thread and Second Call. Claude writes a brief before a Gravity-style meeting. After the meeting it turns notes into commitments, drafts the follow-up in the member's voice (sent only after the member approves), and runs a nudge on a simulated clock. Where a commitment needs an expert, it suggests a third member found through search. The Nova angle is engagement after the first 3 months; that link is an inference, not a Nova statement.

## 4. If the brief changes

| Twist | Pivot to | How |
|---|---|---|
| Events or in-person | Keystone (1), with Second Call's pre-meeting brief | Run the composer on an event's attendee list to form tables or pods of 4 to 6 people with complementary needs, rather than 1:1 pairs. Event attendee matchmaking is already sold by Grip, Brella and Swapcard, so the group shape is what makes it different. Add a one-page "who to find tonight and why" brief per attendee. Nova runs Madrid events at The Nova House (https://www.novatalent.com/team). |
| Company to candidate matching | Glass Box (2) | Reuse the adapter, normaliser and verifier as they are. Keystone survives as a "hire a squad" mode for Nova Recruiter clients, whose ranking by an unexplained Talent Score is the pain point (https://novatalent.tech/nova-recruiter). |
| Member retention or engagement | Second Call (3) | Build around the gap left when Gravity and mentoring end at 3 months (https://www.novatalent.com/). Keep Keystone's search for the third-person introduction. The headline metric becomes "commitments closed", measured on a seeded history and stated as such. |
| Data is only a CSV, no API | Keystone (1) unchanged | Replace the adapter with a local full-text index plus Haiku-normalised fields. Glass Box then compares against a keyword baseline instead of the API's order. Second Call is unaffected. |

## 5. Risks for the weekend

- **Scope creep** is the biggest risk. Freeze the scope at Friday 20:00 and features at Sunday 12:00, and drop the pre-mortem and the receiver-side card before anything on the happy path. This follows the winner advice to "map the whole project before you build any of it" (https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon).
- **Demo failure.** Venue Wi-Fi, API latency and rate limits are likely. Run the demo from the disk cache, keep a recorded run, and never depend on a live call you have not rehearsed.
- **Privacy.** The data may be real Nova member data. Until the organisers say otherwise, treat names as not for the projector, keep nothing after the event, use privacy mode, and run the "our own team" segment only on teammates who agreed. Nothing is ever sent to anyone.
- **Credits.** If the 100 EUR (unverified) is the only API budget and the team also points Claude Code at it, development will use most of it well before the app's own calls do. Agree on the first night:
  - set a spending alert;
  - use the cheap model tiers for development where they are enough;
  - cache every model and API response;
  - ban re-running the full eval except at checkpoints.
- **Unverified research details.** The rubric above is an unverified proxy. The dates conflict between sources (Luma says Dec 11, https://vibecoding.app/ai-events/claude-community-nova-hackathon-reinventing-networking-2026-12 says Dec 10). Every assumption about the API's fields is a guess until 18:30 on Friday.
