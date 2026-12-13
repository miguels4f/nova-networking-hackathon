// The guided journey in the Routes tab, after "Request intro" (caminos/src/journey.ts):
// the mentor answers by email (the pool); the agent tells the seeker only about a yes, the seeker approves
// one of the offered times, and the call (30 minutes) is booked; after the chat the seeker tells the agent how it went (and may add the transcript); the
// agent shows what it learned; then the seeker joins the community of what they want to become,
// which unlocks the rest of this app (the career circle, renamed). Until then only the agent shows.
// Uses routes.js (rt, rtPost, rtSay…) and app.js helpers at call time.

Object.assign(rt, {
  asked: [], // the mentors in the seeker's visible requests (a waiting or declined one is never listed)
  community: null,
  posts: [],
  feed: null,
  fb: null, // { mentorId, history, done } while the feedback chat runs
  analyses: {}, // mentorId -> analysis
  poll: null,
  notifications: [], // the Routes notifications the server built for this seeker (caminos/src/journey.ts notificationsView)
  notifSeen: new Set(), // their ids: a toast only for one the seeker has not been shown yet
  joinClosed: new Set(), // request ids whose "Did <Name> join your chat?" is closed for this session only (the pool says the chat happened)
})

const journeyLocked = () => routesAvailable

/**
 * A pool call whose "Did <Name> join your chat?" is still open: the slot is over (status 'met'), the seeker has not answered and
 * nothing on their record shows the chat happened (the same evidence as the server: something they said in the feedback chat, a
 * finished feedback, an analysis, the mentor's own finished feedback) and the call started less than 7 days ago. Demo and legacy calls have no such question.
 */
const RJ_JOIN_ASK_MS = 7 * 24 * 60 * 60 * 1000 // the question is asked for 7 days from the call start (caminos/src/journey.ts JOIN_ASK_DAYS)
const rjJoinOpen = (r) =>
  r.via === 'pool' && !!r.requestId && !r.requestId.startsWith('demo_') && !rt.auth?.account?.demo && r.status === 'met' && r.joinAnswer == null &&
  !rt.joinClosed.has(r.requestId) && !rjJoinExpired(r) &&
  !(r.meeting?.feedback || []).some((t) => t.role === 'seeker') && !r.meeting?.feedbackDone && !r.meeting?.analysis && !r.mentorSide?.feedbackDone
/** More than 7 days after the call started: the question is gone. An unreadable time keeps the card here; the server's sheet drops it. */
const rjJoinExpired = (r) => Date.now() >= Date.parse(r.scheduledFor) + RJ_JOIN_ASK_MS

function rjApply(v, announce = true) {
  if (!rt.auth || !v || !Array.isArray(v.requests)) return // a late answer after sign-out changes nothing
  // Store the new state first, then speak: the cards read it when they paint.
  for (const r of v.requests) if (r.meeting?.analysis) rt.analyses[r.mentorId] = r.meeting.analysis
  const before = new Map(rt.requests.map((r) => [r.mentorId, r.status]))
  rt.requests = v.requests.filter((r) => r.status !== 'sent') // nothing waiting is shown, legacy requests included
  if (Array.isArray(v.notifications)) rjApplyNotifications(v.notifications, announce)
  rt.asked = v.asked || rt.asked
  rt.posts = v.posts || []
  const joinedNow = !rt.community && v.community
  rt.community = v.community || null
  if (rt.community) rjApplyCommunity()
  // The server lists only what the seeker may see: a waiting, declined or expired request never appears, so the
  // first sight of one is an accept (or a booking made elsewhere). One card per mentor, drawn from the live state.
  // The toasts for an accept or a cancel come from the notifications (rjApplyNotifications); here only the cards.
  if (announce)
    for (const r of v.requests) if (r.status === 'accepted' || r.status === 'scheduled') rjShowMeeting(r.mentorId)
  // A call that was cancelled stays in the list so the seeker learns of it: its card (already in the log, or new) shows who cancelled.
  if (announce)
    for (const r of v.requests) if (r.status === 'cancelled') rjShowMeeting(r.mentorId)
  // The real app knows when the call is over (the server marks it done 30 minutes after the booked time):
  // show the meeting card so the seeker continues into their personalized community at /community/.
  if (announce && !rt.busy && !rt.fb && rt.phase !== 'interview') {
    // A pool call asks "Did <Name> join your chat?" first (the notification does): no "ended" toast and no feedback chat until
    // the seeker says Yes (rjJoinAnswer starts it), and never for a call they said the mentor missed (joinAnswer 'no').
    const ended = v.requests.find((r) => r.status === 'met' && !r.meeting?.analysis && r.joinAnswer !== 'no' && !rjJoinOpen(r) && before.get(r.mentorId) === 'scheduled')
    if (ended) {
      notify('Your chat with ' + ended.firstName + ' has ended')
      rjShowMeeting(ended.mentorId)
    }
  }
  if (joinedNow) render()
  else if (page === 'Routes') paintRoutes()
  rjPolling()
}

// --- notifications: the "Routes" section of the bell's sheet --------------------------------------------
// The server builds them (accepted, booked, coming up, confirmed, cancelled, "did they join?") and keeps which ones were read.
// Nothing here ever mentions a waiting, declined or expired request, or how many were sent: the server never sends one.
const rjUnread = () => (routesAvailable && rt.auth ? rt.notifications.filter((n) => !n.read).length : 0)
/** The bell's dot: unread Routes notifications, or the prototype's own unread flag for its fictional content. */
const rjBellOn = () => rjUnread() > 0 || !state.read
function rjBellRefresh() {
  for (const b of document.querySelectorAll('button[data-act=updates]')) b.classList.toggle('unread', rjBellOn())
}
function rjApplyNotifications(list, announce) {
  list = list.filter((n) => !(n.kind === 'joined_question' && rt.joinClosed.has(n.requestId)))
  const fresh = list.filter((n) => !n.read && !rt.notifSeen.has(n.id))
  for (const n of list) rt.notifSeen.add(n.id)
  rt.notifications = list
  rjBellRefresh()
  // One toast per new item, one after the other (the toast is a single line).
  // The toasts are delayed: only for the account that was signed in when they were queued (not after a sign-out or a switch).
  const who = rt.auth?.token
  if (announce) fresh.slice(0, 3).forEach((n, i) => setTimeout(() => rt.auth && rt.auth.token === who && notify(n.text), i * 2800))
}
/** The sheet is open: mark what it shows as read, here at once and on the server. */
function rjMarkRead() {
  const ids = rt.notifications.filter((n) => !n.read).map((n) => n.id)
  if (!ids.length) return
  for (const n of rt.notifications) n.read = true
  rjBellRefresh()
  rtPost('/api/notifications/read', { ids }).catch(() => {})
}
function rjNotification(n) {
  const r = rt.requests.find((x) => x.requestId === n.requestId)
  const url = /^https?:\/\//.test(r?.meetingUrl || '') ? r.meetingUrl : ''
  const id = esc(n.requestId)
  let act = ''
  if (n.kind === 'accepted') act = action('rjNotifOpen:' + n.requestId, 'Pick a time', 'arrow-right', 'secondary')
  else if ((n.kind === 'scheduled' || n.kind === 'upcoming') && url) act = `<a class="secondary rtLink" href="${esc(url)}" target="_blank" rel="noopener">Join the call ${icon('arrow-up-right', 17)}</a>`
  else if (n.kind === 'no_show_noted') act = `<div class="rtActions rtRow">${action('rjJoined:' + n.requestId, 'Actually, they joined', 'check', 'secondary')}</div>`
  else if (n.kind === 'joined_question') act = `<div class="rtActions rtRow">${action('rjJoined:' + n.requestId, 'Yes', 'check')}${action('rjNotJoined:' + n.requestId, 'No', 'x', 'secondary')}</div>`
  return `<div class="panel rtCard rtNotif${n.read ? '' : ' new'}" data-request="${id}">
    <div class="row">${rtInitials(n.mentorFirstName)}<span class="identity"><strong>${esc(n.text)}</strong><small>${esc(rjWhen(n.at))} (Madrid time)</small></span></div>
    ${act}
  </div>`
}
/** The "Routes" section at the top of the Notifications sheet, newest first; "" when there is nothing to say outside the locked journey. */
function rjNotifications() {
  if (!routesAvailable || !rt.auth) return ''
  const items = [...rt.notifications].sort((a, b) => b.at.localeCompare(a.at))
  if (!items.length) return journeyLocked() ? '<p class="fine">Nothing new yet. When a mentor answers, you will see it here.</p>' : ''
  return `<h3>Routes</h3>${items.map(rjNotification).join('')}`
}
/** "Pick a time": the Routes tab, on the proposal of that request. */
function rjNotifOpen(requestId) {
  const r = rt.requests.find((x) => x.requestId === requestId)
  if (!r) return
  sheet.close()
  rt.stick = true
  go('Routes')
  rjShowMeeting(r.mentorId)
  paintRoutes()
}
/**
 * Yes / No to "Did <Name> join your chat?": a No is a no-show for the pool (so it is asked twice); the question goes away either way.
 * "Actually, they joined" (a Yes within a day of a No) takes the No back.
 */
async function rjJoinAnswer(requestId, joined) {
  const r = rt.requests.find((x) => x.requestId === requestId)
  const takingBack = joined && r?.joinAnswer === 'no'
  if (!joined && !confirm(`Tell us ${r?.firstName || 'your mentor'} did not join? They won't be suggested to others for a while.`)) return
  let out
  try {
    out = await rtPost('/api/no-show', { requestId, joined })
    if (!out.ok) return notify('That chat can’t be answered right now.')
    // The pool holds feedback for it: the chat happened, but nothing was saved as a yes. Close the question for this session only.
    if (out.reason === 'call_happened') rt.joinClosed.add(requestId)
    rjApply(out, false)
  } catch (e) {
    return notify('Could not send it: ' + e.message)
  }
  // What the server did: out.recorded (a no-show is in the pool), out.withdrawn (a No was taken back), out.reason 'call_happened'.
  if (!joined) notify(out.reason === 'call_happened' ? 'It looks like the chat happened, so nothing was recorded.' : out.recorded ? 'Thanks, noted.' : 'Thanks for telling us.')
  else if (takingBack) notify(out.withdrawn ? 'Done, we took that back.' : 'That can’t be taken back any more.')
  else notify('Thanks for telling us.')
  const now = rt.requests.find((x) => x.requestId === requestId)
  if (now && now.joinAnswer === 'no') {
    // The mentor missed it: no "how did it go" chat for them. The card says so (rjItem).
    if (rt.fb?.mentorId === now.mentorId) {
      rt.fb = null
      rt.phase = 'explore'
    }
    rjShowMeeting(now.mentorId)
    paintRoutes()
  } else if (joined && now && now.joinAnswer === 'yes' && now.status === 'met' && !now.meeting?.analysis && (!takingBack || out.withdrawn) && !rt.busy && !rt.fb && rt.phase !== 'interview') {
    rjStartFeedback(now.mentorId, true) // what the "ended" path does for a call that needs no question
  }
  if (sheet.open && historyStack.at(-1) === 'updates') openSheet('updates', true)
}

/** Adds the chat card of this mentor to the conversation unless it is already there. */
function rjShowMeeting(mentorId) {
  if (rt.log.some((x) => x.kind === 'meeting' && x.mentorId === mentorId)) return false
  rtSay('agent', '', { kind: 'meeting', mentorId })
  return true
}

// Ask the server again for the whole session: a waiting request is invisible to the seeker, so there is no
// "waiting" state to stop on. Only while the tab is visible. Every 15 s, but every 5 s for 10 minutes after a
// request (rt.askedAt, routes.js rtConfirm), so a mentor's yes shows on screen within seconds; and at once when
// the tab becomes visible again (the mentor's page opened in another tab, then back).
async function rjPollOnce() {
  if (!rt.auth) return rjStopPolling()
  if (document.hidden || rt.polling) return
  const who = rt.auth.token
  rt.polling = true
  try {
    const v = await rtPost('/api/seeker', {})
    const seen = JSON.stringify([v.requests, v.community, v.posts, v.notifications])
    if (seen === rt.lastPoll) return // nothing changed: do not repaint the screen
    rt.lastPoll = seen
    if (rt.auth?.token === who) rjApply(v) // the same person is still signed in
  } catch {
  } finally {
    rt.polling = false
  }
}
function rjPolling() {
  if (!rt.auth) return rjStopPolling()
  if (rt.poll) return
  let tick = 0
  rt.poll = setInterval(() => {
    tick++
    if (tick % 3 && !(Date.now() - (rt.askedAt || 0) < 600000)) return // 15 s, or 5 s just after a request
    rjPollOnce()
  }, 5000)
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && rt.poll) rjPollOnce()
})
function rjStopPolling() {
  clearInterval(rt.poll)
  rt.poll = null
}

/** After sign-in or reload: pick up the journey where it was. */
function rjResume() {
  for (const r of rt.requests) {
    if (r.status === 'accepted' || r.status === 'scheduled' || r.status === 'cancelled') rjShowMeeting(r.mentorId)
    else if (r.status === 'met' && !r.meeting?.analysis && r.joinAnswer === 'no') rjShowMeeting(r.mentorId) // the mentor missed it: no "how did it go"
    else if (rjJoinOpen(r)) {
      rtSay('agent', `Did ${r.firstName} join your chat? Tap Yes or No on the card below.`) // asked first; the answer decides whether we go over how it went
      rjShowMeeting(r.mentorId)
    }
    else if (r.status === 'met' && !r.meeting?.analysis) {
      rtSay('agent', `You had your chat with ${r.firstName}. Shall we go over how it went?`)
      rjShowMeeting(r.mentorId)
    } else if (r.status === 'met' && !rt.community) rtSay('agent', '', { kind: 'analysis', mentorId: r.mentorId })
  }
}
const rjCap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s) // "your mentor" starts a sentence
const rjStatusLabel = (r) =>
  ({ sent: 'Waiting for an answer', accepted: r.via === 'pool' ? 'Pick a time' : 'Booked', scheduled: 'Booked', cancelled: 'Cancelled', met: r.meeting?.analysis ? 'Chat done · conclusions ready' : r.joinAnswer === 'no' ? 'Missed' : 'Chat done' })[r.status] || 'Waiting for an answer'

// --- booking: the mentor offered times, the seeker approves one ----------------------------------------
const rjMadrid = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
/** An ISO time as "Mon 14 Dec, 09:00" in Madrid time; anything unreadable is shown as it came. */
const rjWhen = (iso) => {
  const d = new Date(iso)
  return isNaN(d) ? String(iso || '') : rjMadrid.format(d)
}
async function rjRefresh() {
  try {
    rjApply(await rtPost('/api/seeker', {}))
  } catch {}
}
async function rjApprove(mentorId) {
  const r = rjReq(mentorId)
  const offered = r?.slots || [] // past slots drop out between polls: wrap like the card does
  const when = offered[(rt.slotIx[mentorId] || 0) % (offered.length || 1)]
  if (!r || !r.requestId || !when || rt.sched[mentorId] || rt.gone[mentorId]) return
  rt.sched[mentorId] = true
  delete rt.cardNote[mentorId]
  let refresh = false
  try {
    const out = await rtPost('/api/schedule', { requestId: r.requestId, when })
    if (out.ok) {
      Object.assign(r, { status: 'scheduled', slots: [], scheduledFor: out.scheduledFor, meetingUrl: out.meetingUrl })
      rt.notifSeen.add(r.requestId + ':scheduled') // the seeker just did this: no toast for it
      rt.notifSeen.add(r.requestId + ':upcoming') // booked within 24 h: "Coming up" is not news seconds later
      rtSay('agent', `You’re booked with ${r.firstName} for ${rjWhen(out.scheduledFor)} (Madrid time). ${rt.auth?.account?.demo ? 'Demo mode: no email is sent.' : 'You’ll each get an email with the time and the link.'} When you’ve had the chat, come back and tell me how it went.`)
    } else if (out.reason === 'already_scheduled') refresh = true
    else if (out.reason === 'not_found' || out.reason === 'unavailable') rt.gone[mentorId] = true
    else if (out.reason === 'bad_slot') {
      rt.cardNote[mentorId] = 'That time is no longer available; pick another.'
      rt.slotIx[mentorId] = 0
      refresh = true
    } else if (out.reason === 'seeker_cap') rt.cardNote[mentorId] = RT_CAP
  } catch (e) {
    notify('Could not book it: ' + e.message)
  } finally {
    rt.sched[mentorId] = false
  }
  if (page === 'Routes') paintRoutes()
  if (refresh) rjRefresh()
}
// The week view on the proposal card: the seeker taps one offered time; Approve books that one (rt.slotIx).
function rjSlotPick(mentorId, ix) {
  const r = rjReq(mentorId)
  if (!r?.slots?.length || rt.sched[mentorId] || !(ix >= 0 && ix < r.slots.length)) return
  rt.slotIx[mentorId] = ix
  delete rt.cardNote[mentorId]
  if (page === 'Routes') paintRoutes()
}
function rjOtherTime(mentorId) {
  const r = rjReq(mentorId)
  if (!r?.slots?.length || rt.sched[mentorId]) return
  rt.slotIx[mentorId] = ((rt.slotIx[mentorId] || 0) + 1) % r.slots.length
  delete rt.cardNote[mentorId]
  if (page === 'Routes') paintRoutes()
}

// --- chat items --------------------------------------------------------------------------------
const rjReq = (id) => rt.requests.find((r) => r.mentorId === id)
function rjItem(x) {
  if (x.kind === 'meeting') {
    const r = rjReq(x.mentorId)
    if (!r) return ''
    if (r.status === 'cancelled') return rjCancelledCard(r)
    if (r.status === 'accepted' && r.via === 'pool') return rjProposalCard(r) // a legacy accept already carries its time
    const met = r.status === 'met'
    const when = r.scheduledFor ? rjWhen(r.scheduledFor) + ' (Madrid time)' : r.slot || ''
    const url = /^https?:\/\//.test(r.meetingUrl || '') ? r.meetingUrl : ''
    return `<div class="rtBlock"><div class="panel rtCard">
      <div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>Chat with ${esc(r.firstName)}</strong><small>Booked: ${esc(when)} · 30 minutes</small></span><span class="badge">${met ? (r.joinAnswer === 'no' && !r.meeting?.analysis ? 'Missed' : 'Done') : 'Booked'}</span></div>
      ${url && !met ? `<a class="secondary rtLink" href="${esc(url)}" target="_blank" rel="noopener">Join the call ${icon('arrow-up-right', 17)}</a>` : ''}
      ${r.meeting?.analysis ? action('rjShow:' + r.mentorId, 'See what you learned', 'sparkles', 'secondary') : rt.fb?.mentorId === r.mentorId ? '' : met && r.joinAnswer === 'no' ? `<p class="fine">You told us ${esc(r.firstName)} did not join.</p>` : rjJoinOpen(r) ? `<p class="fine">Did ${esc(r.firstName)} join your chat?</p><div class="rtActions rtRow">${action('rjJoined:' + r.requestId, 'Yes', 'check')}${action('rjNotJoined:' + r.requestId, 'No', 'x', 'secondary')}</div>` : met ? action('rjOpenCommunity:' + r.mentorId, 'Continue to your community', 'arrow-right') : rt.auth?.account?.demo ? action('rjOpenCommunity:' + r.mentorId, 'I had the chat → Community', 'arrow-right') : '<p class="fine">When the call ends, your personalized community opens here.</p>'}
    </div></div>`
  }
  if (x.kind === 'analysis') return rjAnalysisCard(x.mentorId)
  if (x.kind === 'demoYes') {
    // Demo mode (demo accounts only): the request never left the app, so the presenter plays the mentor's yes.
    if (rjReq(x.mentorId)) return '' // already answered: the meeting card took over
    return `<div class="rtBlock"><div class="panel rtCard rtDemo">
      <span class="badge">Demo mode</span>
      <p class="fine">In real life this person gets an email from Routes and answers when they can. Nothing was sent: play their answer.</p>
      ${action('rjDemoYes:' + x.mentorId, 'Simulate the mentor’s yes', 'check')}
    </div></div>`
  }
  return null
}
// A booked call that one side cancelled: no time, no link and no button (nothing leads anywhere). The mentor's cancellation
// is told kindly and says where to go on; the seeker's own is only confirmed.
function rjCancelledCard(r) {
  const byMentor = r.cancelledBy === 'mentor'
  return `<div class="rtBlock"><div class="panel rtCard">
    <div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>Chat with ${esc(r.firstName)}</strong><small>Cancelled</small></span><span class="badge">Cancelled</span></div>
    <p class="fine">${byMentor ? esc(rjCap(r.firstName)) + ' can’t make it to your chat. These things happen, and it isn’t about you. You can talk to someone else on your route in Routes.' : 'You cancelled this chat.'}</p>
  </div></div>`
}
// A mentor said yes and offered times: the seeker approves one (that is what shares their name and email).
function rjProposalCard(r) {
  const gone = rt.gone[r.mentorId]
  const slots = r.slots || []
  const ix = (rt.slotIx[r.mentorId] || 0) % (slots.length || 1)
  const note = rt.cardNote[r.mentorId]
  return `<div class="rtBlock"><div class="panel rtCard">
    <div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>${esc(rjCap(r.firstName))} accepted to talk with you!</strong><small>${gone ? 'No longer available' : slots.length ? esc(rjWhen(slots[ix])) + ' (Madrid time) · 30 minutes' : 'These times have passed.'}</small></span></div>
    ${
      gone
        ? '<p class="fine">This chat is no longer available.</p>'
        : `${slots.length > 1 ? rjWeekView(r.mentorId, slots, ix) : ''}
    <p class="fine">Approving shares your name and email with this person.</p>
    ${note ? `<p class="fine">${esc(note)}</p>` : ''}
    ${slots.length ? `<div class="rtActions rtRow">${action('rjApprove:' + r.mentorId, 'Approve', 'check')}</div>` : ''}`
    }
  </div></div>`
}
// Every offered time at once, as a small week view: one column per day with times, the times in order.
// Buttons carry the slot's index in r.slots, so Approve still books offered[rt.slotIx] (rjApprove).
const rjWeekDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric' })
const rjWeekKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })
const rjWeekTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false })
function rjWeekView(mentorId, slots, ix) {
  const days = new Map() // "2026-12-13" -> { head, items: [{ i, t, time }] }
  slots.forEach((iso, i) => {
    const d = new Date(iso)
    const ok = !isNaN(d)
    const key = ok ? rjWeekKey.format(d) : '~'
    if (!days.has(key)) days.set(key, { head: ok ? rjWeekDay.format(d) : 'Other', items: [] })
    days.get(key).items.push({ i, t: ok ? d.getTime() : Infinity, time: ok ? rjWeekTime.format(d) : String(iso || '') })
  })
  const cols = [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, day]) => {
      const times = day.items
        .sort((a, b) => a.t - b.t)
        .map((s) => `<button type="button" class="rtTime" data-act="rjSlot:${s.i}.${esc(mentorId)}" aria-pressed="${s.i === ix}" aria-label="${esc(rjWhen(slots[s.i]))}">${esc(s.time)}</button>`)
        .join('')
      return `<div class="rtDay"><span class="rtDayHead">${esc(day.head)}</span>${times}</div>`
    })
  return `<p class="fine rtWeekLead">Pick a time:</p><div class="rtWeek" role="group" aria-label="Times offered, Madrid time">${cols.join('')}</div>`
}
function rjAnalysisCard(mentorId) {
  const r = rjReq(mentorId)
  const a = rt.analyses[mentorId]
  if (!r || !a) return ''
  const score = a.match.score ? `${'★'.repeat(a.match.score)}${'☆'.repeat(5 - a.match.score)}` : ''
  return `<div class="rtBlock"><div class="panel rtCard rtAnalysis">
    <h3>What we learned from your chat with ${esc(r.firstName)}</h3>
    <p><b>The match</b> ${score ? `<span class="rtStars" aria-label="${a.match.score} of 5">${score}</span>` : ''}<br>${esc(a.match.verdict)}</p>
    ${a.match.held.length ? `<ul class="rtHeld">${a.match.held.map((h) => `<li class="${h.held ? 'yes' : 'no'}">${icon(h.held ? 'check' : 'x', 15)}<span>${esc(h.reason)}<small>${esc(h.note)}</small></span></li>`).join('')}</ul>` : ''}
    ${a.match.learn ? `<p class="fine">For future matches: ${esc(a.match.learn)}</p>` : ''}
    ${a.advice.length ? `<h3>Advice you got</h3><ul class="rtReasons">${a.advice.map((x) => `<li>${esc(x.text)}<small class="rtSrc">${x.quote && x.quote !== x.text ? `“${esc(x.quote)}” · ` : ''}${x.from === 'transcript' ? 'from the transcript' : 'from what you told me'}</small></li>`).join('')}</ul>` : ''}
    ${a.nextSteps.length ? `<h3>Your next steps</h3><ul class="rtReasons">${a.nextSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
    ${a.secondChat ? `<div class="hint">${icon('calendar-days')} <span>A reason for a second chat: ${esc(a.secondChat)}</span></div>` : ''}
    ${rjShareBlock(r)}
    ${action('rjOpenCommunity:' + mentorId, 'Open your personalized community', 'users')}
  </div></div>`
}
// The mentor's reward is knowing it helped: the seeker chooses to show them the next steps and the advice they took
// (never their own notes, rating or transcript). It can be undone.
function rjShareBlock(r) {
  const name = esc(r.firstName)
  return r.shared
    ? `<div class="hint">${icon('circle-check')} <span>${rjCap(name)} can see what you took from the chat and your next steps.</span></div>${action('rjUnshare:' + r.mentorId, 'Stop sharing', 'x', 'link')}`
    : `<p class="fine">Mentors help for free; knowing it was useful is what brings them back. Your notes and rating stay private.</p>${action('rjShare:' + r.mentorId, 'Tell ' + name + ' how it went', 'mail', 'secondary')}`
}

// --- your profile: everything the agent knows about you, in one place ---------------------------------------------
const RJ_FIELDS = [
  ['currentRole', 'Today'], ['education', 'Studies'], ['city', 'Based in'], ['sector', 'Sector'],
  ['motivation', 'Why you want to change'], ['likes', 'What you enjoy'], ['dislikes', 'What drains you'],
  ['worries', 'What holds you back'], ['constraints', 'Your limits'], ['destinationHint', 'Where you lean'], ['question', 'Your question for a mentor'],
]
function rjProfileView() {
  const p = rt.intake || {}
  const fields = RJ_FIELDS.filter(([k]) => typeof p[k] === 'string' && p[k].trim() && p[k] !== '(no answer)')
  const chats = rt.requests.filter((r) => r.status === 'scheduled' || r.status === 'met')
  const chat = (r) => {
    const a = rt.analyses[r.mentorId]
    const when = r.scheduledFor ? rjWhen(r.scheduledFor) : r.slot || ''
    return `<div class="panel rtCard"><div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>Chat with ${esc(r.firstName)}</strong><small>${esc(when)} · ${r.status === 'met' ? 'held' : 'booked'}${r.meeting?.hasTranscript ? ' · transcript added' : ''}</small></span></div>
      ${a ? `<p class="fine">Heading to ${esc(a.targetRole)} · match ${a.match.score}/5</p>
        ${a.advice.length ? `<ul class="rtReasons">${a.advice.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}
        ${a.nextSteps.length ? `<p class="fine">Next: ${a.nextSteps.map(esc).join(' · ')}</p>` : ''}
        <p class="fine">${r.shared ? 'Shared with your mentor' : 'Not shared with your mentor'}</p>` : r.status === 'met' ? '<p class="fine">Tell Routes how it went to add what you learned.</p>' : ''}
    </div>`
  }
  return [
    'Your profile',
    `<p class="fine">What Routes learned from your conversation and your chats. Only you and Routes see it.</p>
    ${fields.length ? `<dl class="rtProfile">${fields.map(([k, label]) => `<dt>${label}</dt><dd>${esc(p[k])}</dd>`).join('')}</dl>` : '<p>Talk to Routes first: your profile fills in as you answer.</p>'}
    ${Array.isArray(p.insights) && p.insights.length ? `<h3>What Routes noticed</h3><ul class="rtReasons">${p.insights.map((x) => `<li>${esc(typeof x === 'string' ? x : x.text || '')}</li>`).join('')}</ul>` : ''}
    ${chats.length ? `<h3>Your chats</h3>${chats.map(chat).join('')}` : ''}
    ${rt.community ? `<h3>Your community</h3><p>${esc(rt.community.name)} · ${rt.posts.length} post${rt.posts.length === 1 ? '' : 's'}</p>` : ''}`,
  ]
}

function rjButtons() {
  if (!rt.fb) return ''
  return `<div class="rtActions rtRow">${rt.fb.done ? '' : action('rjTranscript:' + rt.fb.mentorId, 'Add the transcript', 'notebook-pen', 'secondary') + action('rjDone', 'Done', 'check', 'secondary')}</div>`
}

// --- after the chat: feedback, then conclusions ---------------------------------------------------
async function rjStartFeedback(mentorId, auto = false) {
  try {
    rjApply(await rtPost('/api/meeting/met', { mentorId }), false)
  } catch (e) {
    return notify('Could not start: ' + e.message)
  }
  rt.phase = 'feedback'
  rt.started = true
  // After a reload, carry on where the feedback chat stopped instead of asking again.
  const m = rjReq(mentorId)?.meeting
  if (m?.feedbackDone) {
    rt.fb = { mentorId, history: m.feedback || [], done: true }
    return rjAnalyze(mentorId)
  }
  const saved = m?.feedback || []
  rt.fb = { mentorId, history: saved.slice(-30), done: false }
  if (saved.length && saved.at(-1).role === 'agent') {
    rtSay('agent', saved.at(-1).text)
    return
  }
  if (auto) rtSay('agent', `Your chat with ${rjReq(mentorId)?.firstName || 'your mentor'} has ended. Let’s go over how it went.`)
  else rtSay('seeker', 'I had the chat.')
  rjFeedbackTurn(saved.filter((t) => t.role === 'seeker').length >= 3) // three answers already saved: close now
}
async function rjFeedbackTurn(end) {
  const fb = rt.fb
  rt.busy = true
  const wait = rtSay('agent', '…', { typing: true })
  let r
  try {
    r = await rtPost('/api/meeting/feedback', { mentorId: fb.mentorId, history: fb.history, end })
  } catch (e) {
    rt.busy = false
    if (fb.history.at(-1)?.role === 'seeker') fb.history.pop() // it will be sent again
    return rtUpdate(wait, 'I couldn’t answer just now (' + e.message + '). Send that again.')
  }
  fb.history.push({ role: 'agent', text: r.reply })
  rt.busy = false
  rtUpdate(wait, r.reply)
  rtSpeak(r.reply)
  if (r.done) {
    fb.done = true
    rjAnalyze(fb.mentorId)
  }
}
function rjFeedbackSend(t) {
  rt.fb.history.push({ role: 'seeker', text: t })
  rtSay('seeker', t)
  // Short for the demo: after three answers the agent says goodbye and puts together what was learned.
  rjFeedbackTurn(rt.fb.history.filter((t) => t.role === 'seeker').length >= 3 || rt.fb.history.length >= 30) // the server keeps up to 40 turns
}
async function rjAnalyze(mentorId) {
  rt.busy = true
  const wait = rtSay('agent', 'Putting together what you learned…', { typing: true })
  try {
    const r = await rtPost('/api/meeting/analyze', { mentorId })
    rt.analyses[mentorId] = r.analysis
    rjApply(r, false)
    rt.busy = false
    rtUpdate(wait, rt.community ? 'Here’s what I took from your chat.' : `Here’s what I took from your chat. There’s a community of people heading to ${r.analysis.targetRole}, mentors and people on their way. Want to join?`)
    rtSay('agent', '', { kind: 'analysis', mentorId })
  } catch (e) {
    rt.busy = false
    rtUpdate(wait, 'I couldn’t put it together just now (' + e.message + '). Tap “Done” to try again.')
    rt.fb.done = false
    return
  }
  rt.fb = null
  rt.phase = 'explore'
  paintRoutes()
}

// --- sheets: transcript, join, post ------------------------------------------------------------
function rjView(type, id) {
  if (type === 'rjProfile') return rjProfileView()
  if (type === 'rjTranscript') {
    const r = rjReq(id)
    return [
      'Meeting transcript',
      `<p>Upload the transcript Meet or Zoom gives you (.txt or .vtt), or paste it. Routes uses it to pull out the advice accurately.</p>
      <form id="rjTranscriptForm" data-id="${esc(id)}">
        <label>File<input type="file" accept=".txt,.vtt,.srt,text/plain" id="rjFile"></label>
        <label>Transcript<textarea name="transcript" rows="8" maxlength="60000" required placeholder="Paste it here"></textarea></label>
        <p class="fine">Only for you and Routes. Ask ${esc(r?.firstName || 'your mentor')} before recording a chat.</p>
        <button class="primary">Add transcript ${icon('check', 17)}</button></form>`,
    ]
  }
  if (type === 'rjJoin') {
    const a = rt.analyses[id]
    if (!a) return null
    return [
      'Join the community',
      `<p>Mentors who already work as ${esc(a.targetRole)} and people on their way there. Members share progress and tips; you only show your first name.</p>
      <form id="rjJoinForm" data-id="${esc(id)}">
        <label>Community<input name="name" maxlength="60" required value="${esc(a.targetRole)}"></label>
        ${a.post ? `<label>Your first post (edit it as you like)<textarea name="post" rows="5" maxlength="600" required>${esc(a.post)}</textarea></label>
        <label class="row rtCheck"><input type="checkbox" name="share" checked> Share it when I join</label>` : ''}
        <button class="primary">Join ${icon('users', 17)}</button></form>`,
    ]
  }
  if (type === 'rjPost')
    return [
      'Share with the community',
      `<form id="rjPostForm"><label>What is it?<select name="kind"><option value="progress">Progress in my move</option><option value="tip">A tip for others</option></select></label>
      <label>Your post<textarea name="text" rows="5" maxlength="600" required placeholder="This week I…"></textarea></label>
      <button class="primary">Share ${icon('send', 17)}</button></form>
      <small class="center">Visible to members of ${esc(rt.community?.name || 'your community')} with your first name</small>`,
    ]
  return null
}
function rjSubmit(form, data) {
  if (form.id === 'rjTranscriptForm') {
    rtPost('/api/meeting/transcript', { mentorId: form.dataset.id, transcript: data.transcript })
      .then((v) => {
        rjApply(v, false)
        sheet.close()
        notify('Transcript added')
        rtSay('agent', 'Thanks, I’ve got the transcript. I’ll use it when I put together what you learned.')
      })
      .catch((e) => notify('Could not add it: ' + e.message))
    return true
  }
  if (form.id === 'rjJoinForm') {
    const post = data.share ? data.post : undefined
    rtPost('/api/community/join', { name: data.name, post, displayName: rt.auth?.account?.demo ? '' : rt.auth?.account?.name || '' })
      .then((v) => {
        rjApply(v, false)
        sheet.close()
        rt.feed = null
        rtSay('agent', `Welcome to the ${rt.community.name} community. The rest of the app is open now: your community is in Home. I’m still here in Routes whenever you want to talk.`)
        go('Home')
        notify('You joined ' + rt.community.name)
      })
      .catch((e) => notify('Could not join: ' + e.message))
    return true
  }
  if (form.id === 'rjPostForm') {
    rtPost('/api/community/post', { kind: data.kind, text: data.text })
      .then((v) => {
        rjApply(v, false)
        sheet.close()
        rt.feed = null
        render()
        notify('Shared with ' + rt.community.name)
      })
      .catch((e) => notify('Could not share: ' + e.message))
    return true
  }
  return false
}
function rjAction(act, id) {
  switch (act) {
    case 'rjOpenCommunity':
      if (rt.busy) return true
      rt.busy = true
      ;(async () => {
        try {
          const r = rjReq(id)
          if (r && r.status !== 'met') rjApply(await rtPost('/api/meeting/met', { mentorId: id }), false)
          if (rt.auth?.account?.demo && typeof DEMO_TRANSCRIPT === 'string' && !r?.meeting?.hasTranscript) {
            rjApply(await rtPost('/api/meeting/transcript', { mentorId: id, transcript: DEMO_TRANSCRIPT }), false)
          }
          location.href = '/community/'
        } catch (e) {
          rt.busy = false
          notify('Could not open community: ' + e.message)
        }
      })()
      return true
    case 'rjMet':
      if (!rt.busy) rjStartFeedback(id)
      return true
    case 'rjDone':
      if (!rt.busy && rt.fb) rjFeedbackTurn(true)
      return true
    case 'rjDemoYes':
      rtPost('/api/demo/accept', { mentorId: id })
        .then((v) => rjApply(v, true))
        .catch((e) => notify('Could not simulate it: ' + e.message))
      return true
    case 'rjApprove':
      rjApprove(id)
      return true
    case 'rjNotifOpen':
      rjNotifOpen(id)
      return true
    case 'rjJoined':
    case 'rjNotJoined':
      rjJoinAnswer(id, act === 'rjJoined')
      return true
    case 'rjOther':
      rjOtherTime(id)
      return true
    case 'rjSlot': {
      const dot = (id || '').indexOf('.') // "<slot index>.<mentorId>": the delegation passes one id
      if (dot > 0) rjSlotPick(id.slice(dot + 1), Number(id.slice(0, dot)))
      return true
    }
    case 'rjShare':
    case 'rjUnshare':
      rtPost('/api/meeting/share', { mentorId: id, share: act === 'rjShare' })
        .then((v) => {
          rjApply(v, false)
          if (page === 'Routes') paintRoutes()
          if (act === 'rjShare') notify('Shared with ' + (rjReq(id)?.firstName || 'your mentor'))
        })
        .catch((e) => notify('Could not share it: ' + e.message))
      return true
    case 'rjProfile':
      openSheet('rjProfile:me')
      return true
    case 'rjShow':
      rtSay('agent', '', { kind: 'analysis', mentorId: id })
      return true
    default:
      return false
  }
}

// --- the community: Javi's career circle, renamed to the job the seeker wants -----------------
function rjApplyCommunity() {
  const name = rt.community.name
  Object.assign(careerCircle, { title: esc(name), hero: esc(name), goal: esc(name), job: esc(name) })
  const me = careerCircle.members[seekerId]
  const first = (rt.auth?.account?.name || '').split(' ')[0]
  if (first && !rt.auth.account.demo) me.name = me.first = esc(first)
  if (rt.intake?.currentRole) me.role = esc(rt.intake.currentRole)
  if (selected !== 10 + seekerId) {
    selectAccount(10 + seekerId)
    persist()
  }
}
/** Top of Home in the journey: the real posts of this community, newest first. */
function rjCommunityHome() {
  if (!routesAvailable || !rt.community) return ''
  if (!rt.feed) {
    rt.feed = { loading: true, posts: [] }
    rtPost('/api/community', {})
      .then((r) => {
        rt.feed = r.feed || { posts: [] }
        if (page === 'Home') render()
      })
      .catch(() => (rt.feed = { posts: [], error: true }))
  }
  const posts = rt.feed.posts || []
  return `${heading('From your community', action('rjPost', 'Share', 'plus', 'link'))}
    ${posts.length ? posts.map((p) => `<div class="panel rtPost"><span class="row">${rtInitials(p.author)}<span class="identity"><strong>${esc(p.author)}${p.mine ? ' (you)' : ''}</strong><small>${p.kind === 'tip' ? 'Tip' : 'Progress'} · ${new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></span></span><p class="note">${esc(p.text)}</p></div>`).join('') : `<p class="fine">${rt.feed.loading ? 'Loading posts…' : 'No posts yet. Share your progress or a tip.'}</p>`}
    ${rt.feed.members ? `<p class="fine">${rt.feed.members} ${rt.feed.members === 1 ? 'member' : 'members'} on Routes, plus the mentors and peers below.</p>` : ''}`
}
function bindJourney() {
  sheet.addEventListener('change', (e) => {
    if (e.target.id !== 'rjFile' || !e.target.files?.[0]) return
    const file = e.target.files[0]
    if (file.size > 400_000) return notify('That file is too big for a transcript.')
    file.text().then((text) => {
      // .vtt/.srt: drop cue numbers and timestamps, keep who said what.
      const clean = text
        .split(/\r?\n/)
        .filter((l) => l.trim() && l.trim() !== 'WEBVTT' && !/^\d+$/.test(l.trim()) && !/-->/.test(l))
        .join('\n')
      const box = sheet.querySelector('textarea[name=transcript]')
      if (box) box.value = clean.slice(0, 60000)
    })
  })
}
