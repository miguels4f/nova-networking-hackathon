// A first call already took place in each scenario. Other introductions stay
// in Requests until accepted. Joining a circle never opens unsolicited DMs.
const chatDrafts = {}
function thread() {
  return [seekerId, mentorId]
    .flatMap((id) => (accounts[id].sent || []).map((m) => ({ ...m, from: id })))
    .sort((a, b) => a.at - b.at)
}
function unreadCount() {
  return Math.max(0, (otherAccount().sent?.length || 0) - (state.seen || 0)) + invitations().length
}
function messageList() {
  const latest = thread().at(-1)
  const pending = Object.keys(state.requests).filter((id) => +id !== mentorId)
  const unread = (otherAccount().sent?.length || 0) > (state.seen || 0)
  return `${invitations().length ? heading('Circle invitations') + invitations().map(groupRow).join('') : ''}
    ${heading('Conversations')}
    <button class="row person chatRow" data-act="thread">
      ${identity(otherId(), latest ? (latest.from === me ? 'You · ' : '') + esc(latest.text) : 'After your call · ' + circle.task, 50)}
      ${unread ? '<span class="dot" aria-label="Unread"></span>' : icon('chevron-right', 17)}
    </button>
    ${seeker.requests[mentorId] ? `<button class="row person" data-act="${primaryMentor() ? 'direct' : 'ask:0'}">${icon('mail')}<span class="identity"><strong>${mentor.directAnswer ? 'Answered question' : 'Private question'}</strong><small>${esc(seeker.requests[mentorId])}</small></span>${icon('chevron-right', 17)}</button>` : ''}
    ${seeker.progress ? heading('Follow-up') + (meetingList() || `<button class="row person" data-act="${primaryMentor() ? 'impact' : 'step'}">${icon('flag')}<span class="identity"><strong>${esc(seeker.progress.milestone)}</strong><small>${esc(mentor.encouragement || seeker.progress.note)}</small></span>${icon('chevron-right', 17)}</button>`) : ''}
    ${pending.length || routesRequestRows() ? heading('My introductions') + pending.map((id) => `<button class="row person" data-act="ask:${id}">${identity(+id, esc(state.requests[id]))}${icon('chevron-right', 17)}</button>`).join('') + routesRequestRows() : ''}
    <p class="fine row">${icon('lock-keyhole', 17)}Private messages open after both people connect.</p>
    ${action('mainPeople', 'Find a connection', 'users', 'secondary')}`
}
function chatBody() {
  const messages = thread()
  const draft = chatDrafts[selected] || {}
  const frozen = !primaryMentor() && mentor.paused
  return `<div class="chatTop row">${round('page:Messages', 'Back to Messages', 'chevron-left')}${identity(otherId(), circle.title, 40)}</div>
  <div class="log" role="log" aria-label="Private conversation">
    <small class="center">Dec 9 · First call completed</small>
    <div class="prompt"><strong>${icon('flag', 16)} Agreed next step</strong>${circle.task}</div>
    ${seeker.requests[mentorId] ? `<button class="history" data-act="${primaryMentor() ? 'direct' : 'ask:0'}">${icon('mail', 17)} ${mentor.directAnswer ? 'View question and answer' : 'View private question'} ${icon('chevron-right', 16)}</button>` : ''}
    ${seeker.progress ? `<button class="history" data-act="${primaryMentor() ? 'impact' : 'step'}">${icon('calendar-days', 17)} ${seeker.confirmed ? 'Second call confirmed' : mentor.slot ? 'Second call invitation' : 'View progress update'} ${icon('chevron-right', 16)}</button>` : ''}
    ${messages.map((m) => `<div class="bubble ${m.from === me ? 'mine' : ''}">${m.topic ? `<b>${esc(m.topic)}</b>` : ''}${esc(m.text)}<time>${new Date(m.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time></div>`).join('')}
  </div>
  ${
    frozen
      ? '<p class="fine paused">New messages are paused. Your conversation is still here.</p>'
      : `<form id="sendMessage">
    ${draft.topic ? `<button type="button" class="topicChip" data-act="noTopic">${esc(draft.topic)} ${icon('x', 15)}</button>` : ''}
    <div class="composer"><textarea aria-label="Message" maxlength="800" rows="1" name="message" placeholder="Message ${members[otherId()].first}…">${esc(draft.text || '')}</textarea><button aria-label="Send message" ${draft.text?.trim() ? '' : 'disabled'}>${icon('send', 20)}</button></div>
  </form>`
  }`
}
function paintChat() {
  const composing = screenEl.querySelector('textarea') === document.activeElement
  const oldLog = screenEl.querySelector('.log')
  const nearEnd = !oldLog || oldLog.scrollHeight - oldLog.scrollTop - oldLog.clientHeight < 60
  const position = oldLog?.scrollTop || 0
  const start = screenEl.querySelector('textarea')?.selectionStart
  screenEl.innerHTML = chatBody()
  const log = screenEl.querySelector('.log')
  log.scrollTop = nearEnd ? log.scrollHeight : position
  const field = screenEl.querySelector('textarea')
  if (field) {
    if (composing) {
      field.focus({ preventScroll: true })
      field.setSelectionRange(start, start)
    }
    fitMessage(field)
  }
}
function fitMessage(field) {
  field.style.height = 'auto'
  field.style.height = Math.min(116, field.scrollHeight) + 'px'
  field.form.querySelector('button[aria-label]').disabled = !field.value.trim()
}
function enterChat(topic) {
  toast.textContent = ''
  if (topic) chatDrafts[selected] = { ...chatDrafts[selected], topic }
  state.seen = otherAccount().sent?.length || 0
  go('Chat')
  persist()
}
function messageAction(act, id) {
  switch (act) {
    case 'thread':
      enterChat()
      break
    case 'chatFrom':
      enterChat(groupById(id).title)
      break
    case 'noTopic':
      delete chatDrafts[selected].topic
      paintChat()
      break
    case 'mainPeople':
      state.focus = 'main'
      go('People')
      persist()
      break
    default:
      return false
  }
  return true
}
function bindMessages() {
  screenEl.addEventListener('input', (e) => {
    if (e.target.id === 'findCircle') {
      screenEl.querySelector('#results').innerHTML = exploreResults(e.target.value)
    } else if (e.target.name === 'message') {
      chatDrafts[selected] = { ...chatDrafts[selected], text: e.target.value }
      fitMessage(e.target)
    }
  })
  screenEl.addEventListener('keydown', (e) => {
    if (e.target.name === 'message' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      if (e.target.value.trim()) e.target.form.requestSubmit()
    }
  })
  screenEl.addEventListener('submit', (e) => {
    if (e.target.id !== 'sendMessage') return
    e.preventDefault()
    const text = e.target.elements.message.value.trim()
    if (!text || (!primaryMentor() && mentor.paused)) return
    state.sent = [
      ...(state.sent || []),
      { text, at: Date.now(), topic: chatDrafts[selected]?.topic },
    ]
    delete chatDrafts[selected]
    persist()
    const log = screenEl.querySelector('.log')
    log.scrollTop = log.scrollHeight
    screenEl.querySelector('textarea').focus({ preventScroll: true })
  })
}
