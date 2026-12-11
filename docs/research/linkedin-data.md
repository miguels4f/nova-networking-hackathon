# LinkedIn data: why we do not scrape, and what we use instead

Checked Fri 11 Dec 2026, about 21:20, by web research (sources inline). Question from the team: could
a LinkedIn scraper give us more "people who made my jump" than Nova Recruiter?

## Scraping: no
- **Terms.** LinkedIn's User Agreement, section 8.2, bars "software, devices, scripts, robots or any
  other means or processes... to scrape or copy the Services, including profiles and other data"
  (https://www.linkedin.com/legal/user-agreement; wording via a summary tool, check the live page).
- **Courts.** hiQ v. LinkedIn ended in 2022 with hiQ in breach of contract, a permanent injunction,
  its data and code destroyed and a $500,000 judgment
  (https://newmedialaw.proskauer.com/2022/12/08/hiq-and-linkedin-reach-proposed-settlement-in-landmark-scraping-case/).
- **Lawsuits since then.**
  - Proxycurl was sued in January 2025 and shut down around 4 July 2025
    (https://nubela.co/blog/goodbye-proxycurl/).
  - ProAPIs signed a consent judgment in September 2026, per a law-firm blog; this is a secondary
    source (https://sigmalawgroup.com/blog/2026-09-18-linkedin-proapis-scraping-consent-judgment/).
- **EU fines.** France's CNIL fined KASPR EUR 240,000 in December 2024 for scraping LinkedIn contact
  details (https://cnil.fr/en/node/166441). In Spain this is personal data under the GDPR, and we have
  no legal basis for it.
- **Practice.** Logged-out views are blocked after a few profiles; scraping needs logged-in accounts,
  a headless browser and proxies, and accounts get banned. It would cost the weekend.
- **This event.** Nova said the LinkedIn API is not available and gave us Nova Recruiter as the
  stand-in (kickoff, part 3). Two of the four judges are from Nova. Our `nova-data-rules` forbid
  scraping services.

## LinkedIn's official ways in
- **Sign In with LinkedIn (OpenID Connect)** is self-serve but gives only ID, name, photo and email
  (https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2).
  The Connections API is for approved partners only
  (https://learn.microsoft.com/en-us/linkedin/shared/integrations/people/connections-api).
- **"Get a copy of your data"** (each member downloads their own) includes connections, many
  without email (https://www.linkedin.com/help/linkedin/answer/a566336). Third-party guides say the
  fast file arrives in minutes and the full archive in about 24 hours. A file with your own positions
  is not confirmed by an official source.
- **From 20 December 2026** the exported connections file reportedly loses contacts' emails, current
  employers and job titles (TechRadar quoting a LinkedIn post we could not open:
  https://techradar.com/pro/if-you-havent-downloaded-your-linkedin-connections-yet-do-it-now-on-december-20-your-exported-spreadsheet-will-lose-three-of-its-most-useful-columns-forever).
  At most it is a weekend demo with a teammate's consenting export, not a data strategy.

## What we use instead (grows with consent)
1. **Nova Recruiter MCP** for discovery: 800M+ anonymised profiles with career histories. First
   spike: can it search by past role ("now in strategy at an energy company, previously in
   consulting")?
2. **Opt-in jump stories** from people who made a switch: from where, to where, how long it took, one
   piece of advice, and how many calls a month they will take. Seed them this weekend with other
   participants. This is real data and traction by Sunday.
3. **Claude's web search tool** for public career-change stories (articles, interviews, podcasts),
   summarised with citations. These are stories, not profiles.

Pitch line: our data grows with consent. Every member adds their story, and Nova's network is the
search space, so the product makes Nova's network more valuable instead of depending on LinkedIn.
