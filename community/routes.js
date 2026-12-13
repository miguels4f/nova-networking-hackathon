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
  edits: {}, // mentorId -> { subject?, why?, ask? } the seeker typed over the draft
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
  liveSaid: '', // the line being said in a call: its finished pieces
  livePart: '', // and the piece still changing
  text: '',
  listening: null,
  spoke: false,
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
  if (extra.kind === 'routes' || extra.kind === 'mentors') rt.focusItem = item // a long list opens at its first card, to be read downwards
  if (page === 'Routes') paintRoutes()
  return item
}
function rtUpdate(item, text) {
  item.text = text
  delete item.typing
  if (page === 'Routes') paintRoutes()
}
function rtSpeak(text) {
  if (!rt.spoke || !window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-US'
  speechSynthesis.speak(u)
}

// The Routes mark: where you are (small ring) and where you want to be (the larger ring), joined by
// a dotted route. Two rings like the app's Circles mark, in the current scenario's colours.
const rtLogo = () => `<img class="rtLogo" src="assets/routes-green.png" alt="">`
const rtInitials = (name) =>
  `<span aria-hidden="true" class="avatar initials" style="--size:40px">${esc((name || '?')[0])}</span>`
const rtYears = (y) => (y < 1 ? 'less than a year' : y + (y === 1 ? ' year' : ' years'))
function rtTerm(title) {
  let i = rt.terms.indexOf(title)
  if (i < 0) i = rt.terms.push(title) - 1
  return `<button type="button" class="rtStep" data-act="rTerm:${i}">${esc(title)}</button>`
}

function rtRoutesBlock(its) {
  return its
    .map(
      (it, i) => `<div class="panel rtCard">
      <button type="button" class="rtPick" data-act="rRoute:${rt.routes.indexOf(it)}">
        <span class="rtDest">${icon('route', 18)}${esc(it.destination)}</span>
        <span><b>${it.count} of ${it.base}</b> people who started where you are ended up here, each in their own way</span>
        ${it.fit?.why?.length ? `<span class="rtFit">${icon('sparkles', 15)} Fits you: ${esc(it.fit.why.join(' · '))}</span>` : ''}
      </button>
      <ul class="rtPaths">${(it.paths || [])
        .map(
          (p, n) => `<li><small><b>Profile ${n + 1}</b> · ${p.yearsToMove < 1 ? 'got there in under a year' : 'took ' + p.yearsToMove + ' years'} · there for ${rtYears(p.yearsSinceArrival)}${p.companyKind ? ' · ' + esc(p.companyKind) : ''}</small>
          <span class="rtRoute">${p.steps.map(rtTerm).join(icon('arrow-right', 14))}</span></li>`,
        )
        .join('')}</ul>
      <p class="fine">Median ${it.medianYearsToMove} years · ${it.directJumps} of ${it.count} with no step in between · ${it.recentCount} in the last 3 years</p>
      ${action('rRoute:' + rt.routes.indexOf(it), 'Who can I talk to?', 'users', 'secondary')}
    </div>`,
    )
    .join('')
}
// Who a mentor is called on screen. Until they accept, the seeker sees "Profile N" and no name or initial (GDPR: a mentor
// reveals their identity by saying yes). accepted, scheduled and met are the revealed states.
const rtRevealed = (mentorId) => ['accepted', 'scheduled', 'met'].includes(rt.requests.find((x) => x.mentorId === mentorId)?.status)
function rtWho(mentorId, firstName) {
  if (rtRevealed(mentorId)) return firstName || 'your mentor'
  const known = Object.keys(rt.mentors || {})
  const i = known.indexOf(mentorId)
  if (i >= 0) return 'Profile ' + (i + 1)
  const j = rt.requests.findIndex((x) => x.mentorId === mentorId)
  return j >= 0 ? 'Profile ' + (known.length + j + 1) : 'Profile'
}
const rtAvatar = (mentorId, firstName) =>
  rtRevealed(mentorId) ? rtInitials(firstName) : `<span aria-hidden="true" class="avatar initials" style="--size:40px">${esc(rtWho(mentorId, firstName).replace('Profile ', '') || '?')}</span>`
function rtMentorsBlock(ms) {
  return ms
    .map(
      (m) => `<div class="panel rtCard">
      <div class="row">${rtAvatar(m.id, m.firstName)}<span class="identity"><strong>${esc(rtWho(m.id, m.firstName))}</strong><small>Got there ${rtYears(m.yearsSinceArrival)} ago${m.now ? ' · ' + esc(m.now) : ''}</small></span></div>
      <span class="rtRoute">${m.path.filter((t, i) => t !== m.path[i - 1]).map(rtTerm).join(icon('arrow-right', 14))}</span>
      <ul class="rtReasons">${m.reasons.map((r) => `<li title="From the profile: ${esc(r.field)}">${esc(r.text)}</li>`).join('')}</ul>
      ${rt.requests.some((x) => x.mentorId === m.id) ? action('rSaved:' + m.id, 'View my request', 'check', 'secondary') : rt.sentTo[m.id] ? `<button class="secondary" disabled>Request sent${icon('check', 17)}</button>` : action('routesAsk:' + m.id, 'Ask for a chat', 'message-circle-plus')}
    </div>`,
    )
    .join('')
}
function rtItem(x) {
  const j = rjItem(x) // the journey's cards: meeting, analysis (journey.js)
  if (j != null) return j
  if (x.kind === 'routes') return `<div class="rtBlock" data-log="${rt.log.indexOf(x)}">${rtRoutesBlock(x.its)}</div>`
  if (x.kind === 'mentors') return `<div class="rtBlock" data-log="${rt.log.indexOf(x)}">${rtMentorsBlock(x.ms)}</div>`
  return `<div class="bubble ${x.role === 'seeker' ? 'mine' : ''} ${x.typing ? 'rtTyping' : ''}">${esc(x.text)}</div>`
}

// --- the page -----------------------------------------------------------------------------------
function rtSignInBody() {
  const google = rt.config?.googleClientId && !rt.gisFailed
  return `<div class="rtEntry">
    <span class="rtMark">${rtLogo(40)}</span>
    <h2>Find someone who already made your move</h2>
    <p>Your Routes agent gets to know you, shows you the real routes of people who started where you are, and asks them for a chat on your behalf. You only hear back when someone says yes.</p>
    ${google ? '<div id="routesGis"></div>' : ''}
    ${rt.config?.demo ? (google ? action('rDemo', 'Skip sign-in (demo)', '', 'link') : action('rDemo', 'Continue in demo mode', 'arrow-right')) : ''}
    ${rt.note ? `<p class="fine rtNote" role="status">${esc(rt.note)}</p>` : ''}
    <p class="fine">Signing in keeps your conversations so you can come back. After your first chat with a mentor, you can join the community of the job you want, with mentors and people on the same way.</p>
  </div>`
}
// No buttons around the conversation: the person answers with the mic or by typing. Only the
// feedback chat after a meeting has its own (add the transcript, done).
function rtButtons() {
  return rt.phase === 'feedback' ? rjButtons() : ''
}
// While the mic is on, the composer becomes the voice dock: a glow rising from the bottom, one
// big mic in the middle, and the agent's sound and the way out on the right. The talk stays above.
function rtVoiceDock() {
  const live = rt.voiceLive
  const mode = live ? rt.voiceMode || 'listening' : 'listening'
  const status = !live
    ? 'Listening… tap the mic to send'
    : mode === 'connecting'
    ? 'Connecting… allow the microphone'
    : rt.voiceMuted
    ? 'Your mic is off. Tap it to talk again'
    : mode === 'speaking'
    ? 'The agent is speaking… you can interrupt'
    : 'Listening…'
  const center = live
    ? `<button type="button" class="rtVoiceMic" data-act="rMute" aria-label="${rt.voiceMuted ? 'Turn your mic back on' : 'Turn your mic off'}" aria-pressed="${!!rt.voiceMuted}" ${mode === 'connecting' ? 'disabled' : ''}>${icon(rt.voiceMuted ? 'mic-off' : 'mic', 30)}</button>`
    : `<button type="button" class="rtVoiceMic" data-act="rMic" aria-label="Send what I said">${icon('mic', 30)}</button>`
  return `<div class="rtVoice ${mode} ${live && rt.voiceMuted ? 'muted' : ''}" role="group" aria-label="Talking with the Routes agent">
    <p class="rtVoiceStatus" role="status">${status}</p>
    <p class="rtVoiceCaption${live ? ' rtLive' : ''}">${esc(live ? rtHeard() : rt.text)}</p>
    ${center}
    <div class="rtVoiceBar">
      ${live ? `<button type="button" class="rtVoiceQuiet ${rt.voiceQuiet ? 'on' : ''}" data-act="rQuiet" aria-label="${rt.voiceQuiet ? 'Hear the agent again' : 'Silence the agent'}" aria-pressed="${!!rt.voiceQuiet}" ${mode === 'connecting' ? 'disabled' : ''}>${icon(rt.voiceQuiet ? 'volume-off' : 'volume-2', 22)}</button>` : ''}
      <button type="button" class="rtVoiceEnd" data-act="rVoiceClose" aria-label="${live ? 'End the voice conversation' : 'Stop the mic and keep the text'}">${icon('x', 24)}</button>
    </div>
  </div>`
}
function rtComposer() {
  if (rt.voiceLive || rt.listening) return rtButtons() + rtVoiceDock()
  const done = rt.phase === 'feedback' && rt.fb?.done
  const off = rt.busy || rt.voiceLive || done
  const natural = rt.voice && rt.phase === 'interview' // the interview by voice runs on ElevenLabs
  const on = rt.voiceLive || !!rt.listening
  const hint = rt.voiceLive
    ? { connecting: 'Connecting… allow the microphone', speaking: 'The agent is speaking… you can interrupt' }[rt.voiceMode] || 'Listening… tap the mic when you’re done'
    : rt.listening
    ? 'Listening… tap the mic to send'
    : rt.phase === 'explore'
    ? 'Ask me anything: what a job is, how to get there…'
    : rt.phase === 'feedback'
    ? 'How did it go?'
    : 'Tap the mic and talk, or type here'
  return `${rtButtons()}<form id="routesSend">
    <div class="composer">
      ${natural || SR ? `<button type="button" class="rtMic ${on ? 'on' : ''} ${rt.voiceLive ? 'live' : ''}" data-act="rMic" aria-label="${on ? 'Stop the microphone' : 'Talk to the agent'}" aria-pressed="${on}" ${!rt.voiceLive && (rt.busy || done) ? 'disabled' : ''}>${icon('mic', 20)}</button>` : ''}
      <textarea aria-label="Message the Routes agent" maxlength="500" rows="1" name="routesText" placeholder="${hint}" ${off ? 'disabled' : ''}>${esc(rt.text)}</textarea>
      <button aria-label="Send" ${off || !rt.text.trim() ? 'disabled' : ''}>${icon('send', 20)}</button>
    </div></form>`
}
function routesBody() {
  const who = rt.auth?.account
  return `<div class="chatTop row rtTop">
    <span class="rtMark small">${rtLogo(28)}</span>
    <span class="identity"><strong>Routes agent</strong><small>${who ? (who.demo ? 'Demo mode' : esc((who.name || '').split(' ')[0] + ' · ' + who.email)) : 'Sign in to start'}</small></span>
    ${who && rt.phase !== 'signin' ? '<button class="link" data-act="rjProfile">My profile</button>' : ''}
    ${who ? '<button class="link" data-act="rSignOut">Sign out</button>' : ''}
  </div>
  ${
    rt.phase === 'signin'
      ? rtSignInBody()
      : `<div class="log" role="log" aria-label="Conversation with the Routes agent">${rt.log.map(rtItem).join('')}</div>${rtComposer()}`
  }`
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
  // A new list of routes or mentors starts at its first card; the person scrolls down to read on, never up from the end.
  if (log && rt.focusItem) {
    const block = log.querySelector(`[data-log="${rt.log.indexOf(rt.focusItem)}"]`)
    if (block) log.scrollTop = Math.max(0, block.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 10)
    rt.focusItem = null
  }
  const box = screenEl.querySelector('#routesSend textarea')
  if (box) {
    rtFit(box)
    if (typing && !box.disabled) box.focus({ preventScroll: true })
  }
  const gis = screenEl.querySelector('#routesGis')
  if (gis && window.google?.accounts?.id)
    google.accounts.id.renderButton(gis, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', locale: 'en', width: 300 })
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
  rt.conv?.endSession() // its onDisconnect finds voiceLive off and does nothing
  rtLiveStop()
  Object.assign(rt, { voiceLive: false, voiceMode: '', conv: null })
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect()
  if (rt.auth?.account?.demo) rtStore.set('caminos.demoId', null) // a demo sign-out forgets the person: the next skip starts from scratch
  rtStore.set('caminos.auth', null)
  rjStopPolling()
  Object.assign(rt, { auth: null, phase: 'signin', loaded: false, note, log: [], history: [], guide: [], routes: [], requests: [], asked: [], sentTo: {}, slotIx: {}, sched: {}, gone: {}, cardNote: {}, community: null, posts: [], feed: null, fb: null, analyses: {}, complete: false, routesFailed: false, mentorSearch: new Map(), sessions: 0, intake: {}, started: false, busy: false, ending: false, text: '', sessionId: rtUuid() })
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
    if (rt.sessions) rt.intake = f.profile
    rjApply(f, false)
    const fresh = !rt.log.length
    if (fresh && rt.complete) {
      rtSay('agent', `Welcome back. I remember what you told me. Here are your routes again; ask me anything, or tell me what has changed.`)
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
  rtUpdate(
    wait,
    its.length
      ? `I found ${its.length === 1 ? 'one route' : its.length + ' routes'} taken by people who started where you are. Pick one and I’ll tell you who to talk to. If a job title is new to you, tap it.`
      : 'I haven’t found anyone who left from where you are yet. Tell me more, or ask me anything.',
  )
  if (its.length) rtSay('agent', '', { kind: 'routes', its })
  if (its.length) rtMentorsFor(its[0]).catch(() => {}) // ranking takes ~15 s: start the top route's while the person reads
}
// One mentor search per route (Claude ranks them, which is slow): started early, reused on tap, retried after a failure.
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
  rtSay('seeker', `I’m interested in ${it.destination}. Who can I talk to?`)
  rt.busy = true
  const wait = rtSay('agent', 'Looking for who can tell you best…', { typing: true })
  let ms
  try {
    ms = await rtMentorsFor(it)
  } catch (e) {
    rt.busy = false
    return rtUpdate(wait, 'I couldn’t look for mentors right now (' + e.message + '). Tap the route again.')
  }
  rt.busy = false
  for (const m of ms) rt.mentors[m.id] = { m, dest: it }
  rtUpdate(wait, ms.length ? `To get to ${it.destination}, these people took a route like the one you’re after:` : `Nobody is available to talk about ${it.destination} right now.`)
  if (ms.length) rtSay('agent', '', { kind: 'mentors', ms })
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
  if (!SR) return notify('Voice input is not available in this browser. Type instead.')
  const rec = new SR()
  rec.lang = 'en-US'
  rec.interimResults = true
  rec.continuous = true
  const before = rt.text ? rt.text.trim() + ' ' : ''
  rec.onresult = (e) => {
    rt.text = before + [...e.results].map((x) => x[0].transcript).join(' ')
    const cap = screenEl.querySelector('.rtVoiceCaption')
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
        ? 'Allow the microphone for this site to talk to the agent.'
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
// while they talk. Display only: what the agent hears and what we save still come from the call. Whatever fails
// here, the call goes on without the live words.
const rtHeard = () => (rt.voiceLive && rt.voiceMode === 'listening' ? (rt.liveSaid + ' ' + rt.livePart).trim() : '')
function rtLiveShow() {
  const cap = screenEl.querySelector('.rtLive')
  const text = rtHeard()
  if (cap) cap.textContent = text
  else if (text) paintRoutes()
}
function rtLiveStart(token, model) {
  const input = rt.conv?.input // the call's microphone: each message is [16-bit samples, level]
  const format = rt.conv?.connection?.inputFormat
  const lib = window.ElevenLabsClient
  if (!token || !model || !input?.addListener || format?.format !== 'pcm' || !lib?.Scribe) return
  try {
    const rate = format.sampleRate
    // A piece ends at a short pause, so it is usually closed before the call hands over the finished line.
    const scribe = lib.Scribe.connect({ token, modelId: model, audioFormat: 'pcm_' + rate, sampleRate: rate, commitStrategy: 'vad', vadSilenceThresholdSecs: 0.5 })
    const live = { scribe, input, open: false, skip: false, feed: null }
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
    scribe.on(lib.RealtimeEvents.PARTIAL_TRANSCRIPT, mine((d) => {
      if (live.skip) return
      rt.livePart = d.text || ''
      rtLiveShow()
    }))
    scribe.on(lib.RealtimeEvents.COMMITTED_TRANSCRIPT, mine((d) => {
      if (live.skip) return void (live.skip = false) // the end of a piece the call already gave us whole
      rt.liveSaid = (rt.liveSaid + ' ' + (d.text || '')).trim()
      rt.livePart = ''
      rtLiveShow()
    }))
    scribe.on(lib.RealtimeEvents.CLOSE, mine(rtLiveStop))
    input.addListener(live.feed)
  } catch {
    rtLiveStop()
  }
}
// The call handed over a finished line: the live words go. After the person's own line, a piece still open is
// skipped to its end (the call already gave it whole); after an agent line it is kept, it is what they say next.
function rtLiveReset(theirs) {
  if (theirs && rt.live) rt.live.skip = !!rt.livePart
  rt.liveSaid = rt.livePart = ''
}
function rtLiveStop() {
  const live = rt.live
  rt.live = null
  rt.liveSaid = rt.livePart = ''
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
async function rtVoiceStart() {
  if (rt.busy || rt.voiceLive) return
  rtStopListening()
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
      dynamicVariables: rt.history.length ? { ...s.dynamicVariables, primer_mensaje: 'I’m listening. Go ahead.' } : s.dynamicVariables,
      onMessage: ({ role, message }) => {
        const who = role === 'agent' ? 'agent' : 'seeker'
        const text = String(message).slice(0, 2000)
        rt.history.push({ role: who, text })
        rtLiveReset(who === 'seeker')
        rtSay(who, text)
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
    rtLiveStart(s.liveToken, s.liveModel)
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
  } else rtUpdate(wait, 'Thanks. I still need a couple of things before I look for people for you. Tap the mic again, or type.')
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
const RT_SENT = "I'm contacting profiles. I'll let you know as soon as someone replies."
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
/** The email as the mentor gets it. The first lines (who writes, the seeker card, what you have in common) are fixed; the subject,
 *  the main paragraph and the ask are the seeker's to change: whatever was forgotten in the chat goes here. */
function rtDraftCard(d, destination, id) {
  const s = d.seeker || {}
  const photo = rtPhoto(s.picture)
  const avatar = photo
    ? `<img class="avatar" style="--size:40px" src="${esc(photo)}" alt="" referrerpolicy="no-referrer">`
    : rtInitials(s.firstName)
  const cited = Array.isArray(d.cited) ? d.cited : []
  const e = rt.edits[id] || {}
  const v = (k) => esc(e[k] ?? d[k])
  return `<div class="rtIntro">
    <div class="row">${avatar}<span class="identity">${s.firstName ? `<strong>${esc(s.firstName)}</strong>` : '<strong>You</strong>'}${s.line ? `<small>${esc(s.line)}</small>` : ''}${s.studies ? `<small>${esc(s.studies)}</small>` : ''}</span></div>
    <p class="fine">Wants to reach ${esc(s.destination || destination)}</p>
    <label class="rtField">Subject<input data-edit="${esc(id)}:subject" maxlength="200" value="${v('subject')}"></label>
    <p class="fine rtFixed">${esc(d.intro)}</p>
    <label class="rtField">Your message<textarea data-edit="${esc(id)}:why" rows="7" maxlength="2000">${v('why')}</textarea></label>
    ${cited.length ? `<h3>In common</h3><ul class="rtReasons">${cited.map((c) => `<li>${esc(c.text)}</li>`).join('')}</ul>` : ''}
    <label class="rtField">What you ask<textarea data-edit="${esc(id)}:ask" rows="3" maxlength="1000">${v('ask')}</textarea></label>
    ${Object.keys(e).length ? action('rEditReset:' + id, 'Back to the agent’s version', 'rotate-ccw', 'link') : ''}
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
      'Your intro to ' + esc(rtWho(id, d.to)),
      `<p class="fine">${icon('mail', 15)} This is how the email will reach them. Edit anything you want to add or change.${seen ? " They'll see " + seen + '.' : ''}</p>
      ${rtDraftCard(d, entry.dest.destination, id)}
      ${action('rConfirm:' + id, 'Request intro', 'send')}`,
    ]
  }
  if (type === 'routesRequest') {
    const r = rt.requests.find((x) => x.mentorId === id)
    if (!r) return null
    return [
      'My request',
      `<div class="row">${rtAvatar(r.mentorId, r.firstName)}<span class="identity"><strong>${esc(rtWho(r.mentorId, r.firstName))}</strong><small>${esc(r.destination)} · via the Routes agent</small></span></div>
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
    const e = rt.edits[id] || {}
    const edit = Object.fromEntries(['subject', 'why', 'ask'].filter((k) => e[k] !== undefined && e[k].trim() !== d[k]).map((k) => [k, e[k]]))
    r = await rtPost('/api/request', { mentorId: id, subject: d.subject, intro: d.intro, why: d.why, ask: d.ask, seeker: d.seeker, cited: d.cited, sig: d.sig, ...(Object.keys(edit).length ? { edit } : {}) })
  } catch (e) {
    return notify('Could not send the request: ' + e.message) // the draft changed or the interview is not finished: the button stays usable
  } finally {
    rt.confirming = false
  }
  if (r.ok || r.reason === 'already_asked') {
    // Same words either way: nothing says whether this person already answered.
    if (r.ok) rjApply(r, false)
    rt.sentTo[id] = true
    sheet.close()
    rtSay('agent', (r.ok && r.message) || RT_SENT)
    if (r.ok && rt.auth?.account?.demo) rtSay('agent', '', { kind: 'demoYes', mentorId: id }) // demo mode: stand in for the mentor
  } else {
    sheet.close()
    rtSay('agent', r.reason === 'seeker_cap' ? RT_CAP : "This person can't take requests right now. Try someone else on this route.")
  }
  render()
}

// Rows for "My requests" (profile) and "My introductions" (Messages).
function routesRequestRows() {
  if (!routesAvailable || !rt.auth) return ''
  return rt.requests
    .map(
      (r) =>
        `<button class="row person" data-act="routesRequest:${esc(r.mentorId)}">${rtAvatar(r.mentorId, r.firstName)}<span class="identity"><strong>${esc(rtWho(r.mentorId, r.firstName))}</strong><small>${esc(rjStatusLabel(r))}</small></span>${icon('chevron-right', 17)}</button>`,
    )
    .join('')
}

function routesAction(act, id) {
  if (rjAction(act, id)) return true
  switch (act) {
    case 'rRoute':
      if (!rt.busy && rt.routes[+id]) rtShowMentors(rt.routes[+id])
      return true
    case 'rTerm':
      if (rt.phase === 'explore' && !rt.busy && rt.terms[+id]) rtAsk(`What is “${rt.terms[+id]}”? How would I get there from where I am?`)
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
    case 'rEditReset':
      delete rt.edits[id]
      openSheet('routesDraft:' + id, true)
      return true
    case 'rSaved':
      openSheet('routesRequest:' + id)
      return true
    default:
      return false
  }
}
function bindRoutes() {
  screenEl.addEventListener('input', (e) => {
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

// Typing in the intro sheet: kept per mentor, and the sheet is not repainted while the person writes.
document.addEventListener('input', (e) => {
  const spec = e.target?.dataset?.edit
  if (!spec) return
  const [id, field] = [spec.slice(0, spec.lastIndexOf(':')), spec.slice(spec.lastIndexOf(':') + 1)]
  ;(rt.edits[id] ||= {})[field] = e.target.value
})
