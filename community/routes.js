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
  busy: false,
  ending: false,
  started: false,
  sessions: 0,
  complete: false, // the agent has the whole profile: only then routes, mentors and the rest open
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
          (p) => `<li><small><b>${esc(p.firstName)}</b> · ${p.yearsToMove < 1 ? 'got there in under a year' : 'took ' + p.yearsToMove + ' years'} · there for ${rtYears(p.yearsSinceArrival)}${p.companyKind ? ' · ' + esc(p.companyKind) : ''}</small>
          <span class="rtRoute">${p.steps.map(rtTerm).join(icon('arrow-right', 14))}</span></li>`,
        )
        .join('')}</ul>
      <p class="fine">Median ${it.medianYearsToMove} years · ${it.directJumps} of ${it.count} with no step in between · ${it.recentCount} in the last 3 years</p>
      ${action('rRoute:' + rt.routes.indexOf(it), 'Who can I talk to?', 'users', 'secondary')}
    </div>`,
    )
    .join('')
}
function rtMentorsBlock(ms) {
  return ms
    .map(
      (m) => `<div class="panel rtCard">
      <div class="row">${rtInitials(m.firstName)}<span class="identity"><strong>${esc(m.firstName)}</strong><small>Got there ${rtYears(m.yearsSinceArrival)} ago${m.now ? ' · ' + esc(m.now) : ''}</small></span></div>
      <span class="rtRoute">${m.path.filter((t, i) => t !== m.path[i - 1]).map(rtTerm).join(icon('arrow-right', 14))}</span>
      <ul class="rtReasons">${m.reasons.map((r) => `<li title="From the profile: ${esc(r.field)}">${esc(r.text)}</li>`).join('')}</ul>
      ${rt.requests.some((x) => x.mentorId === m.id) ? action('rSaved:' + m.id, 'View my request', 'check', 'secondary') : action('routesAsk:' + m.id, 'Ask for a chat', 'message-circle-plus')}
    </div>`,
    )
    .join('')
}
function rtItem(x) {
  const j = rjItem(x) // the journey's cards: meeting, analysis, mentor link (journey.js)
  if (j != null) return j
  if (x.kind === 'routes') return `<div class="rtBlock">${rtRoutesBlock(x.its)}</div>`
  if (x.kind === 'mentors') return `<div class="rtBlock">${rtMentorsBlock(x.ms)}</div>`
  return `<div class="bubble ${x.role === 'seeker' ? 'mine' : ''} ${x.typing ? 'rtTyping' : ''}">${esc(x.text)}</div>`
}

// --- the page -----------------------------------------------------------------------------------
function rtSignInBody() {
  const google = rt.config?.googleClientId && !rt.gisFailed
  return `<div class="rtEntry">
    <span class="rtMark">${icon('route', 30)}</span>
    <h2>Find someone who already made your move</h2>
    <p>Your Routes agent gets to know you, shows you the real routes of people who started where you are, and asks them for a chat on your behalf. You only hear back when someone says yes.</p>
    ${google ? '<div id="routesGis"></div>' : ''}
    ${rt.config?.demo && !google ? action('rDemo', 'Continue in demo mode', 'arrow-right') : ''}
    ${rt.note ? `<p class="fine rtNote" role="status">${esc(rt.note)}</p>` : ''}
    <p class="fine">Signing in keeps your conversations so you can come back. After your first chat with a mentor, you can join the community of the job you want, with mentors and people on the same way.</p>
  </div>`
}
function rtButtons() {
  if (rt.phase === 'feedback') return rjButtons()
  if (rt.phase !== 'interview' && rt.phase !== 'explore') return ''
  const b = []
  // No way around the conversation: routes open only once the agent has the whole profile.
  if (rt.phase === 'interview' && !rt.started) {
    b.push(action('rStart', rt.sessions ? 'Keep talking' : 'Start', 'arrow-right'))
    if (rt.complete) b.push(action('rRoutes', 'See my routes', 'route', 'secondary'))
  } else if (rt.phase === 'interview') {
    if (!rt.complete) return ''
    b.push(action('rRoutes', 'See my routes', 'route', 'secondary'))
  }
  else b.push(action('rAgain', 'New conversation', 'plus', 'secondary'))
  return `<div class="rtActions">${b.join('')}</div>`
}
function rtComposer() {
  const off = rt.busy || (rt.phase === 'interview' && !rt.started) || (rt.phase === 'feedback' && rt.fb?.done)
  return `${rtButtons()}<form id="routesSend">
    <div class="composer">
      ${SR ? `<button type="button" class="rtMic ${rt.listening ? 'on' : ''}" data-act="rMic" aria-label="${rt.listening ? 'Stop listening' : 'Speak'}" aria-pressed="${!!rt.listening}" ${off ? 'disabled' : ''}>${icon('mic', 20)}</button>` : ''}
      <textarea aria-label="Message the Routes agent" maxlength="500" rows="1" name="routesText" placeholder="${rt.phase === 'explore' ? 'Ask me anything: what a job is, how to get there…' : rt.phase === 'feedback' ? 'How did it go?' : 'Type here'}" ${off ? 'disabled' : ''}>${esc(rt.text)}</textarea>
      <button aria-label="Send" ${off || !rt.text.trim() ? 'disabled' : ''}>${icon('send', 20)}</button>
    </div></form>`
}
function routesBody() {
  const who = rt.auth?.account
  return `<div class="chatTop row rtTop">
    <span class="rtMark small">${icon('route', 20)}</span>
    <span class="identity"><strong>Routes agent</strong><small>${who ? (who.demo ? 'Demo mode' : esc((who.name || '').split(' ')[0] + ' · ' + who.email)) : 'Sign in to start'}</small></span>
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
  if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect()
  rtStore.set('caminos.auth', null)
  rjStopPolling()
  Object.assign(rt, { auth: null, phase: 'signin', loaded: false, note, log: [], history: [], guide: [], routes: [], requests: [], asked: [], swaps: [], known: {}, community: null, posts: [], feed: null, fb: null, analyses: {}, complete: false, sessions: 0, intake: {}, started: false, busy: false, ending: false, text: '', sessionId: rtUuid() })
  render() // locks the app again: only the agent until the next person joins a community
}
async function rtEnter() {
  rt.phase = 'interview'
  paintRoutes()
  try {
    const f = await rtPost('/api/seeker', {})
    rt.sessions = f.sessions.filter((s) => s.turns > 1).length
    rt.complete = !!f.complete
    if (rt.sessions) rt.intake = f.profile
    rjApply(f, false)
    if (!rt.log.length)
      rtSay(
        'agent',
        rt.sessions && rt.complete
          ? `Welcome back. We’ve talked ${rt.sessions === 1 ? 'once' : rt.sessions + ' times'} and I remember what you told me. Shall we keep talking, or would you like to see your routes now?`
          : rt.sessions
          ? 'Welcome back. I remember what you told me, but I still need a few things before I can look for people for you. Shall we carry on?'
          : 'Hi, I’m your Routes agent. I’ll ask you a few questions, no rush, to get to know you. Then I’ll show you real routes of people who started where you are, and who to talk to. Ask me anything along the way.',
      )
    else paintRoutes()
    if (rt.log.length === 1) rjResume()
    for (const s of rt.swaps) rjSwap(s)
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
    return rtUpdate(wait, 'I couldn’t look for your routes right now (' + e.message + '). Tap “New conversation” or ask me again.')
  }
  rt.routes.push(...its)
  rtUpdate(
    wait,
    its.length
      ? `I found ${its.length === 1 ? 'one route' : its.length + ' routes'} taken by people who started where you are. Pick one and I’ll tell you who to talk to. If a job title is new to you, tap it.`
      : 'I haven’t found anyone who left from where you are yet. Tell me more, or ask me anything.',
  )
  if (its.length) rtSay('agent', '', { kind: 'routes', its })
}
async function rtShowMentors(it) {
  rtSay('seeker', `I’m interested in ${it.destination}. Who can I talk to?`)
  rt.busy = true
  const wait = rtSay('agent', 'Looking for who can tell you best…', { typing: true })
  let ms
  try {
    ms = await rtPost('/api/mentors', { intake: rt.intake, destination: it.destination, bridge: it.bridge?.title, claude: true })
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
  if (rt.phase === 'explore') return rtAsk(t)
  if (rt.phase === 'feedback') return rjFeedbackSend(t)
  rt.history.push({ role: 'seeker', text: t })
  rtSay('seeker', t)
  await rtTurn()
}

// --- voice: the browser's speech recognition fills the box; the person presses Send -------------
function rtStopListening() {
  if (rt.listening) {
    const r = rt.listening
    rt.listening = null
    r.onend = null
    r.stop()
  }
}
function rtListen() {
  if (rt.listening) {
    rtStopListening()
    return paintRoutes()
  }
  const rec = new SR()
  rec.lang = 'en-US'
  rec.interimResults = true
  rec.continuous = true
  const before = rt.text ? rt.text.trim() + ' ' : ''
  rec.onresult = (e) => {
    rt.text = before + [...e.results].map((x) => x[0].transcript).join(' ')
    const box = screenEl.querySelector('#routesSend textarea')
    if (box) {
      box.value = rt.text
      rtFit(box)
      box.form.querySelector('button[aria-label=Send]').disabled = !rt.text.trim()
    }
  }
  rec.onerror = () => rtStopListening()
  rec.onend = () => {
    rt.listening = null
    paintRoutes()
  }
  rt.listening = rec
  rt.spoke = true
  rec.start()
  paintRoutes()
}

// --- asking for a chat: the same request sheet as the rest of the app ---------------------------
function routesView(type, id) {
  const j = rjView(type, id)
  if (j) return j
  const entry = rt.mentors[id]
  if (type === 'routesAsk' && entry) {
    const { m } = entry
    return [
      'Ask ' + esc(m.firstName),
      `<div class="row">${rtInitials(m.firstName)}<span class="identity"><strong>${esc(m.firstName)}</strong><small>${esc(m.path.join(' → '))}</small></span></div>
      <form id="routesQuestion" data-id="${esc(id)}"><label>Your question<textarea maxlength="500" name="body" required placeholder="What did you…">${esc(rt.intake.question || '')}</textarea></label>
      <p class="fine">The Routes agent writes to ${esc(m.firstName)} as an agent, explains what you have in common and shares your exact words. You only hear back if ${esc(m.firstName)} accepts.</p>
      <button class="primary">Preview the intro ${icon('arrow-right', 17)}</button></form>`,
    ]
  }
  if (type === 'routesDraft' && entry) {
    const d = rt.drafts[id]
    if (d === 'loading') return ['Your intro', '<p class="fine rtTyping">Writing the intro…</p>']
    if (!d?.subject) return ['Your intro', `<p>${esc(d?.error || 'Could not write the intro.')}</p>${action('back', 'Back', '', 'secondary')}`]
    return [
      'Your intro to ' + esc(d.to),
      `<p class="fine">${icon('mail', 15)} Subject: ${esc(d.subject)}</p>
      <p class="copy rtEmail">${esc(d.top)}</p>
      <p class="copy rtQuote">${esc(d.question)}</p>
      <p class="copy rtEmail">${esc(d.bottom)}</p>
      ${action('rConfirm:' + id, 'Request intro', 'send')}
      ${action('back', 'Edit my question', '', 'secondary')}
      <small class="center">Demo · No email is sent</small>`,
    ]
  }
  if (type === 'routesRequest') {
    const r = rt.requests.find((x) => x.mentorId === id)
    if (!r) return null
    return [
      'My request',
      `<div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>${esc(r.firstName)}</strong><small>${esc(r.destination)} · via the Routes agent</small></span></div>
      <p class="copy">${esc(r.question)}</p>
      <p class="fine">Sent on ${new Date(r.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${esc(rjStatusLabel(r))}</p>
      <h3>The intro</h3><p class="fine rtEmail">${esc(r.email)}</p>`,
    ]
  }
  return null
}
function routesSubmit(form, data) {
  if (rjSubmit(form, data)) return true
  if (form.id !== 'routesQuestion') return false
  const id = form.dataset.id
  const entry = rt.mentors[id]
  rt.intake = { ...rt.intake, question: data.body.trim() }
  rt.drafts[id] = 'loading'
  openSheet('routesDraft:' + id)
  rtPost('/api/draft', { intake: rt.intake, destination: entry.dest.destination, bridge: entry.dest.bridge?.title, mentorId: id, reasons: entry.m.reasons })
    .then((d) => (rt.drafts[id] = d))
    .catch((e) => (rt.drafts[id] = { error: 'Could not write the intro: ' + e.message }))
    .then(() => {
      if (sheet.open && historyStack.at(-1) === 'routesDraft:' + id) openSheet('routesDraft:' + id, true)
    })
  return true
}
async function rtConfirm(id) {
  const entry = rt.mentors[id]
  const d = rt.drafts[id]
  if (!entry || !d?.subject || rt.confirming) return
  rt.confirming = true
  try {
    const r = await rtPost('/api/request', { intake: rt.intake, destination: entry.dest.destination, bridge: entry.dest.bridge?.title, mentorId: id, reasons: entry.m.reasons, question: d.question })
    rjApply(r, false)
  } catch (e) {
    return notify('Could not save the request: ' + e.message)
  } finally {
    rt.confirming = false
  }
  sheet.close()
  notify('Intro saved to My requests · Demo')
  rtSay('agent', `Done. I’ll write to ${entry.m.firstName} for you, as an agent and with your exact words. You’ll only hear back if ${entry.m.firstName} says yes; if not, I’ll suggest someone else.`)
  rtSay('agent', '', { kind: 'link', mentorId: id })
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
  if (rjAction(act, id)) return true
  switch (act) {
    case 'rStart':
      rt.started = true
      rtTurn()
      return true
    case 'rRoutes':
      if (!rt.complete) return true
      rtSay('seeker', 'Show me my routes')
      rtExplore()
      return true
    case 'rAgain':
      rtStopListening()
      Object.assign(rt, { sessionId: rtUuid(), history: [], guide: [], log: [], routes: [], terms: [], phase: 'interview', fb: null, started: false, ending: false, text: '' })
      rtEnter()
      return true
    case 'rRoute':
      if (!rt.busy && rt.routes[+id]) rtShowMentors(rt.routes[+id])
      return true
    case 'rTerm':
      if (rt.phase === 'explore' && !rt.busy && rt.terms[+id]) rtAsk(`What is “${rt.terms[+id]}”? How would I get there from where I am?`)
      return true
    case 'rMic':
      rtListen()
      return true
    case 'rDemo':
      rtSignIn('/api/auth/demo', { demoId: rtStore.get('caminos.demoId') })
      return true
    case 'rSignOut':
      rtSignOut()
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
