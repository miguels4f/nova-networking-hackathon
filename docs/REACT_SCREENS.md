# React screens of the seeker web (caminos/web-app)

The seeker web was one plain-JS page, `caminos/web/index.html` (kept until the React app replaces it).
The React + TypeScript + Vite app lives in `caminos/web-app/`. Same API, same look (the CSS is copied into
`web-app/src/styles.css`), same UI copy in Spanish. The change: **each screen is its own screen**. Routes,
mentors, the email draft, the guide and the call are no longer blocks stacked inside the interview chat.
Mario's review (12 Dec) applies to the call: booking, preparation and feedback are separate screens, no
green "Llamada reservada." banner, links shown as buttons.

**Look: style A "Limpio"** (Mario's pick, 12 Dec; `docs/DECISIONS.md`). One token block on `:root` in
`web-app/src/styles.css` (colours, type, spacing 4/8/12/16/24/32); rules read tokens only. White page, thin
lines instead of cards, serif titles, one blue accent, gold only for the Routes mark. The agent's lines are
plain text; the seeker's are grey bubbles. Removed in style A: «Empezar» (the interview starts by itself or on
the first text), the mode line («Conversación con Claude · sesión N»), the GOOGLE_CLIENT_ID note on the entry
screen (console only), the route labels «Desde, como tú» / «Destino sugerido» / «Hoy», the start chip, the
per-person «encaja contigo», the median line, the profile-field tooltip on mentor reasons (max two reasons
shown), kicker lines on the call screens. The top bar has one menu «⋯»: account line, «Lo que sé de ti»,
«Nueva conversación», «Salir». Where a table below still names a removed element, this paragraph wins.

**After the merge with main (12 Dec, 720ada2 and the commits before it).** The root `/` redirects to the
community app (`/comunidad/`, main's decision); the old one-file page `web/index.html` was removed on main, so
there is no fallback page. The React interview lives at **`/entrevista`** (sign-out also lands there); the
other paths stay. The interview follows the Routes tab of the community app: the agent opens the conversation
with no buttons (no «Empezar», «Terminar y ver mis caminos», «Ver mis caminos», «Hablar con el agente»); a
returning seeker whose profile is complete goes straight to `/caminos`; the routes open only when the server
says the profile is `complete`. The mic: in the interview, when the server has natural voice, it starts and
stops the ElevenLabs call (it continues after the text opener: the spoken agent says "I'm listening. Go
ahead." instead of greeting again; leaving the interview screen ends it; after the call the chat says whether
the transcript was saved, and opens the routes when the profile is complete). Otherwise, and on the other
screens, the mic is the browser's dictation. A failed route search has no retry button: the next message
searches again. The Routes logo is main's mark (two rings and a dotted route, `components/Logo.tsx`). Where a
table below still names a removed element, this paragraph wins.

Build: `cd caminos && npm run build` (typecheck server + app, tests, `vite build` to `web-app/dist`).
Run: `npm run dev`, then open `/entrevista` (the root goes to `/comunidad/`).
Front-end live reload: `npm run dev` in one terminal and `npm run web:dev` in another
(http://localhost:5174, `/api`, `/vendor`, `/mentor` and `/comunidad` go to the server on 5173).

## Shared code (scaffold)

| File | What |
|---|---|
| `web-app/index.html`, `vite.config.ts`, `tsconfig.json` | Vite entry and config |
| `src/main.tsx` | Mounts `<SessionProvider><App/></SessionProvider>` |
| `src/App.tsx` | Screen switch: picks the component for the current `Screen`; entry when signed out; lands on a booked call |
| `src/router.ts` | `Screen` type, `screenToPath` / `pathToScreen`, `useRouter()` (`go`, `back`, `replace`) on the History API |
| `src/api.ts` | `post(url, body)` with `authorization: Bearer <token>`, 401 → sign out; typed helpers per route; `getConfig()` |
| `src/session.tsx` | `SessionProvider` / `useSession()`: auth (localStorage `caminos.auth`, `caminos.demoId`, sessionStorage `caminos.msg`), `signIn`, `signOut`; seeker state shared by screens (intake, interview session id and history, routes, mentors per destination, guide history, voice flag) |
| `src/types.ts` | JSON shapes of every route |
| `src/labels.ts` | `LABELS`, `DRIVER_LABELS`, `whenText` (copied from the old page) |
| `src/components/Shell.tsx` | The page frame: `<main>` + top bar (avatar R, "Routes", who, optional "Volver", "Lo que sé de ti", "Salir") |
| `src/components/Msg.tsx` | One chat bubble (`agent` / `seeker` / typing) |
| `src/components/Composer.tsx` | Text box + mic (browser Web Speech, the old `listen()` logic) + Enviar + action buttons slot + note line |
| `src/styles.css` | The old page's CSS, unchanged, plus a few classes for the new screens |

Screen groups own only their folder (`src/screens/<group>/`). Shared files change only through the integrator.

## Screens and states

Paths are what the address bar shows; a reload on a path keeps the screen when its data can be fetched again
(calls), else falls back to the nearest screen that can (`/caminos`).

### Group `entry` — sign-in (`/` when signed out)

| State | What it shows | API |
|---|---|---|
| Loading config | Title «Encuentra a quien ya hizo tu camino», lead text | `GET /api/config` → `{ googleClientId }` |
| Google | GIS button (script `https://accounts.google.com/gsi/client`, `renderButton` outline pill large `continue_with`, `locale: es`, width 320) + skip button «Entrar sin cuenta de Google» | `POST /api/auth/google { credential }` → `{ token, account }` |
| Demo (no client id, or GIS failed to load) | Button «Continuar con Google (demo)» with the Google logo, note «Modo demo: no se conecta con Google (falta GOOGLE_CLIENT_ID).» or «No se ha podido cargar Google. Modo demo.»; skip button hidden | `POST /api/auth/demo { demoId }` (demoId from `caminos.demoId`) |
| Skip | «Entrar sin cuenta de Google» → «Entrando…» | `POST /api/auth/demo { demoId }` |
| Error | Red note «No se ha podido entrar: … Vuelve a intentarlo.», buttons re-enabled | — |
| Session expired | Red note with `caminos.msg` from sessionStorage («Tu sesión ha caducado. Vuelve a entrar.») | — |

On success: store `caminos.auth` (`{ token, account }`), and `caminos.demoId` for demo accounts.
Sign out (top bar «Salir»): forget the token, `google.accounts.id.disableAutoSelect()`, reload.

### Group `interview` — the interview by text and by voice, and the profile

**Interview** (`/entrevista`, signed in). Old: the `main` chat. Top bar who: «Modo demo · sin cuenta de Google» or
«<first name> · <email>».

| State | What it shows | API |
|---|---|---|
| Greeting, new seeker | Agent bubble «Hola, soy tu agente de Routes. Te haré unas preguntas…»; buttons «Empezar», «🎙️ Hablar con el agente» (only if `voice`) | `POST /api/seeker {}` → `{ voice, profile, sessions[{id, startedAt, turns, done}] }` |
| Greeting, returning (sessions with turns > 1) | «Hola de nuevo. Hemos hablado N veces…»; «Seguir hablando», «Ver mis caminos», voice button; intake = saved profile | same |
| Booked call exists | A button to the call screen («Tu charla con X · <hora>»), not a card in the chat | `POST /api/meetings {}` |
| Text interview | Bubbles; text box + mic + Enviar; «Terminar y ver mis caminos»; note «Conversación con Claude · sesión N» or «Sin Claude: guion fijo de preguntas · sesión N»; the agent line is spoken with `speechSynthesis` (es-ES) | `POST /api/turn { sessionId, history, end }` → `{ reply, done, intake, mode, session }` |
| Mic recording | Mic button «■ Parar» (class `on`); recording restarts through silences until stopped; then sends the box | browser Web Speech API |
| No speech recognition | Note «Este navegador no reconoce voz: escribe las respuestas.»; mic disabled | — |
| Voice interview (ElevenLabs) | Note «Conectando… (el navegador te pedirá el micrófono)», then «El agente habla (puedes interrumpirle)» / «Te escucho…»; transcript bubbles; corrections when interrupted; «Terminar y ver mis caminos» ends the session | `POST /api/voice/start {}` → `{ ready, signedUrl, dynamicVariables }`; client `@elevenlabs/client` `Conversation.startSession`; after each agent turn `POST /api/voice/turns { sessionId, history, end }` → `{ intake, mode }` (one at a time, re-run with the latest transcript) |
| Voice finished | «Conversación terminada. Preparando tus caminos…» → routes screen; dropped before start: «La llamada se cortó antes de empezar. Pulsa «Nueva conversación»…» | `POST /api/voice/turns { end: true }` |
| Done (`done: true` or «Terminar») | Go to the routes screen | — |
| «Nueva conversación» | New `sessionId`, empty history, greeting again | `POST /api/seeker` |
| Error | Note «Algo ha fallado: … Vuelve a intentarlo.» | — |

**Profile «Lo que sé de ti»** (`/perfil`, top-bar button, «Volver»). Old: the collapsible `.profile` panel.
Work-style chips (drivers + disciplines, sorted by score, `+`/`−` per point, evidence in `title`), then one row
per filled `LABELS` field; empty: «Aún nada.». Data: `intake` from the session state (filled by `/api/seeker`,
`/api/turn`, `/api/voice/turns`). No own API call.

### Group `routes` — caminos, mentors, email draft, guide

**Routes** (`/caminos`). Old: `showCaminos()`.

| State | What it shows | API |
|---|---|---|
| Loading | Agent line «Déjame buscar a gente que empezó donde estás tú…» (typing) | `POST /api/caminos { intake }` → `Route[]` |
| Found | Lead «He encontrado N caminos de gente que empezó donde estás tú…»; one card per destination: from-node (your role) ➜ destination node; «count de base personas…»; «Encaja contigo: …»; up to 6 paths (first name, years, company kind, «encaja contigo», step nodes); «y N más»; median line. Tap a card → mentors screen. Tap a job node/step → guide screen with «¿Qué es «X»? ¿Cómo se llega ahí desde donde estoy?» | — |
| None | «Todavía no he encontrado a nadie que saliera de donde estás tú. Cuéntame más o pregúntame lo que quieras.» | — |
| Error | «No he podido buscar tus caminos ahora mismo (…).» + «Reintentar» | — |
| Always | «Pregúntame…» button to the guide; «Nueva conversación» back to the interview | — |

**Mentors** (`/caminos/<i>`). Old: `mentorsFor()`. Seeker line «Me interesa X. ¿Con quién puedo hablar?»,
loading «Busco quién te lo puede contar mejor…», then «Para llegar a X, estas personas hicieron un camino
parecido al que buscas:» and one `.mentor` card each (first name, years since arrival, company kind, path,
grounded reasons with the profile field in `title`, button «Pedirle una charla» → draft screen).
None: «Ahora mismo no hay nadie disponible para hablar de X.» Error: «No he podido buscar mentores ahora mismo (…).»
API: `POST /api/mentors { intake, destination, bridge: route.bridge?.title, claude: true }` → `Mentor[]`.

**Email draft** (`/caminos/<i>/<mentorId>`). Old: `draftFor()`. Loading «Preparo el email para X…»; lead
(question present or missing); `.draft` card: «Borrador · no se envía todavía», subject, top, label + textarea
with the seeker's question (edits update `intake.question`), bottom, disabled «Enviar (aún no disponible)».
API: `POST /api/draft { intake, destination, bridge, mentorId, reasons }` → `{ to, subject, top, question, bottom, by }`.

**Guide** (`/preguntar`). Old: the chat in "explore" phase, `ask()`. Questions about jobs and routes; bubbles;
text box + mic. A question can arrive from a tapped node (`Screen.question`). Error: «No he podido responder: …».
API: `POST /api/ask { question, history: guideHistory.slice(-20), intake, routes, sessionId }` → `{ answer, mode }`
(`routes` = the routes on screen, `{ destination, paths: [{ steps }] }`).

### Group `call` — the call with a mentor who accepted (S1, S2, S3)

Data for all three: `POST /api/meetings {}` → `{ meetings: [{ requestId, mentorName, mentorRole, call: null | { when, jitsi, calendar, feedbackOpen, feedbackGiven, prep } }] }`.
Declines never reach the seeker. After sign-in, a seeker with a booked call lands on S1 of the latest call.

**S1 call** (`/charla/<requestId>`). Own screen: no interview greeting, no «Empezar». Top: «<Name> ha aceptado
hablar contigo», the time (`whenText`, Europe/Madrid, «(30 min)»), mentor role. Three buttons: «Preparar la
llamada» (→ S2), «Entrar a la llamada» (→ live call screen, inside Routes), «Añadir a Google Calendar» (new
tab); links styled as buttons. No green «Llamada reservada.» banner. No form on this screen. A button «Ya hemos hablado» → S3
(shown when `feedbackOpen` and not `feedbackGiven`; after feedback: note «Gracias por contarnos qué tal fue.»).
A button back to the agent (interview). Accepted, no time yet (main's booking flow: the mentor offered times
when accepting): «<Name> ha aceptado hablar contigo», «Elige una de las horas que te propone…» and one button
«Aprobar <hora>» per offered time (`/api/meetings` → `slots`; `POST /api/schedule { requestId, when }`, each side
then gets an email with the time and the `/reunion/<token>` link); after approving, S1 shows the booked call.
The call (`pool_meeting`: Jitsi room, brief, feedback) exists from the first read after the approval.

**S2 preparation** (`/charla/<requestId>/preparar`). Own screen with «Volver» to S1. «Qué contar de ti» + text,
«3 preguntas» + list. No grey «Plantilla del agente…» line. Loading «El agente prepara tu llamada…».
API: stored `call.prep`, else `POST /api/meetings/prep { requestId }` → `{ about, questions, by }`.

**S3 feedback** (`/charla/<requestId>/valoracion`). Own screen with «Volver». «¿Qué tal fue? (1 a 5)» radios,
«¿Qué has aprendido?» one line (max 200), «¿Quieres una segunda charla?» Sí/No, «Enviar». After send:
«Gracias por contarnos qué tal fue.» Not open yet: say the form opens after the call.
API: `POST /api/meetings/feedback { requestId, rating, learned, secondTalk: "yes" | "no" }` → `{ ok }`;
errors `too_early`, `already_given`, `bad_feedback` (400).

**Live call** (`/charla/<requestId>/llamada`, `screens/call/LiveCallScreen.tsx`). The video call inside Routes.
Full screen, no Shell. A Routes bar on top: mark, «Charla con <Name> · <hora>», red «Salir de la llamada».
Below: Jitsi embedded with the IFrame API of meet.jit.si (`https://meet.jit.si/external_api.js`, loaded
once), room taken from `call.jitsi` (`jitsi.ts`, only `meet.jit.si/<room>`), `prejoinConfig.enabled=false`,
`disableDeepLinking`, `chromeExtensionBanner: null`, display name = the seeker's first name. A plain
`#040404` box (140 × 72 px) covers Jitsi's logo at the top left: no text, no mark (Mario). «Salir de la
llamada» and Jitsi's own hang-up (`readyToClose`) go back to S1; leaving the screen always disposes the call.
Script fails to load: «No se ha podido cargar la videollamada.» + «Abrirla en otra pestaña». The mentor has
the same screen at `/mentor/r/<token>/llamada` (`pool/src/pages.ts` `pageLiveCall`, its own CSP with
`meet.jit.si`), opened from M2.

## Server (caminos/src/server.ts)

- `GET /` redirects to `/comunidad/` (main). Any other GET path that is not `/api`, `/mentor`, `/comunidad`,
  `/vendor`: files from `web-app/dist`, `index.html` for paths without a file (404 when `dist` is not built).
- All `/api` and `/mentor` routes unchanged; the React call routes (`/api/meetings*`) sit next to main's journey routes.
