Source: research workflow run 2026-12-11 (web research, raw notes). Treat figures as company marketing unless a source says otherwise.

# Research: Claude Community x Nova Hackathon, Madrid (Dec 11-13, 2026)

Most of what you asked for is not public. I found the Luma page and a schedule, but no prizes, judging criteria, team size, submission format, demo length or pre-existing-code rule for this event. I found no BuilderBase page for it.

## Event facts (sourced)
- **Luma page.** Registration link is https://luma.com/claude-xmxw. It is the only event page found. Registration is closed, per https://luma.com/claude-xmxw.
- **Aggregator listing.** https://vibecoding.app/ai-events/claude-community-nova-hackathon-reinventing-networking-2026-12 lists the same event. It gives:
  - Dates: Dec 10 to Dec 13, 2026, "3 days". This conflicts with the Dec 11 start in your brief. The Luma schedule below starts Fri Dec 11 at 18:00.
  - Venue: Nova Talent Madrid Office.
  - Hosts: Geoffrey Rolin Jacquemyns and Eduardo García Garzón.
  - Cost: free, in person, "built around Claude".
- **Schedule** (https://luma.com/claude-xmxw):
  - Fri Dec 11: 18:00 doors open; 18:30 challenge briefing plus dataset and API walkthrough; 19:00 team formation and hacking starts.
  - Sat Dec 12: hack time with mentor check-ins.
  - Sun Dec 13: final sprint; 15:00 demos; 17:00 closing and networking.
- **Logistics** (https://luma.com/claude-xmxw):
  - Food and drinks are provided.
  - Bring your own laptop.
  - About 50 seats.
  - "Application review is on a personal basis, not team basis. You will be put in teams".
  - The challenge is "intentionally open: pick your angle and ship a working prototype by Sunday."
- **Not on the Luma page:** prizes, judging criteria, team size, submission process, demo length (only the 15:00 slot), pre-existing-code rules, any BuilderBase link.
- **BuilderBase.** I found no page for this event and no public link between BuilderBase and Nova or this hackathon. BuilderBase describes itself as hackathon infrastructure that integrates with Luma and Discord: https://builderbase.pages.dev/. I also found nothing public on a "talent search API".
- **Where the 100 EUR credits come from.** I could not verify the 100 EUR figure from any public page. A comparable Claude Community x Nova event in Bengaluru gave $40 in API credits at kickoff, per the search summary of https://luma.com/cccl.blr4. I did not open the page for that figure.

## Judging criteria
Not found for this event. The most common rubric from a comparable Claude event, the Built with Opus 4.6 hackathon, is a third-party copy of the official rules (the original rules page was not fetched). Check it before leaning on it: https://huggingface.co/datasets/introvoyz041/postvisit/blob/main/data/docs/hackathon-rules.md.

| Criterion | Weight | Official wording |
|---|---|---|
| Demo | 30% | "Is this a working, impressive demo? Does it hold up live?" |
| Impact | 25% | "What's the real-world potential here? Who benefits, and how much does it matter?" |
| Opus 4.6 Use | 25% | "How creatively did this team use Opus 4.6? Did they go beyond a basic integration?" |
| Depth & Execution | 20% | "Did the team push past their first idea? Is the engineering sound and thoughtfully refined?" |

Other comparable-event details:
- **Opus 4.6 submission and team rules** (same Hugging Face copy): up to 2 members and solo allowed; 3-minute demo video; public GitHub repo; 100-200 word summary.
- **Anthropic's own winner posts** give no rubric. They say only that Claude team judges picked winners:
  - https://claude.com/blog/meet-the-winners-of-our-built-with-opus-4-6-claude-code-hackathon
  - https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon
  - https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon
- **Local Claude Community events.** The Bengaluru Nova buildathon page says only "Quick demos in front of judges" and does not give criteria: https://luma.com/cccl.blr4.

## What winners did
The Anthropic posts do not state why judges chose each winner. The points below describe the winning projects, not the judges' reasoning.
- **Opus 4.6** (https://claude.com/blog/meet-the-winners-of-our-built-with-opus-4-6-claude-code-hackathon):
  - 1st, CrossBeam: speeds California housing permits. Built by a personal injury lawyer, a domain expert rather than a developer.
  - 2nd, Elisa: a visual IDE for kids, with a teaching engine.
  - 3rd, PostVisit.ai: built by a cardiologist for patients.
  - Other prizes: TARA, which uses vision to produce an investment appraisal, and Conductr, a real-time browser MIDI instrument.
  - The pattern is real-domain problems, built by domain insiders, with a working tool.
- **Opus 4.7** (https://claude.com/blog/meet-the-winners-of-built-with-opus-4-7-claude-code-hackathon):
  - 1st, Medkit: clinician training graded by an agent against published guidelines.
  - 2nd, Wrench Board: electronics diagnosis from schematics.
  - 3rd, Maieutic: a classroom IDE that refuses to do the student's thinking.
  - Prizes also went to a creative use, a measured improvement ("74% to 81% against a human master's judgment") and a Managed Agents multi-agent factory system.
  - Winners are concrete, measured, and tied to a real user.
- **Opus 4.8 Build Day** (https://claude.com/blog/meet-the-winners-of-our-claude-opus-4-8-build-day-hackathon):
  - This was a 12-hour event with 310 participants.
  - 1st, Tekton: verifier sub-agents graded the output and every component was traceable to a source; all 20 tests passed.
  - 2nd, Sim Francisco: forecasts checked against real election results (81.3% predicted vs 83.8% actual).
  - 3rd, Custom Universe: a single phone photo turned into an editable 3D scene.
  - Winner advice from the post: "Map the whole project before you build any of it," and "Use Claude to choose your tools, not just to write the code."
- **Third-party recap** of the 4.6 event: https://kaels-lab.pages.dev/ai/claude-code-hackathon-winners/. I did not open it.

## Pre-existing code rules
None is published for this event. The rules below are examples from other events. They are not a "general rule" and they vary a lot.
- **Opus 4.6 hackathon**: "All projects must be started from scratch during the hackathon. No pre-existing work." (the Hugging Face copy above).
- **MLH guide template** (https://guide.mlh.com/general-information/judging-and-submissions/rules-for-your-hackathon): organisers may use or replace it. It says:
  - "You may not work on your project before the event."
  - "you should not be reusing code from previous projects."
  - "You may use publicly available frameworks, but you need to list said frameworks in a readme."
  - Teams can be 1-4 people.
- **Variation** (search summary of rule pages; not individually verified):
  - Some events allow ideas, brainstorming and mockups beforehand but ban code reuse.
  - Some ban starter code and pre-existing projects.
  - Some explicitly allow boilerplate, templates and design systems.
  - Libraries and open source are usually allowed, often with a README listing.
  - Many events require honesty about what was pre-existing.
- **Safe default:** prepare ideas, tools and accounts. Do not bring project code. List all libraries in the README, and disclose anything pre-built if asked.

## Unknowns to ask the organisers at the opening
1. May we bring boilerplate, templates, personal libraries or Claude Code config (CLAUDE.md, skills)? Must the project repo be created at kickoff?
2. May we prepare ideas, mockups or research beforehand?
3. Judging criteria and weights, who the judges are, and whether Nova is judging, sponsoring or recruiting.
4. Prizes, and whether prizes are per person or per team.
5. Team size limit and whether swapping teams is allowed after formation.
6. Submission format: repo (public or private), video, written summary, platform (Luma, BuilderBase or other), and the deadline.
7. Demo length and format (live or video) at the 15:00 Sunday slot.
8. Dataset and talent search API terms: usage limits, whether the data may be stored, privacy and GDPR rules, and whether personal data can appear in demos.
9. How the 100 EUR Claude credits are distributed, whether they are per person or per team, and whether other model providers are allowed.
10. Is a working prototype required, or is a design pitch acceptable?
11. Is the exact start Dec 11 at 18:00 (Luma schedule) or Dec 10 (vibecoding.app listing)?

## BuilderBase page (read 2026-12-11, 14:55, after the link was shared)
Source: https://builderbase.com/event/claude-community-nova-hackathon-reinventing-networking (static
text only; anything loaded by JavaScript was not visible). The earlier research had not found it.
- "Dec 11 - 13, 2026 - Madrid, ES", "Hosted at Nova's Madrid office". Structured data: start
  2026-12-11T17:00 UTC, end 2026-12-13T16:00 UTC, so 18:00 Fri to 17:00 Sun Madrid time. The Luma
  email says the event ends at 18:00; the Luma schedule has closing and networking at 17:00.
- "Weekend-long Claude Code hackathon on reinventing how professionals meet and connect", "48h",
  "with a dataset and talent search API provided by Nova". Free, in person.
- "After the great success of our Claude Code hackathon with Causa Prima in October, we are back."
- Organiser: Pitchless, contact listed as a WhatsApp group:
  https://chat.whatsapp.com/DMgvXB32TJ4BZdhPskcgCm?mode=wwt
- Not on the page: schedule detail, judging, prizes, team size, submission, rules on prepared
  work, API documentation, credits, code of conduct. The /register sub-page showed only generic
  platform text.

## October 2026 edition: Madrid 48-hour Claude Code Hackathon (researched 2026-12-11, 15:00)
The edition the BuilderBase page refers to. Same venue and the same kind of event, so the closest
comparable found. Participant repos are self-reported.
- Luma: https://luma.com/claude-dyek. Fri 2 Oct 18:00 to Sun 4 Oct 18:00, Nova Talent's Madrid
  office, partners Nova Talent and Causa Prima, presented by Claude Community Events with
  Anthropic's support. About 50 seats; applications reviewed individually; **teams of 3-4
  assigned**; building time plus three 1-hour talks.
- Challenge: a 1v1 agent negotiation tournament ("The Bazaar - Cromos de Madrid", run by Causa
  Prima). Scoring: Negotiating 30, Market-making 30, **Judges 40**
  (https://github.com/alxvar/claude-hackathon-team-5/blob/main/bazaar-kit/RULES.md).
- 18 teams, per one team's repo (https://github.com/aaangelmartin/Cerebro).
- What the winning team handed in (Team 10, "Cerebro"; not confirmed as the official format): a
  3-minute video, an animated pitch deck with a PDF version, and a text written for the judges'
  form. It was 2nd on the game's server board and **won after the judges' pitch round**
  (https://github.com/aaangelmartin/Cerebro/issues/10).
- Team 5 (1st on the server board): a "control room" of Claude Code sessions with a
  chief-of-staff session; separate deciding from executing; per-person logs and a shared decision
  log (https://github.com/alxvar/claude-hackathon-team-5).
- No rule on prepared work found (Team 5's research predated the published rules; nothing says
  whether that was allowed). No judges, prizes or organiser recap found.
- Pitchless: a Madrid community (Meetup, 31 members, https://www.meetup.com/pitchless-community/)
  whose founder was one of October's hosts; not confirmed as the formal organiser.
