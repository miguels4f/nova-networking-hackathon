---
name: nova-data-rules
description: Use whenever code or a prompt touches the dataset or the Nova Recruiter MCP that Nova provides, before committing data files, before putting profile data in screenshots, slides or recordings, and before sending profile data to any service other than the Claude API.
---

# Handling Nova's people data

The challenge dataset is synthetic, but the Nova Recruiter MCP returns real professionals (anonymised for the hackathon). Treat it as personal data under GDPR: use it only for this hackathon, only as the organisers allow.

## Hard rules

1. **Never commit real data.** Dataset files go in `data/` (git-ignored). Check `git status` before every commit; if a data file shows up, stop and fix `.gitignore`.
2. **Never commit credentials.** API keys (Claude, Nova) live in `.env.local` only (git-ignored). If a key is ever committed or pasted in chat, rotate it immediately and tell the team.
3. **Read the terms first.** Write in `docs/BRIEF.md` what the organisers say about data use, retention and showing data in demos. If they say nothing, ask a mentor and note the answer.
4. **Minimum data to the model.** Send Claude only the fields a feature needs (e.g. headline, skills, goals), not emails, phone numbers or URLs unless the feature requires them.
5. **No other third parties.** Do not send profile data to other AI APIs, analytics, scraping services or public hosting without the team agreeing and the terms allowing it.
6. **Demo with care.** Prefer synthetic or consenting profiles (team members) on stage and in recordings.
7. **Counts only for people who did not sign up** (`docs/IDEA.md`): show them as numbers ("2 new alumni"), never by name. Names only for mentors who signed up.
8. **Delete after.** When the event ends, delete local copies of the dataset unless the terms say otherwise. Note the deletion in `docs/DECISIONS.md`.

## Quick check before each commit

```bash
git status --short
git diff --cached --stat
```

Nothing under `data/`, no `.env*` except `.env.example`, no CSV/JSON dumps of profiles.
