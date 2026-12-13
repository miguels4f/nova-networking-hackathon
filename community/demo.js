// Presenter panel for the live demo: buttons on the right of the phone that move the Routes journey on, step by
// step, and jump between screens. Only with ?demo=1 in the address (kept for the tab), only on a wide screen, and
// only where demo sign-in is allowed: real users never see it. It drives the same functions the buttons in the app
// call, so what the audience sees is the real flow; "Mentor says yes" uses demo mode (nothing reaches a real mentor).

const DEMO_LINES = [
  "I'm an aeronautical engineer in Madrid. I studied aeronautical engineering, then did aerodynamic and structural analysis at Volkswagen Motorsport, two years at Airbus, and now two years at Indra.",
  'It has become repetitive. I miss people: convincing, negotiating, and a new intellectual challenge every day. I want to move into AI, in a technical role close to clients, like a Forward Deployed Engineer.',
  "My worry is that my profile looks too niche outside aerospace. I'll stay in Madrid, I can study in the evenings, and I'd like to keep a similar salary.",
  'If I could ask someone who made that move: how did you land your first AI job with clients coming from engineering, and what did you learn first?',
]
const DEMO_FEEDBACK =
  'It went great. They told me to start with Python and LLM APIs, build two small AI workflows for real problems, and use my engineering background as my selling point with clients.'

const demoOn = (() => {
  try {
    if (new URLSearchParams(location.search).get('demo') === '1') sessionStorage.setItem('routes.demoPanel', '1')
    return sessionStorage.getItem('routes.demoPanel') === '1'
  } catch {
    return false
  }
})()

const demo = { el: null, line: 0, mentorId: null }

// The mentor the presenter talks to: the Forward Deployed Engineer path if there is one, else the first shown.
function demoMentor() {
  const entries = Object.entries(rt.mentors || {})
  const fde = entries.find(([, e]) => /forward deployed/i.test(e.m.path.join(' ')))
  return (fde || entries[0] || [])[0] || null
}
// The request the journey is on: the newest one this session (waiting ones are only in rt.sentTo).
const demoRequestId = () => demo.mentorId || Object.keys(rt.sentTo || {}).at(-1) || rt.requests.at(-1)?.mentorId || null
const demoReq = () => rt.requests.find((r) => r.mentorId === demoRequestId())

function demoSteps() {
  // The panel only drives demo accounts: with a Google account every step is off,
  // so a presenter can never send a real request or reset a real user.
  const signedIn = !!rt.auth?.account?.demo
  const google = !!rt.auth && !signedIn
  const id = demoRequestId()
  const r = demoReq()
  const top = rt.routes.find((x) => x.destination === 'Tecnología') || rt.routes[0]
  return [
    { label: 'Start as a new demo user', on: !google, run: demoStart },
    { label: `Say the next line (${Math.min(demo.line + 1, DEMO_LINES.length)}/${DEMO_LINES.length})`, on: signedIn && rt.phase === 'interview' && !rt.busy && !rt.voiceLive && demo.line < DEMO_LINES.length, run: demoSay },
    { label: `Open the mentors${top ? ': ' + top.destination : ''}`, on: signedIn && rt.phase === 'explore' && !!top && !rt.busy, run: () => rtShowMentors(top) },
    { label: 'Ask the mentor for a chat', on: signedIn && !!demoMentor() && !rt.sentTo?.[demoMentor()], run: demoAsk },
    { label: 'Mentor says yes (simulated)', on: signedIn && !!id && !!rt.sentTo?.[id] && !r, run: demoYes },
    { label: 'Approve the time', on: signedIn && !!r && r.status === 'accepted' && !rt.sched?.[r.mentorId], run: () => rjApprove(r.mentorId) },
    // Everything after the call (private note, invitation, personalized community and mentor interview)
    // runs in the personalized React community at /community/.
    { label: 'The chat took place → Open community', on: signedIn && !!r && (r.status === 'scheduled' || r.status === 'met') && !rt.busy, run: () => demoOpenCommunity(r.mentorId) },
    // Miguel's shortcuts (restored on feat/comunidad-demo-controles): the after-call steps inside Routes.
    { label: 'The chat took place → feedback in Routes', on: signedIn && !!r && r.status === 'scheduled' && !rt.fb && !rt.busy, run: () => rjStartFeedback(r.mentorId) },
    { label: 'Add a sample transcript', on: signedIn && !!r && r.status === 'met' && !r.meeting?.hasTranscript && !rt.analyses?.[r.mentorId] && !rt.busy, run: () => demoTranscript(r.mentorId) },
    { label: rt.fb && !rt.fb.history.some((t) => t.role === 'seeker') ? 'Give feedback' : 'Finish the feedback', on: signedIn && !!rt.fb && !rt.fb.done && !rt.busy, run: demoFeedback },
    { label: 'Share how it went with the mentor', on: signedIn && !!r && !!rt.analyses?.[r.mentorId] && !r.shared, run: () => rjAction('rjShare', r.mentorId) },
    { label: 'Open the mentor’s room ↗', on: signedIn && !!r && ['accepted', 'scheduled', 'met'].includes(r.status), run: () => demoMentorRoom(r.mentorId) },
    { label: 'Open mentor interview & community ↗', on: signedIn && !!r && ['accepted', 'scheduled', 'met'].includes(r.status), run: () => demoMentorCommunity(r.mentorId) },
    { label: 'Open my profile', on: signedIn && rt.phase !== 'signin', run: () => openSheet('rjProfile:me') },
  ]
}

// A fictional transcript for the demo: the call itself is skipped on stage.
const DEMO_TRANSCRIPT = `Mentor: So you're at Indra after Airbus and motorsport. What pulls you towards AI?
Me: I miss people. I want to be close to clients, solving their problem with them.
Mentor: That's the forward deployed job. I came from structural engineering too. Start with Python and the LLM APIs; that took me two months of evenings.
Me: Should I do a course?
Mentor: Build instead. Two small AI workflows for real problems at work, and write down what they saved. That's your portfolio.
Me: And my aerospace background, is it a problem?
Mentor: It's your selling point. Clients in industry trust someone who has shipped hardware. Lead with that.
Me: Would you look at my first workflow?
Mentor: Yes, send it to me in a month and we'll talk again.`

// Marks the booked call as held, attaches the demo call transcript so Routes has full call context,
// and opens the personalized post-call community at /community/ (same tab; Back returns here).
async function demoOpenCommunity(mentorId) {
  const r = rjReq(mentorId)
  if (!r) return
  rt.busy = true
  demoPaint()
  try {
    if (r.status !== 'met') {
      rjApply(await rtPost('/api/meeting/met', { mentorId }), false)
    }
    if (!r.meeting?.hasTranscript) {
      rjApply(await rtPost('/api/meeting/transcript', { mentorId, transcript: DEMO_TRANSCRIPT }), false)
    }
    location.href = '/community/'
  } catch (e) {
    rt.busy = false
    notify('Could not open community: ' + e.message)
  }
}

async function demoTranscript(mentorId) {
  try {
    rjApply(await rtPost('/api/meeting/transcript', { mentorId, transcript: DEMO_TRANSCRIPT }), false)
    notify('Sample transcript added')
  } catch (e) {
    notify('Could not add it: ' + e.message)
  }
}

// Opens the mentor's room in a new tab (demo accounts: the server signs the link). The tab opens first, so the browser allows it.
function demoMentorRoom(mentorId) {
  const tab = window.open('about:blank', '_blank')
  rtPost('/api/demo/mentor-room', { mentorId })
    .then(({ url }) => { if (tab) tab.location = url; else location.assign(url) })
    .catch((e) => { tab?.close(); notify('Could not open it: ' + e.message) })
}

// Opens the mentor's personalized interview & community in a new tab (demo accounts: the server signs the link).
function demoMentorCommunity(mentorId) {
  const tab = window.open('about:blank', '_blank')
  rtPost('/api/demo/mentor-room', { mentorId })
    .then(({ communityUrl, url }) => {
      const target = communityUrl || url
      if (tab) tab.location = target
      else location.assign(target)
    })
    .catch((e) => { tab?.close(); notify('Could not open it: ' + e.message) })
}

async function demoStart() {
  if (rt.auth && !rt.auth.account?.demo) return // never sign a Google account out
  demo.line = 0
  demo.mentorId = null
  if (rt.auth) rtSignOut() // a demo sign-out forgets the account (routes.js)
  rtStore.set('caminos.demoId', null)
  if (page !== 'Routes') go('Routes')
  await rtSignIn('/api/auth/demo', {})
}
async function demoSay() {
  const t = DEMO_LINES[demo.line]
  if (!t || rt.busy || rt.phase !== 'interview') return
  demo.line++
  rt.text = t
  await rtSend()
}
function demoAsk() {
  demo.mentorId = demoMentor()
  if (demo.mentorId) rtDraft(demo.mentorId) // the same as "Ask for a chat": the intro sheet opens, the presenter taps Request intro
}
async function demoYes() {
  try {
    rjApply(await rtPost('/api/demo/accept', { mentorId: demoRequestId() }), true)
  } catch (e) {
    notify('Could not simulate it: ' + e.message)
  }
}
function demoFeedback() {
  if (!rt.fb.history.some((t) => t.role === 'seeker')) {
    rt.text = ''
    rjFeedbackSend(DEMO_FEEDBACK)
  } else rjFeedbackTurn(true) // the same as tapping Done
}

function demoPaint() {
  if (!demo.el) return
  const steps = demoSteps()
  const signedIn = !!rt.auth?.account
  const html = `<h2>Demo controls</h2>
    <ol>${steps.map((s, i) => `<li><button data-demo="${i}" ${s.on ? '' : 'disabled'}>${esc(s.label)}</button></li>`).join('')}</ol>
    <h3>Screens</h3>
    <div class="demoTabs">
      <button data-demo-go="Routes" aria-current="page">Routes</button>
      <button data-demo-url="/community/" ${signedIn ? '' : 'disabled'}>Community ↗</button>
    </div>
    <p>${rt.auth ? (rt.auth.account?.demo ? 'Demo account' : 'Signed in with Google: “Mentor says yes” needs a demo account') : 'Not signed in'} · phase: ${esc(rt.phase || '')}</p>`
  if (html !== demo.html) demo.el.innerHTML = demo.html = html // repaint only on change, so a click is never lost
}

function demoMount() {
  if (!demoOn || demo.el) return
  demo.el = document.createElement('aside')
  demo.el.className = 'demoPanel'
  demo.el.setAttribute('aria-label', 'Demo controls')
  document.body.appendChild(demo.el)
  demo.el.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    if (b.dataset.demoUrl) { location.href = b.dataset.demoUrl; return }
    if (b.dataset.demoGo) return go(b.dataset.demoGo)
    const step = demoSteps()[+b.dataset.demo]
    if (step?.on) Promise.resolve(step.run()).finally(demoPaint)
    demoPaint()
  })
  demoPaint()
  setInterval(demoPaint, 500) // the journey moves on its own (replies, polling): keep the buttons in step
}
// Only where demo sign-in is allowed (asked here: the app skips /api/config for someone already signed in).
if (demoOn)
  fetch('/api/config')
    .then((r) => r.json())
    .then((c) => c.demo && demoMount())
    .catch(() => {})
