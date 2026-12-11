# Dataset analysis: what the 200 people need

Fri 11 Dec, about 20:10. Data: the organisers' kit (`data/kit_hackathon_networking/`, synthetic, built from
real anonymised trajectories). Every figure says how many people it comes from. The kit's own
warning applies: this finds problems, it does not validate them.

How it was measured:
- Closed questions and the who-knows-whom network: counted in Python from the JSON files.
- Open questions: one Claude Sonnet agent per question read every answer, defined 6-9 themes and
  assigned each answer to 1-2 of them; the counts below were computed in code from those
  assignments (so a person can count in two themes). Assignments are local in
  `data/analysis/themes.json`.

## 1. Who they are
- 200 people. 25-34: 71, 35-44: 62. Madrid 48, Barcelona 28, Valencia 22, Sevilla 16.
- Situation (P1): employed and looking to change 69, employed 60, freelance 41, founder 14.
- Network satisfaction (P14, 1-5): 100 of 200 answer 1 or 2; nobody answers 5.
- Comfort networking (P15): 63 of 200 answer 1 or 2.

## 2. What works and what does not
- Channel used (P5) vs most useful (P6): LinkedIn is used by 169 but most useful for 20; former
  colleagues are used by 125 and most useful for 63, the top answer.
- What they tried (P13, 195 answers): cold outreach and mass applications, low yield, 78; big
  events, wrong audience and no follow-up, 51; **warm intros and referrals beat everything, 40**;
  small curated repeat formats work better, 24.
  - "I tried templates, terrible. I started writing short messages mentioning something from their
    GitHub and the response went up a lot." (R167)
- AI-looking messages (P21): 91 of 200 get them often or almost always. Of 159 who explain (P21b),
  76 delete or archive them unread. What gives them away is a lack of personalisation, not the style.

## 3. The frustration (P12, 200 answers)
| Theme | People | Would pay |
|---|---|---|
| Closed circles: everything runs on who you know | 53 | 21 |
| Outsider: foreign, returnee, age, gender, language | 53 | 23 |
| Events: wrong crowd, superficial, no follow-up | 43 | 18 |
| Embarrassed to ask, to sell oneself, to bother | 40 | 14 |
| Cold messages get no reply | 34 | **23** |
| No time, incompatible schedules | 32 | 11 |
| LinkedIn and personal-brand fatigue | 28 | 3 |
| Geographic or professional isolation | 21 | 11 |
| Need for discretion, conflicts of interest | 10 | 4 |

"In architecture there are no job offers, there is 'knowing someone'. And if you know nobody in
Madrid or elsewhere, you are done for." (R003)

## 4. What they want
- Biggest challenge (P9): a career pivot or a stay-or-leave decision with no guide, 79; not taken
  seriously (degree, age, gender, origin), 48; winning direct clients, 41; a network that is lost or
  in the wrong place, 38; jobs filled through contacts, never published, 28.
- The person they want to meet (P11): **someone who made my same transition, 76**; a hiring insider
  who can judge my profile, 67; concrete potential clients, 52; peers and a local niche community,
  39; senior mentors, 29.
  - "Someone who started in consulting and moved to a product company. Who can tell me how long to
    stick it out." (R011)
- The tool they would want (P17, 193 answers): a radar of who is hiring or starting before it is
  public, 65; **a warm intro through mutual contacts, 52**; help writing the first message, 38;
  business matching, 38; small low-effort formats, 34; match by trajectory, 30; keeping
  relationships alive, 16; an insider call before applying, 15; discreet searching, 13.
  - "Tell me which person in my network can introduce me to whom, and make the intro easy to ask
    for. Warm intros are the only thing that works." (R036)
- Goals for 6 months (P10, up to 3): change jobs 80, learn from people in my sector 62, find a
  mentor 62, win clients 55, meet people in my city 53.

## 5. The other side: what makes a stranger reply (P25, 200 answers)
| Trigger | People |
|---|---|
| A shared place, school, sector, language or origin | **81** |
| A short, concrete message that states the ask | 51 |
| Paying it forward to people starting out | 40 |
| Not a sales pitch (they bin those) | 35 |
| Real work or business value, with clear terms | 33 |
| Proof they read my work, and why me | 31 |
| A warm intro or mutual connection | 30 |

"That they are from Zaragoza. As simple as that." (R014)

Supply exists:
- Everyone (200 of 200) offers mentoring in something (P22), and 109 offer to introduce people from
  their network.
- 32 are hiring now or within 6 months (P23).
- 34 receive more than 20 messages from strangers a month (P24).

## 6. The network (who knows whom, 415 relationships)
- Closeness: weak 291, medium 123, strong 1. Would ask for a favour: yes 64, maybe 155, no 196.
- **125 of 200 people have nobody they would dare ask for help.** 15 have no relationships at all.
- 267 of 415 ties have not talked in the last 6 months.
- Target companies (P26): 191 people name 443 targets (253 distinct companies). Of those 191:
  - 77 have at least one of the other 200 working inside one of their targets;
  - only 13 of the 77 know that person directly;
  - only 2 have a direct tie inside whom they would dare ask.
  - Within two hops, 32 can reach someone inside.

The gap is not finding someone inside: it is the bridge, and the nerve to ask.

## 7. Who pays (P18)
- 81 of 200 would pay: up to 10 EUR a month 40, 10-30 EUR 35, more than 30 EUR 6. Another 19 only if
  their company pays.
- By situation: founders 12 of 14, freelancers 21 of 41, employed and looking to change 30 of 69,
  job seekers 0 of 7.
- The ones who suffer most do not pay: of the 44 with both satisfaction and comfort at 1-2, 8
  would pay. The people whose cold messages get no reply pay at the highest rate (23 of 34).
- B2B signal (kickoff, Ramon): referred candidates are about 13x more likely to be hired, and 95%
  of the hires at Nova's clients do not come from published jobs.

## 8. What this suggests (options for the team)
The data points to one product shape again and again: **a trusted bridge to one specific person,
and help asking without being a pest.** Three ways to build it:

**A. Bridge (recommended).**
- Flow:
  1. The user names a specific person or company they need ("someone who went from consulting to a
     product company in Madrid", or a P26 target).
  2. Claude finds candidates in the 200 and through Nova Recruiter's MCP, matched by trajectory from
     the dated work history.
  3. It ranks the bridges by what makes people reply (P25): shared city, school, sector or origin,
     overlapping time at the same company, a mutual contact the user trusts.
  4. It drafts two messages: a short ask that states what is wanted in the first line and proves
     it read the person's work, and a forwardable note for the bridge (double opt-in).
- A discretion mode never routes through the user's current employer.
- Evidence:
  - P17: 52 want warm intros and 30 a match by trajectory.
  - P11: 76 want someone who made their jump.
  - P25: 81 reply to a shared tie.
  - P26: 2 of 191 have a trusted direct tie inside a target.
- Who pays: job-changers and freelancers (10-30 EUR a month), and Nova Recruiter clients who want
  referral-based sourcing.
- Why now: AI made outreach free, so trust is the scarce part (Ramon's kickoff).

**B. Same jump (narrower, the engine of A).**
- Find the people who already made your exact career move, from the dated work history (788
  stages), and book a 20-minute insider call with the ones likely to reply.
- Evidence:
  - P9: 79 have a pivot with no guide.
  - P11: 76 want someone who made the same transition.
  - P22: 200 of 200 can mentor.
  - P25: 40 reply to pay it forward.
- Niche: career changers in Spain.

**C. Hidden opportunity radar.**
- Tell freelancers and job-seekers who is hiring or looking for collaborators before it is
  published, and through whom to ask.
- Evidence: P17, 65 want this, the top answer. P23: 32 are hiring. P9: 41 want direct clients.
- Risk: in a static dataset the "before it is public" part has to be simulated.

Not supported by this data:
- Team or co-founder assembly: 21 of 200 list finding a co-founder as a goal.
- Another social network or feed: 28 are tired of LinkedIn, and 3 of them would pay.

## 9. Next steps
1. Pick A, B or C (or a niche of A) and write it in `docs/DECISIONS.md`.
2. Interview 3-5 of the 80 people with P19 = Si via `prompt_entrevista.txt` about the chosen flow.
   Their answers are hypotheses, but they give the pitch real quotes.
3. Spike the riskiest unknown first: Nova Recruiter MCP access, and one real bridge found end to end.
4. Ramon's advice: put it in front of other teams in the building by Saturday evening; traction by
   Sunday scores.
