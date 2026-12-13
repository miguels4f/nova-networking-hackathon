# Routes · After the call (demo)

This branch (`feat/comunidad-demo`) is the demo of one part of Routes: what happens after the call, for one person changing career. The page is that person's phone and nothing else. It opens on Paquita, an operations manager who wants to found a company, at the moment the call with María ends: the private note ("After your call"). From there the person goes on to the invitation and into the community, with People, Q/A, Messages and the Routes agent. There is no guide beside the phone, no other profile, no mentor's phone and nothing before the call. The product demo with both sides and both communities (Founders and FDEs at Comillas) is on `feat/comunidad`.

Run `npm run demo` here and open http://localhost:5187/community/. On a wide window the phone is a card in the middle of the page. In a phone-sized window or frame it fills it.

## Mounting it in the pitch

Whoever presents drives the phone from outside. The page has no navigation beyond the phone's own.

- Every button names its action in `data-act`: `joinAfterCall`, `page:People`, `page:Q/A`, `page:Messages`, `page:Routes` and so on. A page on the same origin can frame this one and click them, as the guide on `main` does.
- For the private note, click `[data-act="dbExample"]` to fill in the demo note and then `#dbReflect button.primary` to continue.
- `?preview` opens already inside the community and `?preview&qa` on its Q/A.
- `?clinical` swaps in the other career change this app has: an ICU nurse moving into clinical research.
- Every other address opens the same phone. Refresh to restart: the phone keeps its state in memory only.
- `react/Stage.tsx`, the two-phone stage, is the same file as on `feat/comunidad` and is not used here.

Open **Routes.html** as a file to run it offline: the same phone, with local examples instead of Claude. The call, the mentor and the 55 other members of Founders are fictional.

## Live demo: Routes answers with Claude

`npm run demo` builds the app and starts the Caminos server, which needs `ANTHROPIC_API_KEY` in `../.env.local`. The phone then uses Claude for three things:

- **Routes tab.** The agent answers any question about the call follow-up and the community. Under each reply it may propose one button: meet a member, read an answer, a message drafted for the person from the call, a question worded for the community, or the meetup. The member reviews and sends; the agent never sends or posts.
- **Ask the community.** "Find similar questions" compares the text with the public questions.
- **Routes recommends.** The card on the community home. It is asked for during the call follow-up, so the community opens on it.

The agent is told the member's public profile, who the call was with (first name and role), the step that came out of it and what every member can already see: members, answers, open questions and the meetup. Private notes, the plan, ratings, drafts, connections and private messages never leave the phone (`communityContext` in `react/Routes.tsx`, with a test).

Still simulated: fictional members do not reply to messages, introductions send no email and meetings create no calendar invite. Without the server (Routes.html opened as a file), without an API key or when a call fails, the same screens fall back to local examples and Routes says so under its name.

`COMMUNITY_MODEL` in `../.env.local` picks the model for these calls (default `claude-opus-5-5`). Measured on 12 Dec with `claude-haiku-5-5`: a Routes reply takes 1.5 to 3 seconds and a recommendation about 1 second.

## Development

Run `npm ci`, `npm test` and `npm run build` here with Node 20. The build updates Routes.html and dist/index.html. Use `npm run dev` for local development; its `/api` calls go to the server started by `npm run demo`. The Caminos server serves the build at `/community/`. The iOS wrapper (`ios/run.command`) opens the phone alone with `?worker`, which also syncs its membership to Railway. The tests cover that every address opens the same phone on the note after the call (`react/main.test.tsx`).

The demo accounts already exist on Railway. Run `node seed-demo.mjs` to validate the roster locally. Adding `--apply` writes missing demo memberships to Railway. The API stores membership and first names. The offline demo bundles the fictional profiles and does not sync sessions to Railway.
