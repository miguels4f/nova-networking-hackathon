# Routes · After the call (demo)

This branch (`feat/comunidad-demo`) is the demo of one part of Routes: what happens after the call, for one person changing career. It opens on Paquita, an operations manager who wants to found a company, at the moment the call with María ends. It shows nothing before the call, no other profile and no mentor's phone. The product demo with both sides and both communities (Founders and FDEs at Comillas) is on `feat/comunidad`.

Run `npm run demo` here and open http://localhost:5187/community/. A guide for the presenter sits next to Paquita's phone. Its button does each step on the phone, the arrows (or the arrow keys) move between steps and **Restart** gives a new phone:

1. **Call follow-up.** A private note on what to remember. It never leaves the phone.
2. **Joining.** Joining the community is a separate choice. It opens on one member Routes recommends.
3. **People.** Who is on the same road and who already made it.
4. **Q/A.** Ask the community. Routes looks for a similar question first.
5. **Messages.** María stays pinned, with a first message waiting.
6. **Routes.** The agent answers and drafts the next step.

Other addresses: `?phone` opens the phone alone, without the guide. `?clinical` swaps in the other career change this app has, an ICU nurse moving into clinical research (it combines with `?phone`). Every other address opens the same demo.

Open **Routes.html** as a file to run it offline: the same guide and phone, with local examples instead of Claude. Refresh to restart. The call, the mentor and the 55 other members of Founders are fictional.

## Live demo: Routes answers with Claude

`npm run demo` builds the app and starts the Caminos server, which needs `ANTHROPIC_API_KEY` in `../.env.local`. The phone then uses Claude for three things:

- **Routes tab.** The agent answers any question about the call follow-up and the community. Under each reply it may propose one button: meet a member, read an answer, a message drafted for the person from the call, a question worded for the community, or the meetup. The member reviews and sends; the agent never sends or posts.
- **Ask the community.** "Find similar questions" compares the text with the public questions.
- **Routes recommends.** The card on the community home. It is asked for during the call follow-up, so the community opens on it.

The agent is told the member's public profile, who the call was with (first name and role), the step that came out of it and what every member can already see: members, answers, open questions and the meetup. Private notes, the plan, ratings, drafts, connections and private messages never leave the phone (`communityContext` in `react/Routes.tsx`, with a test).

Still simulated: fictional members do not reply to messages, introductions send no email and meetings create no calendar invite. Without the server (Routes.html opened as a file), without an API key or when a call fails, the same screens fall back to local examples and Routes says so under its name.

`COMMUNITY_MODEL` in `../.env.local` picks the model for these calls (default `claude-opus-5-5`). Measured on 12 Dec with `claude-haiku-5-5`: a Routes reply takes 1.5 to 3 seconds and a recommendation about 1 second.

## Development

Run `npm ci`, `npm test` and `npm run build` here with Node 20. The build updates Routes.html and dist/index.html. Use `npm run dev` for local development; its `/api` calls go to the server started by `npm run demo`. The Caminos server serves the build at `/community/`. The iOS wrapper (`ios/run.command`) opens the phone alone with `?worker`, which also syncs its membership to Railway. The guide's steps are checked by hand in a browser; the tests cover what the guide shows and that no address opens anything else (`react/Stage.test.tsx`).

The demo accounts already exist on Railway. Run `node seed-demo.mjs` to validate the roster locally. Adding `--apply` writes missing demo memberships to Railway. The API stores membership and first names. The offline demo bundles the fictional profiles and does not sync sessions to Railway.
