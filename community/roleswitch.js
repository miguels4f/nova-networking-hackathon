// Demo-only role switch (Seeker <-> Mentor), shown on both phones. The product keeps the roles sealed: the mentor
// reaches their side only through the signed link in their email, and a seeker never reaches it. This switch exists
// only when the page was opened with ?demo=1 (kept for the tab by demo.js) AND the server allows demo sign-in; it
// uses the demo account's own session, and the server refuses /api/demo/mentor-room for any other account.
;(() => {
  let on = false
  try {
    if (new URLSearchParams(location.search).get('demo') === '1') sessionStorage.setItem('routes.demoPanel', '1')
    on = sessionStorage.getItem('routes.demoPanel') === '1'
  } catch { /* no storage: no switch */ }
  if (!on) return
  const token = () => { try { return JSON.parse(localStorage.getItem('caminos.auth') || 'null')?.token } catch { return undefined } }
  const post = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token() }, body: JSON.stringify(body || {}) })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status)
    return r.json()
  }
  const isMentor = new URLSearchParams(location.search).has('mentor')
  const mount = () => {
    if (document.getElementById('roleSwitch')) return
    const el = document.createElement('div')
    el.id = 'roleSwitch'
    el.setAttribute('role', 'group')
    el.setAttribute('aria-label', 'Demo role')
    el.innerHTML = `<button type="button" data-role="seeker" ${isMentor ? '' : 'aria-pressed="true"'}>Seeker</button><button type="button" data-role="mentor" ${isMentor ? 'aria-pressed="true"' : ''}>Mentor</button><small></small>`
    const css = document.createElement('style')
    css.textContent = `#roleSwitch{position:fixed;z-index:99999;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:2px;align-items:center;padding:3px;border-radius:999px;background:#fff;box-shadow:0 2px 12px rgba(18,55,55,.22),inset 0 0 0 1px #d3e2da;font:600 12px/1 -apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
#roleSwitch button{border:0;border-radius:999px;padding:7px 12px;background:transparent;color:#123737;cursor:pointer;font:inherit}
#roleSwitch button[aria-pressed="true"]{background:#005e52;color:#fff}
@media (min-width:900px){#roleSwitch{left:24px;top:24px;transform:none}}
#roleSwitch small{padding:0 8px 0 4px;color:#b3261e;font-weight:500}`
    document.head.appendChild(css)
    document.body.appendChild(el)
    const note = el.querySelector('small')
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button')
      if (!b || b.getAttribute('aria-pressed') === 'true') return
      note.textContent = ''
      if (b.dataset.role === 'seeker') { location.href = '/comunidad/?demo=1'; return }
      try {
        // The newest booked chat of this demo account: the mentor side needs a call to talk about.
        const v = await post('/api/seeker')
        const r = (v.requests || []).filter((x) => ['accepted', 'scheduled', 'met'].includes(x.status)).at(-1)
        if (!r) { note.textContent = 'Book a chat first'; return }
        const { communityUrl, url } = await post('/api/demo/mentor-room', { mentorId: r.mentorId })
        location.href = communityUrl || url
      } catch (err) { note.textContent = 'Not available' }
    })
  }
  fetch('/api/config').then((r) => r.json()).then((c) => c.demo && (document.body ? mount() : addEventListener('DOMContentLoaded', mount))).catch(() => {})
})()
