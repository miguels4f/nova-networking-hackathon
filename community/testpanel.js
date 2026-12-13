// Test mode panel (caminos/src/testmode.ts): jump straight to any screen of both apps with sample data.
// Loaded by the community app (/comunidad/) and the React web (/entrevista, /caminos, /charla/...). Does nothing
// unless the page was opened with ?test=<key> (kept for this tab in sessionStorage). Each jump asks the server for a
// fresh test seeker at one stage of the journey (POST /api/auth/test: a normal signed session), stores it like a
// sign-in, opens the screen's path and, where the screen sits behind a tap (mentors, intro, feedback chat), taps for you.
// Desktop (1040 px and wider): a side panel, always open. Narrower: a strip at the bottom that opens the same list.
;(() => {
  if (!/^https?:$/.test(location.protocol) || window.comillasPair === true) return
  const ss = {
    get: (k) => { try { return sessionStorage.getItem(k) } catch { return null } },
    set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v) } catch {} },
  }
  const url = new URL(location.href)
  const fromUrl = url.searchParams.get('test')
  if (fromUrl) {
    ss.set('caminos.testKey', fromUrl)
    url.searchParams.delete('test')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash) // the key never stays in the address bar
  }
  const key = ss.get('caminos.testKey')
  if (!key) return

  // stage: the sample data (testmode.ts STAGES); path: where to land; taps: what to press once it shows (CSS selectors).
  const C = '/comunidad/index.html' // the classic app with the Routes agent (/comunidad/ is Javi's React demo)
  const GROUPS = [
    ['Community app · Routes tab', [
      ['c-signin', 'Sign-in', null, C],
      ['c-interview', 'Interview', 'fresh', C],
      ['c-routes', 'Routes', 'profile', C],
      ['c-mentors', 'Mentors', 'profile', C, ['[data-act="rTree:0"]', '[data-act="rRoute:0"]']],
      ['c-intro', 'Intro request', 'profile', C, ['[data-act="rTree:0"]', '[data-act="rRoute:0"]', '[data-act^="routesAsk:"]']],
      // The journey cards sit above the routes in the chat: wait for the routes, then scroll the card into view.
      ['c-yes', 'Mentor’s yes', 'accepted', C, ['wait:.rtPick', 'see:[data-act^="rjApprove:"]']],
      ['c-call', 'Call booked', 'scheduled', C, ['wait:.rtPick', 'see:[data-act^="rjMet:"]']],
      ['c-feedback', 'Feedback chat', 'met', C, ['wait:.rtPick', '[data-act^="rjMet:"]']],
      ['c-conclusions', 'Conclusions', 'analysis', C, ['wait:.rtPick', 'see:.rtAnalysis']],
      ['c-community', 'Community', 'community', C, ['wait:#app:not(.locked)', '[data-act="page:Home"]']],
    ]],
    ['React web', [
      ['w-interview', '/entrevista', 'fresh', '/entrevista'],
      ['w-profile', '/perfil', 'profile', '/perfil'],
      ['w-routes', '/caminos', 'profile', '/caminos'],
      ['w-mentors', '/caminos/0', 'profile', '/caminos', ['.card[role=button]']],
      ['w-draft', '/caminos/0/<mentor>', 'profile', '/caminos', ['.card[role=button]', 'button.ask-intro']],
      ['w-ask', '/preguntar', 'profile', '/preguntar'],
      ['w-pick', '/charla/… pick a time', 'accepted', '/charla/{r}'],
      ['w-call', '/charla/… booked', 'scheduled', '/charla/{r}'],
      ['w-prep', '/charla/…/preparar', 'scheduled', '/charla/{r}/preparar'],
      ['w-feedback', '/charla/…/valoracion', 'scheduled', '/charla/{r}/valoracion'],
      ['w-live', '/charla/…/llamada', 'scheduled', '/charla/{r}/llamada'],
    ]],
  ]
  const all = GROUPS.flatMap(([, items]) => items)
  let at = ss.get('caminos.testAt') || ''
  let busy = ''
  let note = ''
  let open = false

  const css = `
:root { --tp-bg:#ffffff; --tp-ink:#141b2d; --tp-muted:#5a6273; --tp-line:#e8eaef; --tp-head:#f3f4f7; --tp-test:#5b2a86; --tp-on-test:#ffffff; --tp-soft:#f3ecfa; --tp-risk:#a4123f; }
#tp { position:fixed; z-index:2147483000; font:14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif; color:var(--tp-ink); letter-spacing:0; }
#tp * { box-sizing:border-box; }
#tp .tpHead { display:flex; align-items:center; gap:8px; min-height:44px; padding:0 16px; background:var(--tp-test); color:var(--tp-on-test); font-weight:600; border:0; width:100%; text-align:left; font:inherit; font-weight:600; }
#tp .tpHead span { margin-left:auto; font-weight:400; font-size:12px; opacity:.9; }
#tp .tpList { background:var(--tp-bg); overflow:auto; }
#tp .tpWho, #tp .tpNote { padding:8px 16px; font-size:12px; color:var(--tp-muted); border-bottom:1px solid var(--tp-line); overflow-wrap:anywhere; }
#tp .tpNote { color:var(--tp-risk); }
#tp h3 { margin:0; padding:8px 16px; font-size:11px; letter-spacing:.04em; text-transform:uppercase; color:var(--tp-muted); background:var(--tp-head); }
#tp .tpList button { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; min-height:44px; padding:0 16px; border:0; border-bottom:1px solid var(--tp-line); background:none; color:var(--tp-ink); font:inherit; text-align:left; cursor:pointer; }
#tp .tpList button:hover { background:var(--tp-head); }
#tp .tpList button:focus-visible, #tp .tpHead:focus-visible { outline:3px solid #5b2a8666; outline-offset:-3px; }
#tp .tpList button.on { background:var(--tp-soft); box-shadow:inset 3px 0 0 var(--tp-test); font-weight:600; }
#tp .tpList button small { color:var(--tp-muted); font-size:12px; font-weight:400; }
#tp .tpList button:disabled { cursor:progress; }
#tp .tpList .tpLeave { color:var(--tp-risk); }
@media (min-width:1040px) {
  #tp { top:0; right:0; bottom:0; width:260px; display:flex; flex-direction:column; border-left:1px solid #cdd2db; background:var(--tp-bg); }
  #tp .tpHead { cursor:default; }
  #tp .tpList { flex:1; }
}
@media (max-width:1039.98px) {
  #tp { left:0; right:0; bottom:0; }
  #tp .tpHead { cursor:pointer; }
  #tp .tpList { position:absolute; left:8px; right:8px; bottom:52px; max-height:70vh; border:1px solid #cdd2db; border-radius:10px; box-shadow:0 6px 24px #0003; }
  #tp:not(.open) .tpList { display:none; }
  html.tpStrip #app, html.tpStrip #root main { height:calc(100dvh - 44px) !important; }
}`
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  document.documentElement.classList.add('tpStrip')
  const box = document.createElement('div')
  box.id = 'tp'
  box.setAttribute('aria-label', 'Test mode')
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const here = () => all.find((x) => x[0] === at)

  function paint() {
    let who = ''
    try { who = JSON.parse(localStorage.getItem('caminos.auth') || 'null')?.account?.seekerId || '' } catch {}
    const cur = here()
    box.className = open ? 'open' : ''
    box.innerHTML = `
      <button type="button" class="tpHead" data-tp="toggle" aria-expanded="${open}">Test mode<span>${cur ? esc(cur[1]) : 'pick a screen'} ${open ? '▼' : '▲'}</span></button>
      <div class="tpList">
        <div class="tpWho">${who.startsWith('demo-test-') ? 'Test seeker · ' + esc(who) : 'No test seeker yet: pick a screen'}</div>
        ${note ? `<div class="tpNote" role="alert">${esc(note)}</div>` : ''}
        ${GROUPS.map(([title, items]) => `<h3>${esc(title)}</h3>${items
          .map(([id, label]) => `<button type="button" data-tp="${id}" class="${id === at ? 'on' : ''}" ${busy ? 'disabled' : ''}>${esc(label)}${busy === id ? '<small>Loading…</small>' : id === at ? '<small>here</small>' : ''}</button>`)
          .join('')}`).join('')}
        <h3>Session</h3>
        <button type="button" class="tpLeave" data-tp="leave">Leave test mode</button>
      </div>`
  }

  async function jump(id) {
    const s = all.find((x) => x[0] === id)
    if (!s || busy) return
    const [, , stage, path, taps] = s
    busy = id
    note = ''
    paint()
    let target = path
    try {
      if (stage === null) {
        localStorage.removeItem('caminos.auth') // the sign-in screen: nobody signed in
      } else {
        const r = await fetch('/api/auth/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, stage }) })
        const body = await r.json().catch(() => ({}))
        if (r.status === 404) throw new Error('Test mode is off on this server (no TEST_MODE_KEY).')
        if (r.status === 403) {
          ss.set('caminos.testKey', null)
          throw new Error('Wrong test key. Open the page again with ?test=<key>.')
        }
        if (!r.ok) throw new Error(body.error || 'HTTP ' + r.status)
        localStorage.setItem('caminos.auth', JSON.stringify({ token: body.token, account: body.account }))
        target = path.replace('{r}', encodeURIComponent(body.requestId))
      }
      ss.set('caminos.testAt', id)
      ss.set('caminos.testTaps', taps ? JSON.stringify(taps) : null)
      location.assign(target)
    } catch (e) {
      busy = ''
      note = e.message
      paint()
    }
  }

  function leave() {
    try {
      const a = JSON.parse(localStorage.getItem('caminos.auth') || 'null')
      if (a?.account?.seekerId?.startsWith('demo-test-')) localStorage.removeItem('caminos.auth')
    } catch {}
    for (const k of ['caminos.testKey', 'caminos.testAt', 'caminos.testTaps']) ss.set(k, null)
    location.reload()
  }

  // Taps for screens behind a button: wait for each one to show (the routes and mentors take a while), then press it.
  // A step "wait:<selector>" only waits for it; "see:<selector>" scrolls it into view instead of pressing it.
  function runTaps() {
    let taps
    try { taps = JSON.parse(ss.get('caminos.testTaps') || 'null') } catch {}
    if (!Array.isArray(taps) || !taps.length) return
    const until = Date.now() + 120000
    const tick = () => {
      const [, verb = 'tap', sel] = taps[0].match(/^(?:(wait|see):)?(.+)$/)
      const el = document.querySelector(sel)
      if (el && !el.disabled) {
        if (verb === 'see') el.scrollIntoView({ block: 'center' })
        else if (verb === 'tap') el.click()
        taps.shift()
        ss.set('caminos.testTaps', taps.length ? JSON.stringify(taps) : null)
        if (!taps.length) return
      } else if (Date.now() > until) {
        ss.set('caminos.testTaps', null)
        note = 'The screen did not show in 2 minutes (waiting for ' + taps[0] + ').'
        return paint()
      }
      setTimeout(tick, 400)
    }
    setTimeout(tick, 400)
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tp]')
    if (!b) return
    const id = b.dataset.tp
    if (id === 'toggle') {
      open = !open
      return paint()
    }
    if (id === 'leave') return leave()
    jump(id)
  })
  const start = () => {
    document.body.appendChild(box)
    paint()
    runTaps()
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start()
})()
