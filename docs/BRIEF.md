# Challenge brief

Sources: the organisers' deck "Nova_Hackathon_The_Challenge.pdf" (BuilderBase > Resources) and the
kickoff talks (`docs/kickoff/KICKOFF_TRANSCRIPT.md`).

## Brief (verbatim, deck)
"Build AI solutions that help people connect professionally."

"Start with the problems people actually have":
- "In architecture there are no job postings, there's 'knowing someone.'" (Architect, Seville)
- "I write thoughtful LinkedIn messages and nobody replies." (Product manager, Barcelona)
- "Back home I had a 15-year network. Here nobody knows who I am." (UX/UI designer, Malaga)
- "I don't know what to say or who to write to without being a pest." (Process engineer, Vigo)
- "At meetups it's always the same people, talking to each other." (Account executive, Madrid)
- "Changing jobs without my company finding out." (Solar energy engineer, Zaragoza)

"We want a variety of projects": 01 LinkedIn is broken: AI social networks; 02 New types of events
with AI; 03 New types of communities; 04 Agents that connect, advise or manage; 05 Mentoring;
06 Networks within companies; 07 Different ways of finding jobs (interns, blue collar); 08 Your own
idea. "We also value creativity."

From the kickoff (Ramon): connect "the right person to the right person at the right time". Go
niche, not another social network; something working by Saturday evening; quote users and bring
data; say who pays; test with other teams in the building (traction by Sunday scores better).

## Judging criteria (verbatim, deck)
- 50% MVP. "Works live, technical depth, good use of Claude and real use of the data."
- 25% Business. "A clear problem and user, who pays and why, and why now."
- 25% Pitch. "A clear story, a live demo (not a video) and on time."
- Jury: Javier Vadillo (Karumi), Ramon (Nova), Eduardo (Claude Community Madrid) and Cristian (Nova).

## What we submit (deck), Sun 15:30 on BuilderBase
1. A working product, with a link to the repo.
2. Up to 5 slides: problem, user, product, business and next steps.
3. A 1-minute video, in case the live demo fails.
Demo slot: 5 min (presentation and demo) + 3 min Q&A. Demos start 15:30; jury deliberation 18:00,
prizes 18:30. (Note: `AGENTS.md` says demos at 17:00; the deck says 15:30.)

## Nova dataset
- Kit: `resources/kit_hackathon_networking.zip` (also in BuilderBase > Resources). Unzip into `data/`
  (git-ignored).
  Excel to read by hand, plus one CSV and one JSON per table.
- 200 people answering 26 questions (`respuestas`), 788 work-history stages (`historial_laboral`),
  655 fictional companies (`empresas`), 415 relationships, who knows whom (`relaciones`), and
  `cuestionario` (what each column means). Join on the person id (R001...); companies on
  `empresa_id`.
- Synthetic: built from anonymised real trajectories and the networking problems Nova sees; names
  and companies invented. The kit's LEEME: "a starting point to discover problems, not a
  validation"; always say how many people a figure comes from ("80 of 200"); under 20 people, count
  cases instead of giving percentages.
- 80 people (P19 = Si) accept a 20-min interview: play them with Claude using
  `prompt_entrevista.txt`; treat what they say as a hypothesis, not proof.
- Richest columns: the open questions P2, P4, P7-P9, P11-P13, P17, P20-P22, P25. Two sides of the
  market: P22 (how each can help; everyone can mentor in something), P23 (hiring), P24-P25
  (messages received, what makes them reply). 8 recruiters (`rol_actual`).
- Terms: not stated beyond the above. Data stays in `data/` (see `nova-data-rules`).

## Nova Recruiter (instead of a talent search API)
- Nova's AI sourcing platform; search over 800M+ public profiles; anonymised for the hackathon
  (real experiences, no real names). Its MCP lets Claude search candidates and build lists.
- MCP Server URL: https://staging-parallax.preview.novatalent.com/recruiter/mcp (OAuth; already in
  `.mcp.json`, so run `/mcp` in Claude Code and sign in).
- Access: account at recruiter-staging.novatalent.com/login > Settings > MCP > subscribe to the
  Growth plan with Stripe's test card 4242 4242 4242 4242 (any future expiry, any CVC; staging, no
  real charge) > copy the MCP Server URL and add it to Claude as a custom connector.

## Constraints and prizes
- Venue open until 23:00 Fri, 22:00 Sat; from 09:00 Sat and Sun.
- Credits: 100 in Claude API credits per person (BuilderBase > Resources > Files), for the Claude
  Console, redeemed with your organization ID; one organization per person.
- Prizes: 1st 1,000 EUR in Amazon vouchers and lifetime Nova memberships for the team; 2nd and 3rd
  memberships; everyone gets a fast track to Nova.
