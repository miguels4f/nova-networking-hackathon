---
name: shape-the-problem
description: Use right after the challenge brief is revealed, or whenever the team is about to start building a feature, to turn the brief into one sharp problem, 2-3 solution options with trade-offs, and a cut list that fits the remaining hours. Not for bug fixes.
---

# Shape the problem before building

Goal: in 30-45 minutes, leave with one problem statement, one chosen option, and a scope that a team can finish and demo by Sunday 15:30.

## Steps

1. **Read the brief and the judging criteria.** Copy both verbatim into `docs/BRIEF.md`. Note the dataset and API Nova provides, their limits (rate limits, fields, terms of use) and anything the brief forbids.
2. **Name the user and the moment.** One sentence: "<who> is trying to <job> when <situation>, and today it fails because <pain>." If the team cannot agree on one sentence, list the candidates and pick by: biggest pain the provided data can actually address.
3. **Requirements (R).** List 5-8 numbered requirements, each testable by looking at the demo. Mark each Must / Nice. Max 4 Musts.
4. **Options (A, B, C).** For 2-3 different approaches write: what the user sees, which Nova data/API it uses, how Claude is used, the riskiest unknown, rough hours. Make the options genuinely different (e.g. agent that acts vs. ranking UI vs. conversational coach).
5. **Fit check.** Table: requirements as rows, options as columns, ✅ / ⚠️ / ❌. Pick the option with all Musts ✅ and the smallest riskiest-unknown.
6. **Spike the riskiest unknown first** (max 1 hour): e.g. call the Nova API once, check data quality, prove Claude gives useful output on 3 real examples.
7. **Cut list.** Write what you will NOT build. Time-box: Friday = shape + spike + skeleton; Saturday = core flow end-to-end by 15:00, polish after; Sunday morning = demo hardening only, feature freeze 12:00.
8. **Record the decision** in `docs/DECISIONS.md`: date, option chosen, why, what was cut.

## Output

`docs/BRIEF.md` filled, `docs/DECISIONS.md` with the first entry, and a task list in `docs/PLAN.md` (use the `writing-plans` skill if the plan has more than ~6 steps).
