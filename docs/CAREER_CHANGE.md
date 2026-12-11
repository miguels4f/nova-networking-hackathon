# Career changers: who they are, what they need, what the data can do

Fri 11 Dec, about 21:00. Segment chosen in `docs/DECISIONS.md`. Data: the organisers' kit (synthetic).

How it was measured:
- **Segment:** counted in code. Definition: P10 includes "Cambiar de sector", or the P9 answer
  falls in the "career pivot" theme (`docs/ANALYSIS.md`).
- **Each person's jump:** mapped from their own answers by Claude Sonnet agents (93 of 93 mapped;
  confidence high 62, medium 31). Local file: `data/analysis/jumps.json`.
- **Who already made each jump, and network distance:** `scripts/analysis/twins.py`, at the level of
  the kit's 15 areas.
- **Interviews:** six people from the kit were played by Claude with the organisers'
  `prompt_entrevista.txt` (P19 = Si); answers are hypotheses, not evidence. Local file:
  `data/analysis/interviews.json`.

## 1. The segment: 93 of 200
- 39 want to change sector (P10) and 79 name a career pivot as their biggest challenge (P9); 25 are
  both.
- Situation: employed and looking to change 48, employed 27, civil servants 6, job seekers 5.
  Ages 25-34: 34, 35-44: 28, 45-54: 22. Most at large companies (37 of 93).
- Network satisfaction 1-2: 45 of 93. Comfort networking 1-2: 34 of 93.
- 37 of 93 accept an interview (P19), so there are personas to test with.
- **They pay less than the rest:** 34 of 93 would pay, against 47 of the other 107. Of the 34, 19
  would pay up to 10 EUR a month; 10 more only if their company pays.

## 2. The jumps they want (93 people)
| Kind of jump | People |
|---|---|
| Role change in the same sector (e.g. consultancy to product company) | 33 |
| Sector change (e.g. law firm to in-house at an energy company) | 23 |
| Leave academia or the public sector | 12 |
| Stay-or-leave decision | 12 |
| Employee to freelance or founder | 6 |
| Other, first job, back after a gap | 7 |

What they want (several per person):
| Want | People |
|---|---|
| Someone who made the same jump | 59 |
| A hiring insider | 55 |
| A mentor | 39 |
| Interview prep | 28 |
| Honest market info: pay, roles | 25 |

## 3. Can the network serve them?
Area-level jumps only: 30 of the 93 want to move to a different area, so this undercounts the role
changes.
- 21 of 30 have at least one person among just these 200 who made exactly the same area jump.
- All 30 have someone who moved into their target area; for 14 of them, one lives in the same city.
- 22 of 30 can reach such a person within two hops: 11 directly and 11 through someone they know.
- Only 2 of 30 start that path with someone they would dare ask for help.
- Across all 93 changers, from `relaciones` (counted in code, Fri 21:45): 37 of 93 have at least
  one tie they would ask for help ("Si"), and 71 of 93 have one they would at least maybe ask
  ("Si" or "Quiza").

So the twins exist and are close in the network, but the first step, asking, is where it breaks.
Nova Recruiter (800M+ anonymised profiles with career histories) is where to find twins at scale;
the 200 are enough to show the bridge.

## 4. What the interviews say (6 personas, hypotheses)
Changers: R026 (consulting to energy), R047 (compliance, about 50, changing sector), R058 (postdoc
to industry), R051 (family doctor to industry).
- All 4 want the route through a mutual contact. R051: "it is almost literally what I asked for".
- **All 4 reject a pre-written message.** They want help writing their own, and to approve anything
  sent in their name. R047: "If the message sounds like a template, I will not send it."
- The people shown must really resemble their case: over 45, coming back from abroad, from primary
  care. R058 also objects to keyword matching ("backend recruiters because my profile says Python").
- The call is worth it only with concrete output: how hiring really works, what the profile lacks,
  and who to talk to next.
- Never: tell the current employer (R026), invent facts about them or others (R047), contact people
  without their knowledge (R058, R051), or be steered by course sellers or labs (R051).
- Money: up to 10-30 EUR a month and only while searching (R026, R058, R051). R047 would not pay
  and suggests "a tech company looking for profiles like mine".

People who already made a jump: R181 (teaching and journalism to UX), R170 (sales director to
headhunter after 55).
- Capacity is small: 1-2 calls a month (R181), 2-3 (R170).
- An introduction from someone they know changes everything, but it must be a real vouch. R170:
  "it has to be someone I really know who vouches for that person, not a bare 'introduce' click."
- They want to see who is asking before accepting, no obligation to reply, and something back: a
  language exchange (R181), candidates or doors to SMEs (R170).
- Both bin AI-written and templated requests.

## 5. Design constraints that follow
1. Match on trajectory, not keywords: the same jump, plus the details that make it credible (age
   band, coming from abroad, starting field, city).
2. The bridge must vouch: the mutual contact sees the request, accepts, and adds their own line.
3. Claude coaches, it does not ghostwrite. It critiques the user's draft against what makes people
   reply (P25: shared tie 81 of 200, a first line that states the ask 51, proof of having read their
   work 31). Nothing is sent without the user's approval.
4. Protect the other side: a monthly cap per person, the requester's profile shown before
   accepting, a one-click no, and reciprocity (everyone in the kit can mentor in something, P22).
5. Discretion by default: never route through colleagues at the user's current employer.
6. Every claim about a person traces to a field in the data.
7. Who pays is open: changers pay little and churn by design. Candidates are companies hiring career
   changers (referral quality; Nova's clients hire 95% outside published jobs, kickoff) and Nova
   itself (a member benefit after Gravity's first 3 months).
