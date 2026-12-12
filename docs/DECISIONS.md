# Decisions log

Only decisions that hold today. Friday's product decisions (Next.js starter, the career-changer-only focus, the base and its grill-me: hero Inma, opt-out guides, curtain out) were superseded on Sat 12 Dec and removed; they are in git history.

| Date/time | Decision | Why | Cut / not doing |
|---|---|---|---|
| 2026-12-11 | Private GitHub repo, hackathon-mode rules (`AGENTS.md`) | Move fast as a team of 4 | Pull-request reviews |
| 2026-12-11 22:45 | Removed the Next.js starter: `src/`, `public/`, package and config files, `README.md`, `docs/PLAN.md` | The team restarts from the product in `docs/IDEA.md` | Starter app code (recoverable from commit `b3dedbc`) |
| 2026-12-11 23:00 | Dropped the AGENTS.md rule "never commit Nova Recruiter results" | It was a team-agent precaution; Nova has stated no terms | Red line 2 and `nova-data-rules` still apply |
| 2026-12-12 12:15 | `docs/IDEA.md` is the only product spec | Every agent and branch builds the same idea | Earlier product docs removed (in git history): Firstline, Vouch, Puente, Standing Yes, the Friday base and grill-me, pre-brief ideas, Javier's Friday ideas doc, the `shape-the-problem` skill |
| 2026-12-12 | Users: students and career changers, 20-35. Entry: "I want to work as X" or "I want to move into sector Y" | Students do not know which alumni already made their path; career changers are 93 of 200 in the kit | Older career changers as the hero |
| 2026-12-12 | Boardy-style intros: the agent writes to the mentor as a declared agent, with the seeker's own question in their words; double opt-in; the seeker only hears about accepts. First time: email plus a short onboarding; after that, requests go straight to accept or reject | Removes the cold approach and the fear of rejection; a declared agent is not an AI pretending to be a person | The seeker writing and sending the message; AI ghostwriting in the seeker's name |
| 2026-12-12 | Mentor match: Nova trajectory (same origin and destination, recent jump, bridge role), shared university, the mentor's onboarding answers, then feedback and second conversations. Claude ranks the top 10 with reasons that cite a profile field | A good match must be explainable and checkable | Reasons without a data point; `isOpenToOpportunities` as a signal |
| 2026-12-12 | The destination community (for example "FDEs de Comillas") is in the MVP from the start, fed by data and the agent | It answers "why do people come back" | A forum, a chat or a feed; news that does not come from a data point |
| 2026-12-12 | Who pays: universities. Nova's paid Recruiter MCP is the data partner (Ramon: build it outside Nova and use its MCP). Later: outplacement and companies | Universities want employability and cannot activate their alumni network | Nova as the main customer |
| 2026-12-12 | Data: one MySQL database on Railway (Hobby, $5/month, EU West Amsterdam) holds all app data: Nova profiles and trajectories, kit data, users, mentors, requests, interviews, meetings, communities, cache | One database the whole team writes to; Render free keeps no files, so nothing may live only in `data/` | SQLite, Supabase, Neo4j, JSON files as the store |
| 2026-12-12 | Backend: keep `caminos/` (TypeScript + `node:http`), driver `mysql2` with TLS. Hosting: Render free web service | Known stack, fixed public URL for the mentor email link | Django; a framework change; laptop + tunnel |
| 2026-12-12 | Sign-in: keep own Google Identity Services check + own session token (`feat/entry-google-signin`) | Already built | Supabase Auth |
