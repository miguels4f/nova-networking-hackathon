# Routes · Communities

Open **Routes.html** in a browser to run the offline demo. Start with Founders or switch to FDEs at Comillas. Use **Before the call** to rehearse the introduction. On each phone, complete or skip the private reflection and choose **Join the Community**. Share a question, answer it from the other phone and send a private message.

The two phones share a session in memory. Refresh to restart. The preview simulates the interview, email and call. Offline Routes uses local examples. The directories contain fictional people, including 55 demo members in Founders and 35 in Comillas before the two participants join.

## Development

Run `npm ci`, `npm test` and `npm run build` here with Node 20. The build updates Routes.html and dist/index.html. Use `npm run dev` for local development. The Caminos server serves the build at `/community/`. Add `?worker` or `?student` for one phone, or `?role=helper` or `?role=mentor` for the other side.

The demo accounts already exist on Railway. Run `node seed-demo.mjs` to validate the roster locally. Adding `--apply` writes missing demo memberships to Railway. The API stores membership and first names. The offline demo bundles the fictional profiles and does not sync sessions to Railway.
