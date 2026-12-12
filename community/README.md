# Routes · Communities

Open **Routes.html** in a browser to run the offline demo. Start with Founders or switch to FDEs at Comillas. Use **Before the call** to rehearse the introduction. On each phone, complete or skip the private reflection and choose **Join the Community**. Share a question, answer it from the other phone and send a private message.

The two phones share a session in memory. Refresh to restart. The preview simulates the interview, email and call. Offline Routes uses local examples. The directories contain fictional people, including 55 demo members in Founders and 35 in Comillas before the two participants join.

## Live demo: Routes answers with Claude

Run `npm run demo` here and open http://localhost:5187/community/. It builds the app and starts the Caminos server, which needs `ANTHROPIC_API_KEY` in `../.env.local`. Both phones then use Claude for three things:

- **Routes tab.** The agent answers any question about the call follow-up and the community. Under each reply it may propose one button: meet a member, read an answer, a message drafted for the person from the call, a question worded for the community, or the meetup. The member reviews and sends; the agent never sends or posts.
- **Ask the community.** "Find similar questions" compares the text with the public questions.
- **Routes recommends.** The card on the community home. It is asked for during the call follow-up, so the community opens on it.

The agent is told the member's public profile, who the call was with (first name and role), the step that came out of it and what every member can already see: members, answers, open questions and the meetup. Private notes, the plan, ratings, drafts, connections and private messages never leave the phone (`communityContext` in `react/Routes.tsx`, with a test).

Still simulated: fictional members do not reply to messages, introductions send no email and meetings create no calendar invite. Without the server (Routes.html opened as a file), without an API key or when a call fails, the same screens fall back to local examples and Routes says so under its name.

`COMMUNITY_MODEL` in `../.env.local` picks the model for these calls (default `claude-opus-5-5`). Measured on 12 Dec with `claude-haiku-5-5`: a Routes reply takes 1.5 to 3 seconds and a recommendation about 1 second.

## Development

Run `npm ci`, `npm test` and `npm run build` here with Node 20. The build updates Routes.html and dist/index.html. Use `npm run dev` for local development; its `/api` calls go to the server started by `npm run demo`. The Caminos server serves the build at `/community/`. Add `?worker` or `?student` for one phone, or `?role=helper` or `?role=mentor` for the other side.

The demo accounts already exist on Railway. Run `node seed-demo.mjs` to validate the roster locally. Adding `--apply` writes missing demo memberships to Railway. The API stores membership and first names. The offline demo bundles the fictional profiles and does not sync sessions to Railway.
