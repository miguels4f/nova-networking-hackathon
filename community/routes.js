// Routes tab: the Routes agent (caminos) as a native page of this app, one icon in the bottom bar.
// One chat with the agent: the interview, the route cards, the mentors and any question, in the same
// conversation. Talks to the caminos server on the same origin, so it only exists when this prototype
// is served by caminos at /comunidad/ (not in the standalone Comillas.html / Demo.html exports).
// Sign-in (Google) is asked only here: the rest of the community stays fictional and local.
// A chat request becomes a request in "My requests" and in Messages, like the other introductions.
const routesAvailable =
  window.comillasPair !== true &&
  /^https?:$/.test(location.protocol) &&
  location.pathname.startsWith('/comunidad')
const SR = window.SpeechRecognition || window.webkitSpeechRecognition
// randomUUID is missing outside secure contexts (http://<LAN IP> on a phone): never let it break the app.
const rtUuid = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)
const rtStore = {
  get: (k) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)
    } catch {}
  },
}
// Same keys as the standalone page at "/": signing in once works for both.
const rt = {
  auth: (() => {
    try {
      return JSON.parse(rtStore.get('caminos.auth'))
    } catch {
      return null
    }
  })(),
  phase: 'signin', // signin -> interview -> explore
  loaded: false,
  config: null,
  gisFailed: false,
  note: '',
  sessionId: rtUuid(),
  history: [], // interview turns {role: agent|seeker, text}
  guide: [], // questions after the interview {role: user|guide, text}
  log: [], // what the chat shows: bubbles and rich blocks
  intake: {},
  routes: [],
  terms: [],
  mentors: {}, // mentorId -> { m, dest }
  drafts: {}, // mentorId -> draft from /api/draft, or 'loading'
  requests: [],
  sentTo: {}, // mentorId -> true once the seeker sent an intro (a waiting request is never listed back)
  slotIx: {}, // mentorId -> which offered time the card shows
  sched: {}, // mentorId -> true while /api/schedule runs
  gone: {}, // mentorId -> true when the chat can no longer be booked
  cardNote: {}, // mentorId -> a one-line note on the proposal card
  busy: false,
  ending: false,
  started: false,
  sessions: 0,
  complete: false, // the agent has the whole profile: only then routes, mentors and the rest open
  voice: false, // natural voice (ElevenLabs) is configured on the server
  voiceLive: false,
  voiceMode: '', // connecting | listening | speaking
  conv: null,
  live: null, // realtime transcription of the call's microphone: the person's words while they talk (rtLiveStart)
  livePieces: [], // the line being said in a call: its finished pieces { said, clean } (clean: without the stumbles)
  livePart: '', // and the piece still changing
  text: '',
  listening: null,
  spoke: false,
  tts: false, // the server can read replies in the interview voice (/api/tts)
  actx: null, // one shared AudioContext, created in the tap that starts dictation
  src: null, // the audio source playing now
  speakId: 0, // bumped on every rtSpeak and rtSilence: a late audio answer for an older id is dropped
  speaking: false, // the agent's voice is playing
}

async function rtPost(url, data) {
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(rt.auth?.token ? { authorization: 'Bearer ' + rt.auth.token } : {}),
    },
    body: JSON.stringify(data),
  })
  const body = await r.json().catch(() => ({}))
  if (r.status === 401 && !url.startsWith('/api/auth/')) {
    rtSignOut('Your session ended. Sign in again.')
    throw new Error('signed out')
  }
  if (!r.ok) throw new Error(body.error || 'error ' + r.status)
  return body
}

// --- chat log -----------------------------------------------------------------------------------
function rtSay(role, text, extra = {}) {
  const item = { role, text, ...extra }
  rt.log.push(item)
  if (role === 'seeker') rt.stick = true // the person acted: follow the conversation to the end
  if (page === 'Routes') paintRoutes()
  return item
}
function rtUpdate(item, text) {
  item.text = text
  delete item.typing
  if (page === 'Routes') paintRoutes()
}
// Spoken replies after the interview: the interview agent's ElevenLabs voice through /api/tts, played with Web Audio;
// the browser's own voice when that is not available, so the agent never goes silent.
const rtAudio = () => {
  try {
    rt.actx ||= new (window.AudioContext || window.webkitAudioContext)()
    if (rt.actx.state === 'suspended') rt.actx.resume()
  } catch {
    rt.actx = null
  }
  return rt.actx
}
// What is read aloud: the reply without markdown marks, at most 800 characters (the server's limit), cut at a sentence end.
function rtSpeech(text) {
  const t = String(text)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#+|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (t.length <= 800) return t
  const cut = t.slice(0, 800)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return end > 200 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' '))
}
// Stops whatever is being said (and any answer still on its way).
function rtSilence() {
  rt.speakId++
  if (rt.src) {
    const s = rt.src
    rt.src = null
    s.onended = null
    try {
      s.stop()
    } catch {}
  }
  if (window.speechSynthesis) speechSynthesis.cancel()
  if (rt.speaking) {
    rt.speaking = false
    if (page === 'Routes') paintRoutes()
  }
}
function rtBrowserSpeak(text) {
  if (!window.speechSynthesis) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-US'
  speechSynthesis.speak(u)
}
async function rtFetchSpeech(text) {
  const r = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + rt.auth.token },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  })
  if (!r.ok) throw new Error('tts ' + r.status)
  return r.arrayBuffer()
}
function rtSpeak(text) {
  if (!rt.spoke) return
  rtSilence()
  const id = rt.speakId
  const say = rtSpeech(text)
  if (!say) return
  if (!rt.tts || !rt.auth?.token || !rtAudio()) return rtBrowserSpeak(say)
  rtFetchSpeech(say)
    .then((bytes) => rt.actx.decodeAudioData(bytes))
    .then(async (audio) => {
      if (id !== rt.speakId) return // a newer reply or a stop came first
      // A context that is not running plays nothing and throws nothing: give it a moment to resume, else fall back.
      if (rt.actx.state !== 'running') {
        await Promise.race([Promise.resolve(rt.actx.resume()).catch(() => {}), new Promise((r) => setTimeout(r, 300))])
        if (id !== rt.speakId) return
        if (rt.actx.state !== 'running') throw new Error('audio context not running')
      }
      const src = rt.actx.createBufferSource()
      src.buffer = audio
      src.connect(rt.actx.destination)
      const done = () => {
        if (rt.src !== src) return
        rt.src = null
        rt.speaking = false
        if (page === 'Routes') paintRoutes()
      }
      src.onended = done
      rt.src = src
      rt.speaking = true
      src.start()
      setTimeout(done, audio.duration * 1000 + 1000) // backstop in case onended never fires
      if (page === 'Routes') paintRoutes()
    })
    .catch(() => {
      if (id === rt.speakId) rtBrowserSpeak(say)
    })
}

// The Routes logo (routes-green.png through .routesLogo), the one mark of the design system, on every Routes screen.
const rtLogo = (size = 30) =>
  `<span class="routesLogo" style="width:${Math.round(size * 1.45)}px" aria-hidden="true"><img src="assets/routes-green.png" alt=""></span>`
const rtInitials = (name) =>
  `<span aria-hidden="true" class="avatar initials" style="--size:40px">${esc((name || '?')[0])}</span>`
const rtYears = (y) => (y < 1 ? 'less than a year' : y + (y === 1 ? ' year' : ' years'))
function rtTerm(title) {
  let i = rt.terms.indexOf(title)
  if (i < 0) i = rt.terms.push(title) - 1
  return `<button type="button" class="rtStep" data-act="rTerm:${i}">${esc(rtEn(title))}</button>`
}

// English on screen. The profiles (the kit, the pool) are in Spanish: the sector groups are a fixed list, kept
// here; job titles, kinds of company and reasons are put into English by the server once (/api/english) and
// remembered. For the screen only: what goes back to the server (a destination, a mentor) keeps its own words.
const RT_SECTORS = {
  'Construcción e inmobiliaria': 'Construction and real estate', 'Derecho y consultoría': 'Law and consulting',
  'Cultura, medios y diseño': 'Culture, media and design', 'Hostelería, turismo y ocio': 'Hospitality, tourism and leisure',
  'Tecnología': 'Technology', 'Retail y moda': 'Retail and fashion', 'Finanzas y seguros': 'Finance and insurance',
  'Salud': 'Healthcare', 'Sector público y tercer sector': 'Public and non-profit sector', 'Agroalimentación': 'Food and agriculture',
  'Logística': 'Logistics', 'Marketing y RR. HH.': 'Marketing and HR', 'Educación': 'Education',
  'Ciencia e investigación': 'Science and research', 'Industria y energía': 'Industry and energy',
}
const rtEn = (s) => (rt.en && rt.en[s]) || RT_SECTORS[s] || s
async function rtEnglish(texts) {
  rt.en ||= {}
  const todo = [...new Set(texts.filter((t) => typeof t === 'string' && t.trim() && !(t in rt.en) && !(t in RT_SECTORS)))]
  if (!todo.length) return
  try {
    // Never holds the screen for long: past 8 s the text shows as it is and the answer still lands for the next paint.
    const asked = rtPost('/api/english', { texts: todo.slice(0, 200) }).then((r) => Object.assign(rt.en, r.map || {}))
    await Promise.race([asked, new Promise((ok) => setTimeout(ok, 8000))])
  } catch {}
}

// The routes as a tree, not a pile of cards: the person's node on top, a trunk, and one branch per place people like
// them ended up. Tapping a node is the choice: its branch lights up and the search for people on it starts, with
// nothing to confirm. Geometry in a 340-wide box (the svg stretches to the column): nodes alternate left and right of the trunk.
const RT_ROW = 62
function rtTreeBlock(x) {
  const its = x.its.slice(0, 8)
  const ys = its.map((_, i) => 112 + i * RT_ROW)
  const height = ys.length ? ys[ys.length - 1] + 40 : 80
  x.grownAt ||= Date.now() // the tree grows once, when it first shows
  const grow = Date.now() - x.grownAt < 2600
  const picked = its.includes(rt.routes[x.pick]) ? rt.routes[x.pick] : null
  const branch = (i) => {
    const y = ys[i]
    const to = i % 2 ? 196 : 144
    return `M170 ${y - 36} C170 ${y - 10} ${i % 2 ? 180 : 160} ${y} ${to} ${y}`
  }
  const you = String(rt.intake?.currentRole || '').trim()
  return `<div class="rtTree ${grow ? 'grow' : ''} ${picked ? 'chosen' : ''}" style="height:${height}px">
    <svg viewBox="0 0 340 ${height}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="rtTreeG" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="${height}"><stop offset="0" stop-color="#066756"/><stop offset="1" stop-color="#34d399"/></linearGradient></defs>
      <path class="trunk" pathLength="1" d="M170 44 L170 ${ys.length ? ys[ys.length - 1] - 36 : 60}"/>
      ${its.map((it, i) => `<path class="${it === picked ? 'on' : ''}" pathLength="1" style="--d:${(0.35 + i * 0.14).toFixed(2)}s" d="${branch(i)}"/>`).join('')}
    </svg>
    <span class="rtTreeRoot">${icon('user', 16)}<b>You</b>${you ? `<small>${esc(you.length > 30 ? you.slice(0, 29) + '…' : you)}</small>` : ''}</span>
    ${its
      .map(
        (it, i) => `<button type="button" class="rtPick rtNode ${i % 2 ? 'r' : 'l'} ${it === picked ? 'on' : ''}" style="top:${ys[i] - 24}px;--d:${(0.55 + i * 0.14).toFixed(2)}s" data-act="rTree:${rt.routes.indexOf(it)}" aria-pressed="${it === picked}">
        <b>${esc(rtEn(it.destination))}</b><small>${it.count} ${it.count === 1 ? 'person' : 'people'}</small>
      </button>`,
      )
      .join('')}
  </div>`
}
// The people on the chosen route, as the same tree going on downwards: the sector, a branch per profile, and under
// the one that is opened, their path step by step, why they fit and the one thing to do. No names and no "ask":
// a profile is "Profile 1" until that person says yes, and the person only says "I'm interested", so nobody is
// ever turned down by name.
// "Profile 2": what a person on a route is called until they say yes (their place in the tree they were shown in).
function rtProfileLabel(id) {
  for (const x of rt.log) {
    const i = x.kind === 'mentors' ? x.ms.findIndex((m) => m.id === id) : -1
    if (i >= 0) return 'Profile ' + (i + 1)
  }
  return 'this profile'
}
// The last leaf of an open profile. First one button, "I'm interested". Then, in place: "How would you like to
// introduce yourself?", with a first version Routes wrote from the interview, theirs to change, and one button to
// send it. Nothing here looks like writing to a person by name: it is an introduction to a profile.
function rtIntroLeaf(x, m, i) {
  if (rt.requests.some((q) => q.mentorId === m.id) || rt.sentTo[m.id])
    return `<li class="go sent">${icon('check', 17)}<span><b>Your introduction is with Profile ${i + 1}.</b> I’ll let you know as soon as someone replies.</span></li>`
  if (x.intro !== m.id) return `<li class="go">${action('rIntro:' + m.id, 'I’m interested', 'arrow-right')}</li>`
  const d = rt.drafts[m.id]
  if (!d || d === 'loading') return `<li class="say"><b>How would you like to introduce yourself?</b><p class="fine rtTyping">Routes is writing a first version from what you told it…</p></li>`
  if (!d.subject) return `<li class="say"><b>How would you like to introduce yourself?</b><p class="fine">${esc(d.error || 'I couldn’t write a first version.')}</p>${action('rIntro:' + m.id, 'Try again', 'arrow-right', 'secondary')}</li>`
  return `<li class="say">
    <b>How would you like to introduce yourself?</b>
    <p class="fine">Routes wrote this from what you told it. Change anything you like: it goes in your words.</p>
    <textarea name="introMessage" data-id="${esc(m.id)}" rows="9" maxlength="1200" aria-label="Your introduction">${esc(rt.intros[m.id] ?? '')}</textarea>
    <p class="fine">No links or contact details: you exchange those once they say yes.</p>
    ${action('rConfirm:' + m.id, 'Send my introduction', 'send')}
  </li>`
}
// A plain first version when the server could not write one: only what can be said safely in the first person
// (their job, their city, where they want to go); they add the rest themselves.
function rtIntroFallback(d) {
  // Without Claude's version (selfIntro in caminos/src/claude.ts), the same four lines Javi chose: the shared move, where the
  // writer starts and is based, what pulls them, and the same call to action. Without Claude the interview keeps whole answers
  // in its fields ("I'm Miguel, an industrial engineer at Indra in Madrid."): only short, plain values go into a line.
  const p = rt.intake || {}
  const s = d.seeker || {}
  const plain = (v, max) => {
    const t = String(v || '').trim().replace(/[.!?\s]+$/, '')
    return t && t.length <= max && !/[.!?;]/.test(t) && !/^(i|i'm|i am|my|we)\b/i.test(t) ? t : ''
  }
  const role = plain(p.currentRole, 45)
  const city = plain(p.city, 30)
  const goal = rtEn(s.destination || '').trim()
  const why = String(p.motivation || '').trim().replace(/[.!?\s]+$/, '')
  const move = role && goal ? ` From ${role} to ${goal}.` : goal ? ` I'm heading for ${goal}.` : ''
  return [
    'You made the move I want to make.',
    `I'm trying to make the same move!${move}${city ? ` Based in ${city}.` : ''}`,
    why && why.length <= 200 ? `${why.charAt(0).toUpperCase() + why.slice(1)}.` : '', // their own words from the interview
    'Would love to chat and hear your advice!',
  ].filter(Boolean).join('\n\n')
}
function rtIntro(id) {
  const block = rt.log.find((x) => x.kind === 'mentors' && x.ms.some((m) => m.id === id))
  const entry = rt.mentors[id]
  if (!block || !entry) return
  block.intro = id
  block.open = id
  rt.intros ||= {}
  if (!rt.drafts[id]?.subject && rt.drafts[id] !== 'loading') {
    rt.drafts[id] = 'loading'
    rtPost('/api/draft', { destination: entry.dest.destination, bridge: entry.dest.bridge?.title ?? null, mentorId: id })
      .then((d) => {
        rt.drafts[id] = d
        rt.intros[id] ??= d.self || rtIntroFallback(d)
      })
      .catch((e) => (rt.drafts[id] = { error: 'I couldn’t write a first version: ' + e.message }))
      .then(() => paintRoutes())
  }
  rt.stick = true
  paintRoutes()
}
// The way into the community, once an introduction is out: one button under the conversation, never two.
function rtCommunityDoor() {
  for (let i = rt.log.length - 1; i >= 0; i--) if (rt.log[i].kind === 'community') rt.log.splice(i, 1)
  rtSay('agent', '', { kind: 'community' })
}
function rtMentorsBlock(x) {
  const ms = x.ms
  const dest = rt.mentors[ms[0]?.id]?.dest
  x.grownAt ||= Date.now()
  const grow = Date.now() - x.grownAt < 2200
  return `<div class="rtBranch ${grow ? 'grow' : ''}">
    ${dest ? `<span class="rtBranchRoot">${icon('route', 16)}${esc(rtEn(dest.destination))}</span>` : ''}
    <ul class="rtTwigs">${ms
      .map((m, i) => {
        const open = x.open === m.id
        const steps = m.path.filter((s, k) => s !== m.path[k - 1])
        const sent = rt.requests.some((q) => q.mentorId === m.id) || rt.sentTo[m.id]
        return `<li class="${open ? 'open' : ''}" style="--d:${(0.15 + i * 0.16).toFixed(2)}s">
        <button type="button" class="rtTwig" data-act="rProfile:${m.id}" aria-expanded="${open}">
          <b>Profile ${i + 1}${sent ? ' ' + icon('check', 15) : ''}</b>
          <small>Got there ${rtYears(m.yearsSinceArrival)} ago${m.now ? ' · ' + esc(rtEn(m.now)) : ''}</small>
        </button>
        ${open ? `<ul class="rtLeaves">
          ${steps.map((s, k) => `<li class="step"><small>${k === 0 ? 'Started as' : k === steps.length - 1 ? 'Today' : 'Then'}</small>${esc(rtEn(s))}</li>`).join('')}
          ${m.reasons.slice(0, 2).map((q) => `<li class="why">${esc(rtEn(q.text))}</li>`).join('')}
          ${rtIntroLeaf(x, m, i)}
        </ul>` : ''}
      </li>`
      })
      .join('')}</ul>
  </div>`
}
// Voice-first chat (Mario's v2, 13 Dec): no bubbles. Each line is loose text; the line being said is
// large ("now"), the one before is small ("prev"), older lines are smaller and faded ("old").
function rtItem(x, tier = 'old') {
  const j = rjItem(x) // the journey's cards: meeting, analysis (journey.js)
  if (j != null) return j
  if (x.kind === 'routes') return `<div class="rtBlock">${rtTreeBlock(x)}</div>`
  if (x.kind === 'mentors') return `<div class="rtBlock">${rtMentorsBlock(x)}</div>`
  if (x.kind === 'community') return `<div class="rtBlock rtDoor">${action('rCommunity', 'Go to your community', 'arrow-right')}</div>`
  return `<p class="rtLine ${x.role === 'seeker' ? 'you' : 'agent'} ${tier} ${x.typing ? 'rtTyping' : ''}">${esc(x.text)}</p>`
}
// The log with each text line's tier. While the browser dictates, or the person talks in a voice call, what was
// heard so far is the "now" line.
function rtLogBody() {
  const heard = rtHeard()
  const live = (rt.listening || heard) && !rt.keyboard
  const texts = rt.log.map((x, i) => (x.kind ? -1 : i)).filter((i) => i >= 0)
  const now = live ? -1 : texts.at(-1)
  const prev = live ? texts.at(-1) : texts.at(-2)
  return (
    rt.log.map((x, i) => rtItem(x, i === now ? 'now' : i === prev ? 'prev' : 'old')).join('') +
    (live ? `<p class="rtLine you now rtLive">${esc(heard || rt.text)}</p>` : '')
  )
}

// --- the page -----------------------------------------------------------------------------------
function rtSignInBody() {
  const google = rt.config?.googleClientId && !rt.gisFailed
  // Version A "Hill" (Mario, 13 Dec) in the design system's greens (docs/Routes-Design-System.pdf): the hill
  // drawing, Javi's green logo and wordmark straight on the page, a mint marker on the goal, the sign-in buttons
  // in one frosted card. Mock-ups: caminos/web-app/mockups/entrada/ (not committed).
  const demo = rt.config?.demo
  return `<div class="rtEntry">
    <div class="rtEntryArt" role="img" aria-label="Drawing of a path up a hill to a flag"></div>
    <span class="rtKicker"><span class="routesLogo" aria-hidden="true"><img src="assets/routes-green.png" alt=""></span>Routes</span>
    <div class="rtEntryBody">
      <h2>Find someone who already <em>made your move</em>. <span>Then make yours.</span></h2>
      <p class="rtLead">Your Routes personal assistant gets to know you, introduces you to people who started where you are, and then helps you make the same move: what to learn, who to talk to, what to do next.</p>
      ${google || demo || rt.note ? `<div class="rtEntryCard">
        ${google ? '<div id="routesGis"></div>' : ''}
        ${demo ? (google ? action('rDemo', 'Skip sign-in (demo)', '', 'link') : action('rDemo', 'Continue in demo mode', 'arrow-right')) : ''}
        ${rt.note ? `<p class="fine rtNote" role="status">${esc(rt.note)}</p>` : ''}
      </div>` : ''}
      ${google ? '<p class="fine">Signing in keeps your conversations so you can come back. After your first chat with a mentor, you can join the community of the job you want, with mentors and people on the same way.</p>' : '' /* nothing to explain when the only door is the demo */}
    </div>
  </div>`
}
// No buttons around the conversation: the person talks (tap anywhere) or types (menu > Type instead).
// Only the feedback chat after a meeting has its own (add the transcript, done).
function rtButtons() {
  return rt.phase === 'feedback' ? rjButtons() : ''
}
// Who is talking, for the light at the bottom: agent (blue), you (gold), idle (faint), wait (dim).
function rtVoiceState() {
  if (rt.voiceLive) {
    if (rt.voiceMode === 'connecting' || rt.voiceMuted) return 'wait'
    return rt.voiceMode === 'speaking' ? 'agent' : 'you'
  }
  if (rt.speaking) return 'agent'
  if (rt.listening) return 'you'
  if (rt.busy) return 'agent'
  return 'idle'
}
// What a tap anywhere does now, said at the bottom of the screen.
function rtHint() {
  if (rt.voiceLive)
    return rt.voiceMode === 'connecting'
      ? 'Connecting… allow the microphone'
      : rt.voiceMode === 'speaking'
      ? 'Routes is speaking… talk to interrupt, tap to end'
      : 'Listening… tap to end'
  if (rt.listening) return 'Listening… tap when you are done'
  if (rt.phase === 'explore') return '' // the tree is the conversation now: nothing to say, only to choose
  if (rt.busy) return 'Thinking…'
  if (rt.phase === 'feedback' && rt.fb?.done) return ''
  if (!rtCanTalk()) return 'Voice is not available here. Open the menu and choose Type instead'
  return rt.phase === 'explore' ? 'Tap anywhere to ask me something' : rt.phase === 'feedback' ? 'Tap anywhere and tell me how it went' : 'Tap anywhere to talk'
}
const rtCanTalk = () => (rt.voice && rt.phase === 'interview') || !!SR
// Tap anywhere on the talk (not on a card, a button or the menu): talk, send, or end the voice call.
function rtTap() {
  if (rt.menu) return rtMenu(false) // a tap outside the open menu only closes it
  if (rt.phase === 'explore') return // choosing on the tree: there is no talking to Routes here
  if (rt.keyboard) return
  if (rt.voiceLive) return rtVoiceStop()
  if (rt.busy || (rt.phase === 'feedback' && rt.fb?.done)) return
  if (!rtCanTalk()) return rtKeyboard(true)
  rtMic()
}
function rtMenu(open) {
  rt.menu = open
  paintRoutes()
}
function rtKeyboard(on) {
  rt.menu = false
  rt.keyboard = on
  if (on) {
    rtStopListening()
    rtVoiceStop()
  }
  paintRoutes()
  if (on) screenEl.querySelector('#routesSend textarea')?.focus()
}
// The keyboard fallback: the same bottom row as talking, with a text field and a send button where the hint was.
function rtComposer() {
  const done = rt.phase === 'feedback' && rt.fb?.done
  const off = rt.busy || done
  const hint = rt.phase === 'explore' ? 'Ask me anything: what a job is, how to get there…' : rt.phase === 'feedback' ? 'How did it go?' : 'Type here'
  return `${rtButtons()}<form id="routesSend">
    <div class="composer">
      ${rtSwitch()}
      <textarea aria-label="Message Routes" maxlength="500" rows="1" name="routesText" placeholder="${hint}" ${off ? 'disabled' : ''}>${esc(rt.text)}</textarea>
      <button class="rtSend" aria-label="Send" ${off || !rt.text.trim() ? 'disabled' : ''}>${icon('send', 20)}</button>
      ${rtYou()}
    </div></form>`
}
// What used to hide behind a tap on the logo is in plain sight, in the bottom row on both sides of the hint: one
// button to switch between talking and typing, and "You" (my profile, sign out), which opens this small menu.
function rtMenuBody() {
  return `<div class="rtMenu" role="menu">
    <button role="menuitem" data-act="rjProfile">${icon('user', 18)}My profile</button>
    <button role="menuitem" data-act="rSignOut">${icon('log-out', 18)}Sign out</button>
  </div>`
}
const rtSwitch = () =>
  `<button type="button" class="rtDockBtn" data-act="rType" aria-label="${rt.keyboard ? 'Talk instead' : 'Type instead'}">${icon(rt.keyboard ? 'mic' : 'keyboard', 20)}</button>`
const rtYou = () =>
  `<button type="button" class="rtDockBtn" data-act="rMenu" aria-label="You: my profile, sign out" aria-haspopup="menu" aria-expanded="${!!rt.menu}">${icon('user', 20)}</button>`
function routesBody() {
  if (rt.phase === 'signin') {
    // Sign-in keeps its header row (another change hides it with .rtTop:has(+ .rtEntry)).
    return `<div class="chatTop row rtTop">
      <span class="rtMark small">${rtLogo(28)}</span>
      <span class="identity"><strong>Routes</strong><small>Sign in to start</small></span>
    </div>${rtSignInBody()}`
  }
  const state = rtVoiceState()
  return `<div class="rtVoz ${state} ${rt.keyboard ? 'typing' : ''}">
    <span class="rtVozBrand">${rtLogo(30)}Routes</span>
    ${rt.notifications.length ? `<button type="button" class="rtVozMark rtBell ${rjBellOn() ? 'unread' : ''}" data-act="updates" aria-label="Notifications">${icon('bell', 21)}</button>` : ''}
    ${rt.menu ? rtMenuBody() : ''}
    <div class="log" role="log" aria-label="Conversation with Routes">${rtLogBody()}</div>
    <div class="rtAurora" aria-hidden="true"><i></i><i></i><i></i></div>
    ${rt.phase === 'explore' ? `<div class="rtDock"><p class="rtHint"></p>${rtYou()}</div>` : rt.keyboard ? rtComposer() : `${rtButtons()}<div class="rtDock">${rtSwitch()}<p class="rtHint" role="status">${rtHint() ? `<span>${rtHint()}</span>` : ""}</p>${rtYou()}</div>`}
  </div>`
}
function paintRoutes() {
  if (page !== 'Routes') return
  if (!rt.loaded) rtLoad()
  const field = screenEl.querySelector('#routesSend textarea')
  const typing = field && field === document.activeElement
  const oldLog = screenEl.querySelector('.log')
  const nearEnd = !oldLog || oldLog.scrollHeight - oldLog.scrollTop - oldLog.clientHeight < 80
  const position = oldLog?.scrollTop || 0
  screenEl.innerHTML = routesBody()
  const log = screenEl.querySelector('.log')
  if (log) log.scrollTop = nearEnd || rt.stick ? log.scrollHeight : position
  if (log && !rt.busy) rt.stick = false
  const box = screenEl.querySelector('#routesSend textarea')
  if (box) {
    rtFit(box)
    if (typing && !box.disabled) box.focus({ preventScroll: true })
  }
  const gis = screenEl.querySelector('#routesGis')
  if (gis && window.google?.accounts?.id)
    google.accounts.id.renderButton(gis, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', locale: 'en', width: Math.max(200, Math.min(400, gis.clientWidth || 300)) })
}
function rtFit(box) {
  box.style.height = 'auto'
  box.style.height = Math.min(116, box.scrollHeight) + 'px'
}

// --- sign-in --------------------------------------------------------------------------------
async function rtLoad() {
  rt.loaded = true
  if (rt.auth?.token && rt.auth.account) return rtEnter()
  try {
    rt.config = await (await fetch('/api/config')).json()
  } catch {
    rt.config = { googleClientId: '' }
  }
  if (rt.config.googleClientId && !window.google?.accounts?.id) {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => {
      google.accounts.id.initialize({
        client_id: rt.config.googleClientId,
        callback: (r) => rtSignIn('/api/auth/google', { credential: r.credential }),
        // On Android phones (a Chrome tab or the installed app) Google's popup cannot hand the sign-in back (a blank
        // accounts.google.com/gsi/transform tab): there the page goes to Google and comes back through the server
        // (POST /api/auth/google/redirect stores the session and reopens /comunidad/). Computers keep the popup.
        ...(rtAndroid() ? { ux_mode: 'redirect', login_uri: location.origin + '/api/auth/google/redirect' } : {}),
      })
      paintRoutes()
    }
    s.onerror = () => {
      rt.gisFailed = true
      rt.note = rt.config.demo ? 'Google could not be loaded.' : 'Google could not be loaded. Check the connection and reload the page.'
      paintRoutes()
    }
    document.head.appendChild(s)
  }
  paintRoutes()
}
// Opened from the home-screen icon (display-mode standalone), not in a browser tab.
const rtInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
// Android phones and the iPhone app (its web view says RoutesApp): Google's popup cannot come back there, redirect instead.
const rtAndroid = () => /android|RoutesApp/i.test(navigator.userAgent)
// On Android the installed app shares Chrome's storage: a sign-in finished in Chrome ("Sign in in Chrome") is picked up
// here as soon as it is stored, or when the person comes back to the app.
function rtAdoptStoredAuth() {
  if (rt.auth?.token) return
  let a = null
  try {
    a = JSON.parse(rtStore.get('caminos.auth'))
  } catch {}
  if (!a?.token || !a.account) return
  rt.auth = a
  rt.note = ''
  rtEnter()
}
window.addEventListener('storage', (e) => e.key === 'caminos.auth' && rtAdoptStoredAuth())
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && (rtAdoptStoredAuth(), rtHandoffPoll()))
// A sign-in started here can finish in the browser, which keeps its own storage (the installed app on Android). The server
// keeps it under this page's g_csrf_token (Google's random cookie, sent through Google with the sign-in); the app collects it
// with that value. Values seen in the last hour are remembered, as Google may set a new one when the page reloads.
const RT_CSRF_MS = 60 * 60 * 1000
function rtCsrfValues() {
  let seen = []
  try {
    seen = JSON.parse(rtStore.get('routes.csrf')) || []
  } catch {}
  const now = /(?:^|;\s*)g_csrf_token=([^;]+)/.exec(document.cookie)?.[1]
  seen = seen.filter((x) => x?.v && Date.now() - x.at < RT_CSRF_MS)
  if (now && !seen.some((x) => x.v === now)) seen = [...seen, { v: now, at: Date.now() }].slice(-5)
  rtStore.set('routes.csrf', seen.length ? JSON.stringify(seen) : null)
  return seen.map((x) => x.v)
}
let rtHandoffBusy = false
async function rtHandoffPoll() {
  if (rt.auth?.token || rtHandoffBusy || document.visibilityState !== 'visible') return
  const values = rtCsrfValues()
  if (!values.length) return
  rtHandoffBusy = true
  try {
    for (const n of values) {
      const r = await (await fetch('/api/auth/handoff?n=' + encodeURIComponent(n))).json()
      if (r?.ready && r.token && r.account && !rt.auth?.token) {
        rt.auth = { token: r.token, account: r.account }
        rtStore.set('caminos.auth', JSON.stringify(rt.auth))
        rtStore.set('routes.csrf', null)
        rt.note = ''
        rtEnter()
        break
      }
    }
  } catch {}
  rtHandoffBusy = false
}
setInterval(rtHandoffPoll, 3000)
async function rtSignIn(url, data) {
  try {
    const r = await rtPost(url, data)
    rt.auth = { token: r.token, account: r.account }
    rtStore.set('caminos.auth', JSON.stringify(rt.auth))
    if (r.account.demo) rtStore.set('caminos.demoId', r.account.seekerId)
    rt.note = ''
    rtEnter()
  } catch (e) {
    rt.note = 'Could not sign in: ' + e.message + '.'
    paintRoutes()
  }
}
function rtSignOut(note = '') {
  rtStopListening()
  rtSilence() // the previous person's reply must not go on over the sign-in screen
  rt.conv?.endSession() // its onDisconnect finds voiceLive off and does nothing
  rtLiveStop()
  Object.assign(rt, { voiceLive: false, voiceMode: '', conv: null })
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect()
  if (rt.auth?.account?.demo) rtStore.set('caminos.demoId', null) // a demo sign-out forgets the person: the next skip starts from scratch
  rtStore.set('caminos.auth', null)
  rjStopPolling()
  Object.assign(rt, { auth: null, phase: 'signin', loaded: false, note, menu: false, keyboard: false, log: [], history: [], guide: [], routes: [], requests: [], asked: [], sentTo: {}, slotIx: {}, sched: {}, gone: {}, cardNote: {}, community: null, posts: [], feed: null, notifications: [], notifSeen: new Set(), joinClosed: new Set(), fb: null, analyses: {}, complete: false, routesFailed: false, mentorSearch: new Map(), sessions: 0, intake: {}, started: false, busy: false, ending: false, text: '', sessionId: rtUuid() })
  render() // locks the app again: only the agent until the next person joins a community
}
async function rtEnter() {
  rt.phase = 'interview'
  paintRoutes()
  try {
    const f = await rtPost('/api/seeker', {})
    rt.sessions = f.sessions.filter((s) => s.turns > 1).length
    rt.complete = !!f.complete
    rt.voice = !!f.voice
    rt.tts = !!f.tts
    if (rt.sessions) rt.intake = f.profile
    rjApply(f, false)
    const fresh = !rt.log.length
    if (fresh && rt.complete) {
      rtSay('agent', `Welcome back. I remember what you told me. Here are your routes again.`)
      rt.phase = 'explore'
      rt.started = true
      rtShowRoutes()
    } else if (fresh) {
      rt.started = true
      rtTurn() // the agent opens the conversation (on a return, it asks only for what is missing)
    } else paintRoutes()
    if (fresh) rjResume()
    render()
  } catch (e) {
    if (rt.auth) rtSay('agent', 'I can’t reach the server right now (' + e.message + '). Try again in a moment.')
  }
}

// --- the conversation -----------------------------------------------------------------------
async function rtTurn() {
  rt.busy = true
  const wait = rtSay('agent', '…', { typing: true })
  let r
  try {
    r = await rtPost('/api/turn', { sessionId: rt.sessionId, history: rt.history, end: rt.ending })
  } catch (e) {
    rt.busy = false
    return rtUpdate(wait, 'I couldn’t answer just now (' + e.message + '). Send that again.')
  }
  rt.history.push({ role: 'agent', text: r.reply })
  rt.intake = r.intake
  rt.complete = !!r.complete
  rt.busy = false
  rtUpdate(wait, r.reply)
  rtSpeak(r.reply)
  if (r.done && rt.complete) rtExplore()
}
function rtExplore() {
  rt.phase = 'explore'
  rt.started = true
  rtShowRoutes()
}
async function rtShowRoutes() {
  const wait = rtSay('agent', 'Let me look for people who started where you are…', { typing: true })
  let its
  try {
    its = await rtPost('/api/caminos', { intake: rt.intake })
  } catch (e) {
    rt.routesFailed = true
    return rtUpdate(wait, 'I couldn’t look for your routes right now (' + e.message + '). Write anything and I’ll try again.')
  }
  rt.routesFailed = false
  rt.routes.push(...its)
  // The search animation plays once, here, before the tree: while it plays, everything the tree will open is fetched
  // (the people on every route, ranked, and their texts in English), so a tap on a sector opens its branch at once.
  // Never shorter than 2.5 s (it should read as a search, not a flicker) nor longer than 20 s: past that the tree
  // shows and whatever is still on its way arrives behind it.
  if (its.length) {
    const people = its.map((it) => rtMentorsFor(it)) // started now: they take the longest
    people.forEach((p) => p.catch(() => {}))
    // The animation's own cards show these titles: in English before it starts.
    await rtEnglish(its.flatMap((it) => [it.bridge?.title, ...(it.currentTitles || []), ...(it.companyKinds || []), ...(it.paths || []).flatMap((p) => [...p.steps, p.companyKind])]))
    const stopShuffle = typeof rtShuffle === 'function' ? rtShuffle(its, { lang: 'en' }) : () => {}
    const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))
    const ready = Promise.all(people.map((p) => p.then((ms) => rtEnglish(ms.flatMap((m) => [m.now, ...m.path, ...m.reasons.map((q) => q.text)]))).catch(() => {})))
    await Promise.all([pause(2500), Promise.race([ready, pause(20000)])])
    stopShuffle()
  }
  rtUpdate(
    wait,
    its.length
      ? `I found ${its.length === 1 ? 'one route' : its.length + ' routes'} taken by people who started where you are. Tap the one that pulls you.`
      : 'I haven’t found anyone who left from where you are yet. Tell me more, or ask me anything.',
  )
  if (its.length) rtSay('agent', '', { kind: 'routes', its })
  if (rt.requests.length || Object.keys(rt.sentTo).length) rtCommunityDoor()
}
// One mentor search per route (Claude ranks them, which takes 7 to 10 s): all started during the one search animation
// before the tree, reused on tap, retried after a failure.
function rtMentorsFor(it) {
  rt.mentorSearch ||= new Map()
  if (!rt.mentorSearch.has(it)) {
    const p = rtPost('/api/mentors', { intake: rt.intake, destination: it.destination, bridge: it.bridge?.title, claude: true })
    p.catch(() => rt.mentorSearch.delete(it))
    rt.mentorSearch.set(it, p)
  }
  return rt.mentorSearch.get(it)
}
async function rtShowMentors(it) {
  // One branch open at a time: choosing another sector closes the one before (its lines and its profiles). What was
  // sent from it stays sent, and shows again if that sector is chosen again.
  for (let i = rt.log.length - 1; i >= 0; i--) if (rt.log[i].branch) rt.log.splice(i, 1)
  rtSay('seeker', `I’m interested in ${rtEn(it.destination)}. Who can I talk to?`, { branch: true })
  rt.busy = true
  const wait = rtSay('agent', 'Opening that branch…', { typing: true, branch: true })
  let ms
  // No animation here: the search already played once before the tree, and this route's people came with it. Only
  // if they are still on their way (a slow answer, a retry) does this line show for a moment.
  try {
    ms = await rtMentorsFor(it)
    await rtEnglish(ms.flatMap((m) => [m.now, ...m.path, ...m.reasons.map((r) => r.text)]))
  } catch (e) {
    rt.busy = false
    return rtUpdate(wait, 'I couldn’t open that branch right now (' + e.message + '). Tap it again.')
  }
  rt.busy = false
  for (const m of ms) rt.mentors[m.id] = { m, dest: it }
  rtUpdate(wait, ms.length ? `To get to ${rtEn(it.destination)}, these profiles took a route like the one you’re after. Open one:` : `Nobody is available to talk about ${rtEn(it.destination)} right now.`)
  if (ms.length) rtSay('agent', '', { kind: 'mentors', ms, branch: true })
}
async function rtAsk(q) {
  rtSay('seeker', q)
  rt.busy = true
  const wait = rtSay('agent', '…', { typing: true })
  try {
    const routes = rt.routes.map((it) => ({ destination: it.destination, paths: (it.paths || []).map((p) => ({ steps: p.steps })) }))
    const r = await rtPost('/api/ask', { question: q, history: rt.guide.slice(-20), intake: rt.intake, routes, sessionId: rt.sessionId })
    rt.guide.push({ role: 'user', text: q }, { role: 'guide', text: r.answer })
    rt.busy = false
    rtUpdate(wait, r.answer)
    rtSpeak(r.answer)
  } catch (e) {
    rt.busy = false
    rtUpdate(wait, 'I couldn’t answer: ' + e.message)
  }
}
async function rtSend() {
  const t = rt.text.trim()
  if (!t || rt.busy) return
  rtStopListening()
  rt.text = ''
  if (rt.phase === 'explore' && rt.routesFailed) return rtSay('seeker', t), rtShowRoutes()
  if (rt.phase === 'explore') return rtAsk(t)
  if (rt.phase === 'feedback') return rjFeedbackSend(t)
  rt.history.push({ role: 'seeker', text: t })
  rtSay('seeker', t)
  await rtTurn()
}

// --- voice -------------------------------------------------------------------------------------
// The mic. During the interview, with ElevenLabs configured, it opens a natural spoken conversation
// (ElevenLabs listens and speaks, Claude is the brain, our server extracts the profile). Otherwise,
// and after the interview, it is the browser's dictation: tap, talk, tap again and it is sent.
function rtMic() {
  if (rt.voice && rt.phase === 'interview') return rt.voiceLive ? rtVoiceStop() : rtVoiceStart()
  if (rt.listening) {
    rtStopListening()
    return rt.text.trim() ? rtSend() : paintRoutes()
  }
  rtListen()
}
function rtStopListening() {
  if (rt.listening) {
    const r = rt.listening
    rt.listening = null
    r.onend = null
    r.stop()
  }
}
function rtListen() {
  rtSilence() // the person talks: the agent stops
  rtAudio() // created and resumed here, inside the tap, so the browser lets the replies play
  if (!SR) return notify('Voice input is not available in this browser. Type instead.')
  const rec = new SR()
  rec.lang = 'en-US'
  rec.interimResults = true
  rec.continuous = true
  const before = rt.text ? rt.text.trim() + ' ' : ''
  rec.onresult = (e) => {
    rt.text = before + [...e.results].map((x) => x[0].transcript).join(' ')
    const cap = screenEl.querySelector('.rtLive')
    if (cap) cap.textContent = rt.text
    const box = screenEl.querySelector('#routesSend textarea')
    if (box) {
      box.value = rt.text
      rtFit(box)
      box.form.querySelector('button[aria-label=Send]').disabled = !rt.text.trim()
    }
  }
  rec.onerror = (e) => {
    if (e.error === 'aborted') return
    rtStopListening()
    paintRoutes()
    notify(
      e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Allow the microphone for this site to talk to Routes.'
        : e.error === 'no-speech'
        ? 'I didn’t hear anything. Tap the mic and try again.'
        : 'Voice input is not available here. Type instead.',
    )
  }
  // The browser stops on its own after a silence: send what was heard.
  rec.onend = () => {
    if (rt.listening !== rec) return
    rt.listening = null
    rt.text.trim() ? rtSend() : paintRoutes()
  }
  rt.listening = rec
  rt.spoke = true // the person talks: the agent's answers are read aloud
  try {
    rec.start()
  } catch {
    rt.listening = null
    return notify('Voice input is not available here. Type instead.')
  }
  paintRoutes()
}

// Live words in a voice call. The call returns a line only once the person has finished it, so the same microphone
// audio also goes to ElevenLabs' realtime transcription (one-use token from /api/voice/start) and the words show
// while they talk. People stumble when they talk: the transcription drops repeated words as it goes and, a moment
// after each piece ends, sends it again without the fillers and false starts (the server's instruction, liveEdit);
// that clean text is also what stays on screen as their line. Display only: what the agent hears and what we save
// still come from the call. Whatever fails here, the call goes on without the live words.
const rtPieces = (pieces) => pieces.map((p) => p.clean ?? p.said).filter(Boolean).join(' ')
const rtWords = (t) => (t || '').split(/\s+/).filter(Boolean).length
const rtHeard = () => (rt.voiceLive && rt.voiceMode === 'listening' ? (rtPieces(rt.livePieces) + ' ' + rt.livePart).trim() : '')
function rtLiveShow() {
  const cap = screenEl.querySelector('.rtLive')
  const text = rtHeard()
  if (cap && text) {
    cap.textContent = text
    const log = cap.closest('.log')
    if (log) log.scrollTop = log.scrollHeight
  } else if (cap || text) paintRoutes() // the line appears or goes
}
function rtLiveStart(token, model, edit) {
  const input = rt.conv?.input // the call's microphone: each message is [16-bit samples, level]
  const format = rt.conv?.connection?.inputFormat
  const lib = window.ElevenLabsClient
  if (!token || !model || !input?.addListener || format?.format !== 'pcm' || !lib?.Scribe) return
  try {
    const rate = format.sampleRate
    // A piece ends at a short pause, so it is usually closed before the call hands over the finished line.
    const scribe = lib.Scribe.connect({ token, modelId: model, audioFormat: 'pcm_' + rate, sampleRate: rate, commitStrategy: 'vad', vadSilenceThresholdSecs: 0.5, ...(edit ? { noVerbatim: true, transcriptEdit: edit } : {}) })
    const live = { scribe, input, open: false, skip: false, tail: 0, feed: null, shown: null }
    rt.live = live
    let parts = []
    let size = 0
    // The call cuts the audio about every 30 ms; the transcription wants pieces of 0.1 s or more.
    live.feed = (e) => {
      const pcm = e.data?.[0]
      if (!live.open || !pcm?.buffer) return
      parts.push(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength))
      size += pcm.byteLength
      if (size < rate * 0.2) return // 16-bit samples are rate * 2 bytes a second
      let bytes = ''
      for (const p of parts) bytes += String.fromCharCode.apply(null, p)
      parts = []
      size = 0
      try {
        scribe.send({ audioBase64: btoa(bytes) })
      } catch {
        rtLiveStop()
      }
    }
    const mine = (fn) => (d) => rt.live === live && fn(d) // a call that already ended says nothing
    scribe.on(lib.RealtimeEvents.SESSION_STARTED, mine(() => (live.open = true)))
    // A piece often opens with one invented word ("Yes.", "Mm-hmm.") that its next partial takes back, also in the
    // silence after a line: a piece counts, on screen and as still open, from its second word.
    scribe.on(lib.RealtimeEvents.PARTIAL_TRANSCRIPT, mine((d) => {
      if (live.skip) return
      rt.livePart = rtWords(d.text) >= 2 ? d.text : ''
      if (rt.livePart) live.tail = 0
      rtLiveShow()
    }))
    scribe.on(lib.RealtimeEvents.COMMITTED_TRANSCRIPT, mine((d) => {
      if (live.skip) return void (live.skip = false) // the end of a piece the call already gave us whole
      if (live.tail && Date.now() - live.tail < 2000 && rtWords(d.text) < 2) return void (live.tail = 0) // the same, for a one-word piece
      if (d.text) rt.livePieces.push({ said: d.text, clean: null })
      rt.livePart = ''
      rtLiveShow()
    }))
    // The same piece again, cleaned. It can come after the next piece began, or after the call's finished line.
    scribe.on(lib.RealtimeEvents.EDITED_TRANSCRIPT, mine((d) => {
      const waits = (p) => p.clean == null && p.said === d.text
      const now = rt.livePieces.find(waits)
      const then = now ? null : live.shown?.pieces.find(waits)
      if (typeof d.edited_text !== 'string' || !(now || then)) return // '' is a piece that was only fillers
      ;(now || then).clean = d.edited_text
      if (now) rtLiveShow()
      else rtUpdate(live.shown.item, rtPieces(live.shown.pieces))
    }))
    scribe.on(lib.RealtimeEvents.CLOSE, mine(rtLiveStop))
    input.addListener(live.feed)
  } catch {
    rtLiveStop()
  }
}
// The call handed over a finished line: the live words go. After the person's own line (theirs: its text), a piece
// still open is skipped to its end, the call already gave it whole; after an agent line it is kept, it is what they
// say next. Returns the clean words to show as their line, when the pieces cover it: all finished, and about as
// long as the call's line (the transcription starts a moment after the call, so it can miss the first words).
function rtLiveReset(theirs) {
  const live = rt.live
  const pieces = rt.livePieces
  let clean = ''
  if (theirs && live) {
    live.skip = !!rt.livePart
    live.tail = live.skip ? 0 : Date.now()
    const share = rtWords(pieces.map((p) => p.said).join(' ')) / (rtWords(theirs) || 1) // as said, before cleaning
    if (!rt.livePart && share >= 0.6 && share <= 1.5) {
      clean = rtPieces(pieces)
      live.shown = { pieces, item: null }
    }
  }
  rt.livePieces = []
  rt.livePart = ''
  return clean
}
function rtLiveStop() {
  const live = rt.live
  rt.live = null
  rt.livePieces = []
  rt.livePart = ''
  if (!live) return
  try {
    live.input.removeListener(live.feed)
  } catch {}
  try {
    live.scribe.close()
  } catch {}
}

function rtVoiceLib() {
  if (window.ElevenLabsClient) return Promise.resolve()
  return new Promise((ok, ko) => {
    const sc = document.createElement('script')
    sc.src = '/vendor/elevenlabs-client.js'
    sc.onload = ok
    sc.onerror = () => ko(new Error('could not load the voice client'))
    document.head.appendChild(sc)
  })
}
// The mic opened again in the same sitting. Each call is a new conversation for the voice agent, and the server by
// now has what was just said saved as an earlier session, so without this the agent greets a returning visitor
// ("Last time you told me...") seconds after they spoke. It gets the last turns instead, and is told to carry on.
function rtResume(context) {
  const turns = rt.history.slice(-6).map((t) => (t.role === 'agent' ? 'You: ' : 'Them: ') + String(t.text).slice(0, 300))
  return `${context || ''} This call is picking up again a moment after it paused: it is the same conversation, not a new visit. Do not greet, introduce yourself, sum up or say "last time". Carry on from where it stopped: answer the last thing they said if you had not yet, otherwise ask your next question. The last turns:\n${turns.join('\n')}`.trim()
}
async function rtVoiceStart() {
  if (rt.busy || rt.voiceLive) return
  rtStopListening()
  rtSilence()
  Object.assign(rt, { voiceLive: true, voiceMode: 'connecting', voiceEnd: false, voiceMuted: false, voiceQuiet: false })
  paintRoutes()
  try {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true })
    probe.getTracks().forEach((t) => t.stop())
    await rtVoiceLib()
    const s = await rtPost('/api/voice/start', {})
    if (!s.ready) throw new Error('natural voice is not configured')
    if (!rt.voiceLive) return // stopped while connecting
    rt.conv = await ElevenLabsClient.Conversation.startSession({
      signedUrl: s.signedUrl,
      dynamicVariables: rt.history.length ? { ...s.dynamicVariables, primer_mensaje: 'I’m listening. Go ahead.', contexto_previo: rtResume(s.dynamicVariables?.contexto_previo) } : s.dynamicVariables,
      onMessage: ({ role, message }) => {
        const who = role === 'agent' ? 'agent' : 'seeker'
        const text = String(message).slice(0, 2000)
        rt.history.push({ role: who, text })
        const clean = rtLiveReset(who === 'seeker' && text) // their words without the stumbles, for the screen only
        const item = rtSay(who, clean || text)
        if (clean) rt.live.shown.item = item
        if (who === 'agent' && rt.history.some((t) => t.role === 'seeker')) rtVoiceSync()
      },
      // When interrupted, the agent said only part of its line: keep what was actually spoken.
      onAgentResponseCorrection: ({ original_agent_response: was, corrected_agent_response: now }) => {
        const h = [...rt.history].reverse().find((t) => t.role === 'agent' && t.text === was)
        if (h) h.text = now
        const l = [...rt.log].reverse().find((x) => x.role === 'agent' && x.text === was)
        if (l) rtUpdate(l, now)
      },
      onModeChange: ({ mode }) => {
        rt.voiceMode = mode
        paintRoutes()
        if (mode === 'listening' && rt.complete) rtVoiceStop() // the agent has everything: end after its line
      },
      onDisconnect: () => rtVoiceEnd(),
      onError: (m) => notify('Voice: ' + m),
    })
    if (!rt.voiceLive) return rt.conv?.endSession()
    rtLiveStart(s.liveToken, s.liveModel, s.liveEdit)
    rt.voiceMode = 'listening'
    paintRoutes()
  } catch (e) {
    rtLiveStop()
    Object.assign(rt, { voiceLive: false, voiceMode: '', conv: null })
    rtSay(
      'agent',
      e?.name === 'NotAllowedError'
        ? 'I need the microphone to talk with you. Allow it for this site, or type instead.'
        : 'I couldn’t start the voice conversation (' + (e?.message || e) + '). You can type instead.',
    )
  }
}
function rtVoiceStop() {
  if (!rt.voiceLive) return
  if (rt.conv) rt.conv.endSession() // onDisconnect -> rtVoiceEnd
  else rtVoiceEnd()
}
async function rtVoiceEnd() {
  if (!rt.voiceLive) return
  rtLiveStop()
  Object.assign(rt, { voiceLive: false, voiceMode: '', conv: null })
  paintRoutes()
  if (!rt.auth || !rt.history.some((t) => t.role === 'seeker')) return
  rt.busy = true
  const wait = rtSay('agent', 'One moment…', { typing: true })
  const ok = await rtVoiceSync(true)
  rt.busy = false
  if (!ok) rtUpdate(wait, 'I lost the connection before saving what you said. Tap the mic again, or type.')
  else if (rt.complete) {
    rtUpdate(wait, 'Thank you, I have what I need. Let me look for people who started where you are.')
    rtExplore()
  } else rtUpdate(wait, 'Thanks. I’d like to know a little more before I look for people for you. Tap anywhere and we carry on.')
}
// One profile extraction at a time; if a turn arrives meanwhile, run once more with the latest talk.
async function rtVoiceSync(end = false) {
  rt.voiceEnd ||= end
  if (rt.syncing) {
    rt.syncAgain = true
    return rt.syncing
  }
  rt.syncing = (async () => {
    let ok = false
    do {
      rt.syncAgain = false
      try {
        const r = await rtPost('/api/voice/turns', { sessionId: rt.sessionId, history: rt.history.slice(-300), end: rt.voiceEnd })
        rt.intake = r.intake
        rt.complete = !!r.complete
        ok = true
        if (rt.complete && rt.voiceLive && rt.voiceMode === 'listening') rtVoiceStop() // nothing left to ask
      } catch {
        ok = false
      }
    } while (rt.syncAgain)
    return ok
  })()
  const ok = await rt.syncing
  rt.syncing = null
  return ok
}

// --- asking for a chat: the agent writes the intro, the seeker only reads it and sends it -----------
// The server's own words (caminos/src/server.ts SENT_MESSAGE): the same every time, never a count.
const RT_SENT = "Your introduction is on its way. I'll let you know as soon as someone replies. Meanwhile, your community is already open."
const RT_CAP = 'You already have 10 chats booked in the last two weeks. You can ask for more in a few days.'
// The seeker's Google photo only from Google's own image hosts; anything else shows the initial.
function rtPhoto(u) {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' && /^lh[3-6]\.googleusercontent\.com$/.test(x.hostname) ? x.href : ''
  } catch {
    return ''
  }
}
/** The email as the mentor gets it: who is asking, then subject, intro, why, what you have in common and the ask. */
function rtDraftCard(d, destination) {
  const s = d.seeker || {}
  const photo = rtPhoto(s.picture)
  const avatar = photo
    ? `<img class="avatar" style="--size:40px" src="${esc(photo)}" alt="" referrerpolicy="no-referrer">`
    : rtInitials(s.firstName)
  const cited = Array.isArray(d.cited) ? d.cited : []
  return `<div class="panel rtCard">
    <div class="row">${avatar}<span class="identity"><strong>${esc(s.firstName || '')}</strong>${s.line ? `<small>${esc(s.line)}</small>` : ''}${s.studies ? `<small>${esc(s.studies)}</small>` : ''}</span></div>
    <p class="fine">Wants to reach ${esc(rtEn(s.destination || destination))}</p>
    <p class="copy"><b>${esc(d.subject)}</b></p>
    <p class="copy rtEmail">${esc(d.intro)}</p>
    <p class="copy rtEmail">${esc(d.why)}</p>
    ${cited.length ? `<h3>In common</h3><ul class="rtReasons">${cited.map((c) => `<li>${esc(c.text)}</li>`).join('')}</ul>` : ''}
    <p class="copy rtEmail">${esc(d.ask)}</p>
  </div>`
}
function routesView(type, id) {
  const j = rjView(type, id)
  if (j) return j
  const entry = rt.mentors[id]
  if (type === 'routesDraft' && entry) {
    const d = rt.drafts[id]
    if (d === 'loading') return ['Your intro', '<p class="fine rtTyping">Writing the intro…</p>']
    if (!d?.subject) return ['Your intro', `<p>${esc(d?.error || 'Could not write the intro.')}</p>${action('close', 'Close', '', 'secondary')}`]
    const seen = [d.seeker?.firstName && 'your name', rtPhoto(d.seeker?.picture) && 'your Google photo'].filter(Boolean).join(' and ')
    return [
      'Your intro to ' + rtProfileLabel(id),
      `<p class="fine">${icon('mail', 15)} This is how the email will reach them.${seen ? " They'll see " + seen + '.' : ''}</p>
      ${rtDraftCard(d, entry.dest.destination)}
      ${action('rConfirm:' + id, 'Send it', 'send')}`,
    ]
  }
  if (type === 'routesRequest') {
    const r = rt.requests.find((x) => x.mentorId === id)
    if (!r) return null
    return [
      'My request',
      `<div class="row"><span class="identity"><strong>${esc(rtProfileLabel(id))}</strong><small>${esc(rtEn(r.destination))} · via Routes</small></span></div>
      ${r.via !== 'pool' && r.question ? `<p class="copy">${esc(r.question)}</p>` : ''}
      <p class="fine">Sent on ${new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${esc(rjStatusLabel(r))}</p>
      <h3>The intro</h3><p class="fine rtEmail">${esc(r.email)}</p>`,
    ]
  }
  return null
}
// "Ask for a chat": the agent writes the intro from the stored interview (nothing is typed here); the sheet shows it.
function rtDraft(id) {
  const entry = rt.mentors[id]
  if (!entry) return
  if (rt.drafts[id] === 'loading') return openSheet('routesDraft:' + id) // a second tap shows the draft being written
  rt.drafts[id] = 'loading'
  openSheet('routesDraft:' + id)
  rtPost('/api/draft', { destination: entry.dest.destination, bridge: entry.dest.bridge?.title ?? null, mentorId: id })
    .then((d) => (rt.drafts[id] = d))
    .catch((e) => (rt.drafts[id] = { error: 'Could not write the intro: ' + e.message }))
    .then(() => {
      if (sheet.open && historyStack.at(-1) === 'routesDraft:' + id) openSheet('routesDraft:' + id, true)
    })
}
function routesSubmit(form, data) {
  return rjSubmit(form, data)
}
async function rtConfirm(id) {
  const entry = rt.mentors[id]
  const d = rt.drafts[id]
  if (!entry || !d?.subject || rt.confirming) return
  rt.confirming = true
  let r
  try {
    // Exactly what the draft returned (the signature covers it); `to` and `by` are not part of the request.
    const mine = (rt.intros?.[id] ?? '').trim()
    r = await rtPost('/api/request', { mentorId: id, subject: d.subject, intro: d.intro, why: d.why, ask: d.ask, seeker: d.seeker, cited: d.cited, sig: d.sig, ...(mine ? { message: mine } : {}) })
  } catch (e) {
    return notify('Not sent: ' + e.message) // the words need a change, the draft changed or the interview is not finished: the button stays usable
  } finally {
    rt.confirming = false
  }
  if (r.ok || r.reason === 'already_asked') {
    // Same words either way: nothing says whether this person already answered.
    if (r.ok) rjApply(r, false)
    rt.sentTo[id] = true
    rt.askedAt = Date.now() // journey.js polls every 5 s for a while: the mentor's yes shows within seconds
    sheet.close()
    // Nothing waits on this screen for an answer: the person goes on to their community (their route, people making
    // the same move), and a mentor's yes reaches them there, in Chats, where the time is picked. The server's own
    // sentence about contacting profiles is not shown: ours says where to go next.
    rtSay('agent', RT_SENT)
    rtCommunityDoor()
  } else {
    sheet.close()
    rtSay('agent', r.reason === 'seeker_cap' ? RT_CAP : "This profile can't take introductions right now. Try another one on this route.")
  }
  render()
}

// Rows for "My requests" (profile) and "My introductions" (Messages).
function routesRequestRows() {
  if (!routesAvailable || !rt.auth) return ''
  return rt.requests
    .map(
      (r) =>
        `<button class="row person" data-act="routesRequest:${esc(r.mentorId)}">${rtInitials(r.firstName)}<span class="identity"><strong>${esc(r.firstName)}</strong><small>${esc(rjStatusLabel(r))}</small></span>${icon('chevron-right', 17)}</button>`,
    )
    .join('')
}

function routesAction(act, id) {
  if (act === 'rMenu') return rtMenu(!rt.menu), true
  if (act === 'rType') return rtKeyboard(!rt.keyboard), true
  if (act === 'rIntro') return rtIntro(id), true
  if (act === 'rCommunity') return void (location.href = '/community/'), true
  if (act === 'rProfile') {
    // A profile of the people tree: it opens (their path, why they fit, the next step) and the others close.
    const block = rt.log.find((x) => x.kind === 'mentors' && x.ms.some((m) => m.id === id))
    if (block) block.open = block.open === id ? null : id
    rt.menu = false
    paintRoutes()
    return true
  }
  if (act === 'rTree') {
    // A node of the routes tree: the choice lights its branch and goes straight to who to talk to there.
    const it = rt.routes[+id]
    if (!it || rt.busy) return true
    const tree = rt.log.find((x) => x.kind === 'routes' && x.its.includes(it))
    if (tree) tree.pick = +id
    rt.menu = false
    rtShowMentors(it)
    return true
  }
  if (rt.menu) {
    rt.menu = false // any other tap closes the menu (My profile opens its sheet over the chat)
    if (page === 'Routes') paintRoutes()
  }
  if (rjAction(act, id)) return true
  switch (act) {
    case 'rRoute':
      if (!rt.busy && rt.routes[+id]) rtShowMentors(rt.routes[+id])
      return true
    case 'rTerm':
      if (rt.phase === 'explore' && !rt.busy && rt.terms[+id]) rtAsk(`What is “${rtEn(rt.terms[+id])}”? How would I get there from where I am?`)
      return true
    case 'rMic':
      rtMic()
      return true
    case 'rMute': // the big mic during a voice call: your mic off / on, the call goes on
      rt.voiceMuted = !rt.voiceMuted
      rt.conv?.setMicMuted(rt.voiceMuted)
      paintRoutes()
      return true
    case 'rQuiet': // the agent's voice off / on; its words still appear in the chat
      rt.voiceQuiet = !rt.voiceQuiet
      rt.conv?.setVolume({ volume: rt.voiceQuiet ? 0 : 1 })
      paintRoutes()
      return true
    case 'rVoiceClose': // the X: end the call, or stop dictating and keep the text to edit
      if (rt.voiceLive) rtVoiceStop()
      else {
        rtStopListening()
        paintRoutes()
      }
      return true
    case 'rDemo':
      rtSignIn('/api/auth/demo', { demoId: rtStore.get('caminos.demoId') })
      return true
    case 'rSignOut':
      rtSignOut()
      return true
    case 'routesAsk':
      rtDraft(id)
      return true
    case 'rConfirm':
      rtConfirm(id)
      return true
    case 'rSaved':
      openSheet('routesRequest:' + id)
      return true
    default:
      return false
  }
}
function bindRoutes() {
  // Tap anywhere on the talk to talk: not on a card, a link, a button, the menu or the text field.
  screenEl.addEventListener('click', (e) => {
    if (page !== 'Routes' || !e.target.closest('.rtVoz')) return
    if (e.target.closest('button, a, input, textarea, select, label, form, .rtBlock, .rtCard, .rtMenu, .rtActions')) return
    rtTap()
  })
  screenEl.addEventListener('input', (e) => {
    if (e.target.name === 'introMessage') return void ((rt.intros ||= {})[e.target.dataset.id] = e.target.value)
    if (e.target.name !== 'routesText') return
    rt.text = e.target.value
    rtFit(e.target)
    e.target.form.querySelector('button[aria-label=Send]').disabled = !rt.text.trim()
  })
  screenEl.addEventListener('keydown', (e) => {
    if (e.target.name === 'routesText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      rtSend()
    }
  })
  screenEl.addEventListener('submit', (e) => {
    if (e.target.id !== 'routesSend') return
    e.preventDefault()
    rtSend()
  })
}
