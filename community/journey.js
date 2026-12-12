// The guided journey in the Routes tab, after "Request intro" (caminos/src/journey.ts):
// the mentor answers from their own page; the agent tells the seeker only about a yes and books the
// chat; after the chat the seeker tells the agent how it went (and may add the transcript); the
// agent shows what it learned; then the seeker joins the community of what they want to become,
// which unlocks the rest of this app (the career circle, renamed). Until then only the agent shows.
// Uses routes.js (rt, rtPost, rtSay…) and app.js helpers at call time.

Object.assign(rt, {
  asked: [], // every mentor the seeker asked, including declines they never see
  swaps: [],
  swapping: {},
  known: {}, // mentorId -> last status seen, to announce changes once
  community: null,
  posts: [],
  feed: null,
  fb: null, // { mentorId, history, done } while the feedback chat runs
  analyses: {}, // mentorId -> analysis
  poll: null,
})

const journeyLocked = () => routesAvailable && !rt.community

function rjApply(v, announce = true) {
  if (!rt.auth || !v || !Array.isArray(v.requests)) return // a late answer after sign-out changes nothing
  // Store the new state first, then speak: the cards read it when they paint.
  const accepted = v.requests.filter((r) => rt.known[r.mentorId] === 'sent' && r.status === 'accepted')
  for (const r of v.requests) {
    rt.known[r.mentorId] = r.status
    if (r.meeting?.analysis) rt.analyses[r.mentorId] = r.meeting.analysis
  }
  rt.requests = v.requests
  rt.asked = v.asked || rt.asked
  rt.swaps = v.swaps || []
  rt.posts = v.posts || []
  const joinedNow = !rt.community && v.community
  rt.community = v.community || null
  if (rt.community) rjApplyCommunity()
  if (announce)
    for (const r of accepted) {
      rtSay('agent', `Good news: ${r.firstName} said yes. Your chat is booked for ${r.slot}. I’ll send you both the details. When you’ve had it, come back and tell me how it went.`)
      rtSay('agent', '', { kind: 'meeting', mentorId: r.mentorId })
      notify(r.firstName + ' accepted · ' + r.slot)
    }
  if (joinedNow) render()
  else if (page === 'Routes') paintRoutes()
  if (announce) for (const s of rt.swaps) rjSwap(s)
  rjPolling()
}

// A no is never shown: the agent quietly proposes someone else from the same route.
async function rjSwap(s) {
  if (rt.swapping[s.mentorId]) return
  rt.swapping[s.mentorId] = true
  try {
    const who = rt.auth?.token
    const ms = await rtPost('/api/mentors', { intake: rt.intake, destination: s.destination, bridge: s.bridge || undefined, claude: false })
    if (rt.auth?.token !== who) return
    const next = ms.filter((m) => !rt.asked.includes(m.id)).slice(0, 1)
    if (next.length) {
      const dest = rt.routes.find((it) => it.destination === s.destination) || { destination: s.destination, bridge: s.bridge ? { title: s.bridge } : null }
      for (const m of next) rt.mentors[m.id] = { m, dest }
      rtSay('agent', `While you wait, here’s someone else who made a similar move and could help you:`)
      rtSay('agent', '', { kind: 'mentors', ms: next })
    }
    const v = await rtPost('/api/request/swapped', { mentorId: s.mentorId })
    if (rt.auth?.token === who) rjApply(v, false)
  } catch {
    rt.swapping[s.mentorId] = false
  }
}

// Ask the server again while an answer is pending (the mentor answers on their own page).
function rjPolling() {
  const waiting = rt.auth && (rt.requests.some((r) => r.status === 'sent') || rt.swaps.length)
  if (waiting && !rt.poll)
    rt.poll = setInterval(async () => {
      if (!rt.auth) return rjStopPolling()
      const who = rt.auth.token
      try {
        const v = await rtPost('/api/seeker', {})
        if (rt.auth?.token === who) rjApply(v) // the same person is still signed in
      } catch {}
    }, 5000)
  if (!waiting) rjStopPolling()
}
function rjStopPolling() {
  clearInterval(rt.poll)
  rt.poll = null
}

/** After sign-in or reload: pick up the journey where it was. */
function rjResume() {
  for (const r of rt.requests) {
    if (r.status === 'accepted') {
      rtSay('agent', `Your chat with ${r.firstName} is booked for ${r.slot}. When you’ve had it, tell me how it went.`)
      rtSay('agent', '', { kind: 'meeting', mentorId: r.mentorId })
    } else if (r.status === 'met' && !r.meeting?.analysis) {
      rtSay('agent', `You had your chat with ${r.firstName}. Shall we go over how it went?`)
      rtSay('agent', '', { kind: 'meeting', mentorId: r.mentorId })
    } else if (r.status === 'met' && !rt.community) rtSay('agent', '', { kind: 'analysis', mentorId: r.mentorId })
  }
}
const rjStatusLabel = (r) =>
  ({ sent: 'Waiting for an answer', accepted: 'Chat booked · ' + (r.slot || ''), met: r.meeting?.analysis ? 'Chat done · conclusions ready' : 'Chat done' })[r.status] || 'Waiting for an answer'

// --- chat items --------------------------------------------------------------------------------
const rjReq = (id) => rt.requests.find((r) => r.mentorId === id)
function rjItem(x) {
  if (x.kind === 'meeting') {
    const r = rjReq(x.mentorId)
    if (!r) return ''
    const met = r.status === 'met'
    return `<div class="rtBlock"><div class="panel rtCard">
      <div class="row">${rtInitials(r.firstName)}<span class="identity"><strong>Chat with ${esc(r.firstName)}</strong><small>${esc(r.slot || '')} · 20 minutes</small></span><span class="badge">${met ? 'Done' : 'Booked'}</span></div>
      <p class="fine">Your question: “${esc(r.question)}”</p>
      ${r.meeting?.analysis ? action('rjShow:' + r.mentorId, 'See what you learned', 'sparkles', 'secondary') : rt.fb?.mentorId === r.mentorId ? '' : action('rjMet:' + r.mentorId, met ? 'Tell the agent how it went' : 'I had the chat', 'message-circle-plus')}
    </div></div>`
  }
  if (x.kind === 'analysis') return rjAnalysisCard(x.mentorId)
  if (x.kind === 'link') {
    const r = rjReq(x.mentorId)
    if (!r?.mentorLink) return ''
    return `<div class="rtBlock"><div class="panel rtCard"><p class="fine">${icon('mail', 15)} In the real product the agent emails ${esc(r.firstName)}. For the demo, open ${esc(r.firstName)}’s page, ideally on another phone:</p>
      <a class="secondary rtLink" href="${esc(r.mentorLink)}" target="_blank" rel="noopener">Open as ${esc(r.firstName)} ${icon('arrow-up-right', 17)}</a></div></div>`
  }
  return null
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
    ${rt.community ? action('page:Home', 'Go to your community', 'users', 'secondary') : action('rjJoin:' + mentorId, `Join the ${esc(a.targetRole)} community`, 'users')}
  </div></div>`
}

function rjButtons() {
  if (!rt.fb) return ''
  return `<div class="rtActions rtRow">${rt.fb.done ? '' : action('rjTranscript:' + rt.fb.mentorId, 'Add the transcript', 'notebook-pen', 'secondary') + action('rjDone', 'Done', 'check', 'secondary')}</div>`
}

// --- after the chat: feedback, then conclusions ---------------------------------------------------
async function rjStartFeedback(mentorId) {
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
  rtSay('seeker', 'I had the chat.')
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
  if (type === 'rjTranscript') {
    const r = rjReq(id)
    return [
      'Meeting transcript',
      `<p>Upload the transcript Meet or Zoom gives you (.txt or .vtt), or paste it. The agent uses it to pull out the advice accurately.</p>
      <form id="rjTranscriptForm" data-id="${esc(id)}">
        <label>File<input type="file" accept=".txt,.vtt,.srt,text/plain" id="rjFile"></label>
        <label>Transcript<textarea name="transcript" rows="8" maxlength="60000" required placeholder="Paste it here"></textarea></label>
        <p class="fine">Only for you and the agent. Ask ${esc(r?.firstName || 'your mentor')} before recording a chat.</p>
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
    case 'rjMet':
      if (!rt.busy) rjStartFeedback(id)
      return true
    case 'rjDone':
      if (!rt.busy && rt.fb) rjFeedbackTurn(true)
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
