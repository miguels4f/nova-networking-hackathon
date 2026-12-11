# Decisions log

| Date/time | Decision | Why | Cut / not doing |
|---|---|---|---|
| 2026-12-11 | Starter: Next.js + Claude API, private GitHub repo, hackathon-mode rules | Fastest path to a live web demo | Pull-request reviews |
| 2026-12-11 20:35 | Focus segment: career changers ("cambiar de carrera") | In the kit, 93 of 200 want to change sector (P10, 39) or name a career pivot as their biggest challenge (P9, 79); 76 of 200 want to meet someone who made their same transition (P11). Details: `docs/ANALYSIS.md` | Other segments for now: freelancers looking for clients, newcomers to a city, recruiters |
| 2026-12-11 22:45 | Removed the Next.js starter: `src/`, `public/`, package and config files, `README.md`, `docs/PLAN.md` | The team restarts from the agreed base (`docs/meetings/2026-12-11-team-base.md`) | Starter app code (recoverable from commit `b3dedbc`). Kept: skills, rules (`AGENTS.md`), `.gitignore`, `hackathon-reviewer`, all docs from 19:30 on |
| 2026-12-11 23:00 | Dropped the AGENTS.md rule "never commit Nova Recruiter results" (added 20:21) | Javier asked: it was a team-agent precaution, Nova has stated no terms | The general red line 2 and `nova-data-rules` rule 1 ("no real people data in the repo") are unchanged for now |
