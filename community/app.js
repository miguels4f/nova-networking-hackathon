const root = document.querySelector('#app')
const screenEl = document.querySelector('main')
const nav = document.querySelector('nav')
const sheet = document.querySelector('dialog')
const toast = document.querySelector('#toast')
const key = 'comillas-community-v1'
const newAccount = () => ({ saved: [], requests: {}, read: false, going: false, arrival: null })
const newPair = () => ({ [seekerId]: newAccount(), [mentorId]: newAccount() })
const worlds = [newPair(), newPair(), newPair()]
let selected = seekerId
const paired = window.comillasPair === true
if (!paired)
  try {
    const stored = JSON.parse(localStorage.getItem(key))
    if (stored?.worlds) {
      for (const i of [0, 1, 2])
        for (const id of [seekerId, mentorId]) Object.assign(worlds[i][id], stored.worlds[i]?.[id])
      if ([0, 7, 10, 17, 20, 27].includes(stored.selected)) selected = stored.selected
    } else if (stored?.accounts) {
      for (const id of [seekerId, mentorId]) Object.assign(worlds[0][id], stored.accounts[id])
      if (stored.me === mentorId) selected = mentorId
    } else Object.assign(worlds[0][seekerId], stored)
  } catch {}
let me, state, accounts, mentor, seeker, career, circle, members, questions
function selectAccount(code) {
  selected = code
  const scenario = Math.floor(code / 10)
  career = scenario === 1
  me = code % 10
  accounts = worlds[scenario]
  circle = scenariosData[scenario]
  members = circle.members
  questions = circle.questions
  mentor = accounts[mentorId]
  seeker = accounts[seekerId]
  state = accounts[me]
  root.classList.toggle('career', career)
  root.classList.toggle('uc3m', scenario === 2)
}
selectAccount(selected)
const primaryMentor = () => me === mentorId
const isMentor = () => primaryMentor() || !!state.arrival
const accountLabel = () => (isMentor() ? 'Mentor' : career ? members[me].first : 'Student')
const attendees = () => [2, 4, 3, 1, ...[seekerId, mentorId].filter((id) => accounts[id].going)]
const seatLabel = () =>
  state.going
    ? 'You’re going · ' + attendees().length + ' of 6'
    : 6 - attendees().length + ' of 6 seats left'
let page = 'Home',
  filter = 'All',
  historyStack = [],
  timer
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const icon = (name, size = 21) =>
  `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
const avatar = (id, size = 46, professional = career, source = circle) =>
  id >= 9 || source === uc3m
    ? `<span aria-hidden="true" class="avatar initials" style="--size:${size}px">${source.members[
        id
      ].name
        .split(' ')
        .map((part) => part[0])
        .join('')}</span>`
    : `<span aria-hidden="true" class="avatar ${professional ? 'professional' : ''}" style="--size:${size}px;background-position:${(id % 3) * 50}% ${Math.floor(id / 3) * 50}%"></span>`
const stack = (ids) => `<span class="stack">${ids.map((id) => avatar(id, 28)).join('')}</span>`
const action = (act, label, symbol = 'arrow-right', style = 'primary') =>
  `<button class="${style}" data-act="${act}">${label}${symbol ? icon(symbol, 17) : ''}</button>`
const round = (act, label, symbol, cls = '') =>
  `<button class="round ${cls}" data-act="${act}" aria-label="${label}">${icon(symbol)}</button>`
const role = (p) =>
  p.id === seekerId && seeker.arrival ? circle.job + ' at ' + esc(seeker.arrival.company) : p.role
const identity = (id, subtitle = role(members[id]), size = 46) =>
  `${avatar(id, size)}<span class="identity"><strong>${members[id].name}${id === me ? ' (you)' : ''}</strong><small>${subtitle}</small></span>`
const heading = (name, side = '') => `<div class="heading"><h2>${name}</h2>${side}</div>`
function switcher() {
  const rows = (group, index) => `<h3 class="groupTitle">${group.title}</h3>
    ${[seekerId, mentorId]
      .map((id) => {
        const code = index * 10 + id,
          p = group.members[id],
          account = worlds[index][id]
        const title =
          id === 0 || account.arrival ? 'Mentor' : index === 1 ? 'Career changer' : 'Student'
        const detail = account.arrival ? group.job + ' at ' + esc(account.arrival.company) : p.role
        return `<button class="row person account" data-act="switch:${code}" aria-pressed="${selected === code}">
      ${avatar(id, 44, index === 1, group)}<span class="identity"><strong>${p.name}</strong><small>${title} · ${detail}</small></span>
      ${icon(code === selected ? 'circle-check' : 'chevron-right')}</button>`
      })
      .join('')}`
  return [
    'Switch profile',
    `${rows(university, 0)}${rows(uc3m, 2)}${rows(careerCircle, 1)}
    ${action('profile', 'My profile', 'user-round', 'secondary')}
    <small class="center">Demo · Fictional activity on this device</small>
    ${action('resetPreview', 'Restart this demo', 'route', 'link reset')}`,
  ]
}
function notify(text) {
  toast.textContent = text
  clearTimeout(timer)
  timer = setTimeout(() => (toast.textContent = ''), 2600)
}
function persist() {
  if (paired) parent.postMessage({ type: 'activity', worlds }, '*')
  else
    try {
      localStorage.setItem(key, JSON.stringify({ selected, worlds }))
    } catch {
      notify('Changes last until you close this demo.')
    }
  render()
}
function saveButton(id) {
  const on = state.saved.includes(id)
  return round(
    'save:' + id,
    on ? 'Remove from saved' : 'Save for later',
    'bookmark',
    on ? 'selected' : '',
  )
}
function brand() {
  if (circle === uc3m) return '<button class="schoolMark" data-act="page:Circles">UC3M</button>'
  if (!career)
    return '<img class="brand" alt="Comillas Universidad Pontificia" src="assets/comillas.svg">'
  return `<button data-act="page:Circles" class="wordmark"><svg width="32" height="32" viewBox="0 0 34 34" fill="none" stroke-width="3.6" aria-hidden="true"><circle cx="13" cy="18" r="10.5" stroke="#159c85"/><circle cx="21" cy="15" r="10.5" stroke="#0f514c"/></svg>Circles</button>`
}
function header() {
  const group = currentGroup()
  const main = inMain()
  const total = participants(group).length
  const headingText = page === 'Home' ? (main ? circle.hero : esc(group.title)) : page
  return `<header class="${page === 'Home' ? (main ? 'campus' : 'groupHero') : ''}">
    <div class="bar">${brand()}
      ${round('updates', 'Notifications', 'bell', rjBellOn() ? 'unread' : '')}
      <button class="switcher" data-act="${paired ? 'profile' : 'switcher'}" aria-label="${paired ? 'My profile' : 'Switch profile'}, ${members[me].first}, ${accountLabel()}">${avatar(me, 32)}${accountLabel()}${paired ? '' : icon('chevron-right', 15)}</button>
    </div>
    ${
      page === 'Home'
        ? `<h1><button data-act="page:Circles" aria-label="Switch circle, ${esc(group.title)}">${headingText}<span class="down">${icon('chevron-right', 18)}</span></button></h1>
    <button class="memberlink" data-act="page:People">${stack(main ? [3, 4, 1] : participants(group).slice(0, 3))} ${total} ${total === 1 ? 'member' : 'members'} ${icon('chevron-right', 15)}</button>`
        : `<h1>${headingText}</h1>${page === 'People' ? `<button class="link" data-act="page:Circles">${esc(group.title)} ${icon('chevron-right', 16)}</button>` : ''}`
    }
  </header>`
}
function feature() {
  return `<article class="feature">
    <button data-act="path" class="story">
      <span class="row">${identity(0)}<span class="badge">Just landed</span></span>
      <span class="quote">“${circle.storyQuote}”</span>
      <span class="pathLink">See ${members[0].first}’s path ${icon('arrow-right', 17)}</span>
    </button>${saveButton('path')}
  </article>`
}
function person(id) {
  const p = members[id]
  return `<button class="row person" data-act="${id === me ? 'profile' : id === 0 ? 'path' : 'person:' + id}">${identity(id)}
    ${id === me ? '' : `<span class="topic">${p.topic}</span>`}${icon('chevron-right', 17)}</button>`
}
function question(i) {
  const [title, id] = questions[i]
  return `<button class="question" data-act="answer:${i}"><strong>${title}</strong><span class="row">${avatar(id, 24)}${members[id].name} · ${questions[i][2]}${icon('chevron-right', 16)}</span></button>`
}
function answerCard() {
  if (!seeker.requests[mentorId] || !mentor.directAnswer) return ''
  return `<button class="panel inbox" data-act="ask:0"><span class="row">${identity(0, 'Answered your question')}${icon('chevron-right')}</span>
    <span class="note">${esc(mentor.directAnswer)}</span></button>`
}
function communityAnswers() {
  const replies = [mentorId, seekerId]
    .filter((id) => accounts[id].reply)
    .map(
      (id) =>
        `<button class="question" data-act="${id === me ? 'reply' : 'shared:' + id}"><strong>${circle.question}</strong><span class="row">${avatar(id, 24)}${id === me ? 'Your answer' : members[id].name} ${icon('chevron-right', 16)}</span></button>`,
    )
  return (
    heading('Community answers') + replies.join('') + questions.map((_, i) => question(i)).join('')
  )
}
function mentorHome() {
  const personal = seeker.requests[mentorId]
  return `${heading('Your impact', action('availability', mentor.paused ? 'Paused' : 'Available', 'chevron-right', 'link'))}
    ${impactCard()}
    ${personal ? heading('Just for you') + `<button class="panel inbox" data-act="direct"><span class="row">${identity(seekerId, mentor.directAnswer ? 'View private answer' : 'Private question')}${icon('chevron-right')}</span><span class="note">${esc(personal)}</span></button>` : ''}
    ${seeker.thanked ? '<div class="hint">' + icon('sparkles') + ' Someone marked your community answer as helpful.</div>' : ''}
    ${heading(seeker.joined ? 'One answer, four people' : 'One answer, three people')}
    ${mentorCard()}
    ${seeker.arrival ? `<button class="row person" data-act="person:7">${identity(7, 'Joined your circle as a mentor')}${icon('chevron-right')}</button>` : ''}
    ${heading('Your path', action('profile', 'My profile', 'chevron-right', 'link'))}
    <button class="row person" data-act="path">${identity(0, career ? 'Your story · Nursing to research' : 'Your story · ' + circle.route)}${icon('chevron-right', 17)}</button>
    ${heading('Next meetup')}${eventCard()}
    ${communityAnswers()}`
}
function direct() {
  return [
    'Private question',
    `<div class="row">${identity(seekerId)}</div>
    <p class="copy">${esc(seeker.requests[mentorId])}</p>
    <form id="direct"><label>Your answer<textarea name="answer" required maxlength="500" placeholder="One thing that helped me…">${esc(mentor.directAnswer || '')}</textarea></label>
    <button class="primary">${mentor.directAnswer ? 'Update answer' : 'Reply to ' + members[seekerId].first} ${icon('send', 17)}</button>
    <small class="center">Private · Only visible to ${members[seekerId].first} and ${members[mentorId].first} in this demo</small></form>`,
  ]
}
function home() {
  if (primaryMentor()) return mentorHome()
  return `${career && me === seekerId ? rjCommunityHome() : ''}${heading(seeker.arrival ? 'Pay it forward' : seeker.confirmed ? 'Your second call' : mentor.slot ? 'An invitation' : seeker.progress ? 'Your progress' : 'After your call', career && !seeker.arrival ? action('privacy', seeker.listed ? 'Visible' : 'Private', seeker.listed ? 'users' : 'lock-keyhole', 'link') : '<small>Dec 7 – 13</small>')}
    ${seeker.arrival ? mentorCard() : nextStep()}
    ${mentor.thanked && seeker.arrival ? '<div class="hint">' + icon('sparkles') + ' Someone marked your answer as helpful.</div>' : ''}
    ${answerCard()}
    ${heading('This week', action('weekly', 'View brief', 'chevron-right', 'link'))}
    ${weeklyHighlights()}
    ${!mentor.reply && !seeker.arrival ? groupInvite() : ''}
    ${heading('Open to questions', action('page:Alumni', 'See all', 'chevron-right', 'link'))}
    ${[1, 2].map(person).join('')}
    ${communityAnswers()}
    ${heading('Next meetup')}${eventCard()}
    ${!state.arrival ? action('arrival', circle === uc3m ? 'I landed the role' : career ? 'I landed a ' + circle.job + ' role' : 'I landed an FDE role', 'flag', 'secondary') : action('profile', 'My arrival story', 'flag', 'secondary')}`
}
function people() {
  const shown = members
    .filter((p) => p.id < 9)
    .filter(
      (p) => p.id !== seekerId || !career || seeker.listed || seeker.arrival || me === seekerId,
    )
    .filter(
      (p) =>
        filter === 'All' ||
        ['Alumni', 'Mentors'].includes(filter) ===
          (p.alum || !!(p.id === seekerId && seeker.arrival)),
    )
  return `${career && !isMentor() ? action('privacy', seeker.listed ? 'Visible in People' : 'Hidden from People', 'lock-keyhole', 'link') : ''}<div class="filters">${['All', career ? 'Mentors' : 'Alumni', career ? 'Peers' : 'Students'].map((f) => `<button data-act="filter:${f}" aria-pressed="${filter === f}">${f}</button>`).join('')}</div>
  ${shown.map((p) => person(p.id)).join('')}`
}
function eventCard() {
  return `<button class="panel" data-act="event">
    <span class="row"><span class="date">DEC<b>17</b></span><span class="identity"><strong>${circle.meetup}</strong><small>Thu, 18:30 · ${career ? 'Online' : 'Madrid'}</small></span>${icon('chevron-right', 18)}</span>
    <span class="note row">${stack(attendees().filter((id) => !career || id !== seekerId || me === seekerId))}${seatLabel()}</span></button>`
}
function saved() {
  return state.saved.length
    ? state.saved.map((id) => (id === 'path' ? feature() : question(Number(id)))).join('')
    : `<div class="empty">${icon('bookmark', 34)}<h2>Save a path or answer</h2><p>Tap the bookmark on ${members[0].first}’s story or a community answer to keep it here.</p>${action('page:Home', 'Go to this week')}</div>`
}
function render() {
  if (journeyLocked()) page = 'Routes' // journey.js: only the agent until the seeker joins a community
  root.classList.toggle('locked', journeyLocked())
  root.classList.toggle('chatting', page === 'Chat')
  if (page !== 'Routes' && typeof rt !== 'undefined') (rt.voiceLive ? rtVoiceStop() : rtSilence()) // leaving the tab ends the voice call and any spoken reply
  // Routes tab: the Routes agent's chat, native (routes.js); the bottom bar stays.
  root.classList.toggle('routing', routesAvailable && page === 'Routes')
  if (page === 'Routes' && routesAvailable) {
    paintRoutes()
    return paintNav()
  }
  const views = {
    Home: () => (inMain() ? home() : groupHome(currentGroup())),
    People: () => (inMain() ? people() : groupPeople(currentGroup())),
    Circles: explorer,
    Messages: messageList,
    Meetups: allMeetups,
    Saved: saved,
  }
  if (page === 'Chat') paintChat()
  else {
    const field = screenEl.querySelector('#findCircle')
    const refocus = field && field === document.activeElement
    screenEl.innerHTML = header() + '<section>' + views[page]() + '</section>'
    if (page === 'Circles' && field) {
      const input = screenEl.querySelector('#findCircle')
      input.value = field.value
      screenEl.querySelector('#results').innerHTML = exploreResults(input.value)
      if (refocus) input.focus({ preventScroll: true })
    }
  }
  paintNav()
}
function paintNav() {
  const tabs = {
    Home: 'house',
    ...(routesAvailable ? { Routes: 'route' } : {}),
    Circles: 'users',
    Messages: 'messages-square',
    Meetups: 'calendar-days',
    Saved: 'bookmark',
  }
  const count = unreadCount()
  nav.innerHTML = Object.entries(tabs)
    .map(
      ([name, symbol]) =>
        `<button data-act="page:${name}" ${name === page ? 'aria-current="page"' : ''}>${icon(symbol, 22)}${name}${name === 'Messages' && count ? `<span class="counter">${count}</span>` : ''}</button>`,
    )
    .join('')
}
function go(name) {
  sheet.close()
  filter = name === 'Alumni' ? (career ? 'Mentors' : 'Alumni') : 'All'
  page = name === 'Alumni' ? 'People' : name
  if (page !== 'Chat') toast.textContent = ''
  render()
  screenEl.scrollTop = 0
}
function requestButton(p) {
  if (p.id === me) return action('profile', 'My profile', 'user-round')
  if (primaryMentor() && p.id === seekerId && seeker.requests[mentorId])
    return action('direct', 'View private question', 'mail')
  if (p.id === mentorId && mentor.paused && !seeker.requests[mentorId])
    return '<p>Private questions are paused this week.</p>'
  if (primaryMentor() && p.id === seekerId)
    return seeker.progress
      ? action('impact', 'View follow-up', 'mail')
      : '<p>You spoke on Dec 9.</p>'
  const asked = state.requests[p.id]
  return action(
    'ask:' + p.id,
    asked ? 'View my request' : p.alum ? 'Ask ' + p.first + ' a question' : 'Meet ' + p.first,
    asked ? 'check' : 'message-circle-plus',
  )
}
function mentorCard() {
  return `<button class="panel grouped" data-act="reply"><span class="row">${stack([3, 4, 6])}<small>${state.reply ? 'View your answer' : 'Asked by ' + members[3].first + (primaryMentor() && seeker.joined ? ' + 3' : ' + 2')}</small>${icon('chevron-right', 18)}</span>
    <strong>${circle.question}</strong></button>`
}
function reply() {
  return [
    primaryMentor() && seeker.joined ? 'One answer for four' : 'One answer for three',
    `
    <div class="row">${stack([3, 4, 6])}<small>${[3, 4, 6].map((i) => members[i].first).join(', ')}${primaryMentor() && seeker.joined ? ' + 1 private' : ''}</small></div>
    <h2>${circle.question}</h2>
    <p>${primaryMentor() ? circle.reason : 'You just made this move. Which part can you still remember clearly?'}</p>
    <form id="advice"><label>Your advice<textarea name="advice" required maxlength="500" placeholder="One thing I tried…">${esc(state.reply || '')}</textarea></label>
    <button class="primary">${state.reply ? 'Update' : 'Share'} answer with the community</button>
    <small class="center">Visible to this circle with your name · Demo</small></form>`,
  ]
}
function profile() {
  const mine = primaryMentor() ? members[mentorId] : state.arrival
  return [
    'My community',
    `<div class="row">${identity(me, role(members[me]), 54)}</div>
  <p>${mine ? 'Mentor' : 'My goal'} · ${circle.goal}</p>
  ${
    mine
      ? `<h3>My arrival story</h3><p class="copy">${esc(mine.story)}</p>
    ${primaryMentor() ? action('path', 'View my path', 'route', 'secondary') : action('arrival', 'Edit story', 'notebook-pen', 'secondary') + action('confirmRemove', 'Remove story', 'x', 'link')}`
      : action(
          'arrival',
          circle === uc3m
            ? 'I landed the role'
            : career
              ? 'I landed a CRA role'
              : 'I landed an FDE role',
          'flag',
          'secondary',
        )
  }
  ${primaryMentor() ? action('availability', 'Mentoring preferences', 'clock', 'secondary') : career && !state.arrival ? action('privacy', 'Privacy settings', 'lock-keyhole', 'secondary') : ''}
  ${heading('My requests')}
  ${
    Object.keys(state.requests)
      .map(
        (id) =>
          `<button class="row person" data-act="ask:${id}">${identity(+id, 'View request')}${icon('chevron-right')}</button>`,
      )
      .join('') + routesRequestRows() || '<p>Your questions and introductions will appear here.</p>'
  }
  <p class="fine">Local demo · Fictional members and activity. Nothing is sent outside this device.</p>`,
  ]
}
function path() {
  return [
    members[0].first + '’s path',
    `
    <div class="row">${identity(0, circle.goal, 52)}${saveButton('path')}</div>
    <div class="timeline">
    ${circle.timeline.map(([date, step], i) => `<div><small>${date}</small><strong>${step}</strong>${!isMentor() && i === 0 ? '<span class="badge">' + (career ? 'Also from nursing' : 'Your stage') + '</span>' : ''}</div>`).join('')}
    </div>
    <h3>What made the difference?</h3><p class="storyText">“${members[0].story}”</p>
    ${primaryMentor() ? action('page:Home', 'Back to my community', 'house') : requestButton(members[0])}`,
  ]
}
function ask(p) {
  const question = state.requests[p.id]
  const label = p.alum ? 'Your question' : 'What would you like to work on together?'
  return [
    question ? 'My request' : p.alum ? 'Ask ' + p.first : 'Meet ' + p.first,
    `
    <div class="row">${identity(p.id)}</div>
    ${
      question
        ? `<p class="copy">${esc(question)}</p>${p.id === mentorId && mentor.directAnswer ? `<h3>${members[0].first}’s private answer</h3><p class="copy">${esc(mentor.directAnswer)}</p>` : '<p class="fine">Saved in this demo. No message was sent.</p>'}${action('cancel:' + p.id, 'Remove request', 'x', 'secondary')}`
        : `<form id="request" data-id="${p.id}"><label>${label}<textarea maxlength="400" name="body" placeholder="${p.alum ? 'What did you…' : 'I’d love to practice…'}" required>${esc(unsent[selected + ':' + p.id] || '')}</textarea></label>
    <p class="fine">${p.id === mentorId ? 'You already spoke on Dec 9. Your follow-up goes directly to ' + guideName() + '.' : `The AI agent introduces you ${career ? 'by your first name only' : 'as a ' + circle.school + ' ' + (isMentor() ? 'alum' : 'student')} and shares your exact words privately. You only hear back if ${p.first} accepts.`}</p>
    <button class="primary">${p.id === mentorId ? 'Ask privately' : 'Request intro'} ${icon('send', 17)}</button><small class="center">Demo only · No email will be sent</small></form>`
    }
    ${!question && p.alum && p.id !== 0 && p.id < 9 ? `<h3>Already answered by ${p.first}</h3>${questionCardFor(p.id)}` : ''}`,
  ]
}
function questionCardFor(id) {
  return question(questions.findIndex((q) => q[1] === id))
}
function arrival(value = state.arrival) {
  return [
    'I landed the role',
    `<p>What would have helped you a year ago? Leave one tip for the next ${career ? 'career changer' : circle.school + ' student'}.</p>
    <form id="arrival"><label>Company<input required name="company" maxlength="50" value="${esc(value?.company || '')}" placeholder="Where did you start?"></label>
    <label>What worked for you?<textarea required name="story" maxlength="500" placeholder="The moment things changed was…">${esc(value?.story || '')}</textarea></label>
    <button class="primary">Preview my story ${icon('arrow-right', 17)}</button></form>`,
  ]
}
let draft
const unsent = {}
function view(route) {
  const [type, n] = route.split(':'),
    id = Number(n),
    p = members[id]
  const extra = groupView(type, n) || followUpView(type) || routesView(type, n)
  if (extra) return extra
  switch (type) {
    case 'switcher':
      return switcher()
    case 'direct':
      return direct()
    case 'profile':
      return profile()
    case 'shared':
      return [
        'Community answer',
        `<div class="row">${identity(id)}</div><h2>${circle.question}</h2><p class="copy">${esc(accounts[id].reply)}</p>
        ${state.thanked ? '<div class="hint">' + icon('circle-check') + ' You let ' + p.first + ' know this helped.</div>' : action('thank', 'This helped me', 'sparkles')}
        <small class="center">Anonymous feedback · Visible only to the author</small>`,
      ]
    case 'reply':
      return reply()
    case 'confirmRemove':
      return [
        'Remove your story?',
        `<p>You’ll leave the mentor list. Your arrival story and any advice you shared as a mentor will be removed.</p>${action('remove', 'Remove my story', 'x')}${action('back', 'Keep my story', '', 'secondary')}`,
      ]
    case 'path':
      return path()
    case 'ask':
      return ask(p)
    case 'arrival':
      return arrival()
    case 'arrivalDraft':
      return arrival(draft)
    case 'preview':
      return [
        'Your arrival story',
        `<div class="row">${identity(me, circle.job + ' at ' + esc(draft.company))}</div><p class="copy">${esc(draft.story)}</p><p>${state.arrival ? 'Update your story for the community.' : 'Share your name, role and story with this circle and join the mentors.'}</p>${action('publish', state.arrival ? 'Update story' : 'Join as a mentor', 'flag')}<small class="center">Demo only · Stays on this device</small>`,
      ]
    case 'person':
      return [
        id === seekerId && seeker.arrival
          ? 'New mentor'
          : p.alum
            ? 'Available this week'
            : isMentor()
              ? 'Meet a member'
              : 'Meet a peer',
        `
      <div class="row">${identity(id, role(p), 55)}</div>
      ${id === 3 && !isMentor() ? '<div class="hint">' + icon('users') + circle.peerMatch + '</div>' : ''}
      <h3>${id === seekerId && seeker.arrival ? 'Arrival story' : p.topic}</h3><p class="storyText">“${id === seekerId && seeker.arrival ? esc(seeker.arrival.story) : p.story}”</p>
      ${requestButton(p)}${p.alum && id < 9 ? '<h3>Community answer</h3>' + questionCardFor(id) : ''}`,
      ]
    case 'answer': {
      const [title, who, date] = questions[id],
        author = members[who]
      return [
        'Community answer',
        `<div class="row">${identity(who)}${saveButton(n)}</div><h2>${title}</h2><p class="storyText">“${author.story}”</p><p>Answered ${date}, 2026</p>${requestButton(author)}`,
      ]
    }
    case 'updates': {
      const routes = rjNotifications() // journey.js: the Routes section, on top
      if (journeyLocked()) return ['Notifications', routes] // until the seeker joins a community only the agent shows, not the prototype's fictional content
      return [
        'Notifications',
        `${routes}${seeker.progress ? meetingList() || (primaryMentor() ? impactCard() : nextStep()) : ''}${primaryMentor() ? (seeker.requests[mentorId] ? `<button class="row person" data-act="direct">${identity(seekerId, 'Asked a private question')}${icon('chevron-right')}</button>` : mentorCard()) : answerCard() + `<button class="row person" data-act="path">${identity(0, 'Started as ' + circle.job + ' · Dec 10')}${icon('chevron-right')}</button>`}${mentor.reply && !primaryMentor() ? `<button class="question" data-act="shared:0">${circle.question}</button>` : ''}${question(0)}${state.going ? eventCard() : ''}`,
      ]
    }
    case 'event':
      return [
        circle.meetup,
        `
      <p class="row">${icon('calendar-days')} Thu, Dec 17 · 18:30 – 19:30 CET</p>
      <p class="row">${icon('map-pin')} ${circle.place}</p>
      <p>${circle.event}</p>
      ${heading(attendees().length + ' of 6 going', stack(attendees().filter((id) => !career || id !== seekerId || me === seekerId)))}
      ${action('rsvp', state.going ? 'Leave meetup' : 'Reserve my seat', state.going ? 'x' : 'calendar-check', state.going ? 'secondary' : 'primary')}
      <small class="center">Demo reservation · Local to this device</small>`,
      ]
  }
}
function openSheet(route, back = false) {
  if (!sheet.open) historyStack = []
  if (!back) historyStack.push(route)
  const [title, body] = view(route)
  sheet.innerHTML = `<div class="sheetHead">${historyStack.length > 1 ? round('back', 'Back', 'chevron-left') : ''}<h2 id="sheetTitle">${title}</h2>${round('close', 'Close', 'x')}</div><div class="sheetBody">${body}</div>`
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  sheet.querySelector('[data-act=close]').focus({ preventScroll: true })
}
sheet.addEventListener('click', (e) => {
  if (e.target !== sheet) return
  const box = sheet.getBoundingClientRect()
  if (
    e.clientY < box.top ||
    e.clientY > box.bottom ||
    e.clientX < box.left ||
    e.clientX > box.right
  )
    sheet.close()
})
root.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-act]')
  if (!button) return
  const route = button.dataset.act
  const [act, id] = route.split(':')
  if (groupAction(act, id) || messageAction(act, id) || followUpAction(act) || routesAction(act, id))
    return
  switch (act) {
    case 'switch':
      if (+id === selected) {
        sheet.close()
        break
      }
      selectAccount(+id)
      draft = undefined
      toast.textContent = ''
      go('Home')
      persist()
      break
    case 'close':
      sheet.close()
      break
    case 'back':
      historyStack.pop()
      openSheet(historyStack.at(-1), true)
      break
    case 'page':
      go(id)
      break
    case 'filter':
      filter = id
      render()
      break
    case 'updates':
      state.read = true
      persist()
      openSheet(route)
      rjMarkRead() // journey.js: the Routes notifications the sheet shows count as read
      break
    case 'save': {
      const on = state.saved.includes(id)
      state.saved = on ? state.saved.filter((x) => x !== id) : [id, ...state.saved]
      persist()
      if (sheet.open) button.outerHTML = saveButton(id)
      else notify(on ? 'Removed from Saved' : 'Added to Saved')
      break
    }
    case 'cancel':
      if (+id === mentorId) delete mentor.directAnswer
      delete state.requests[id]
      sheet.close()
      persist()
      notify('Request removed')
      break
    case 'rsvp':
      state.going = !state.going
      sheet.close()
      persist()
      notify(state.going ? 'Seat reserved in demo' : 'Seat released')
      break
    case 'publish': {
      const firstTime = !state.arrival
      seeker.joined = false
      state.arrival = draft
      mentor.read = false
      persist()
      go('Home')
      if (firstTime) openSheet('reply')
      else notify('Arrival story updated')
      break
    }
    case 'remove':
      state.arrival = null
      state.reply = null
      mentor.thanked = false
      sheet.close()
      persist()
      notify('Story removed')
      break
    default:
      openSheet(route)
  }
})
sheet.addEventListener('input', (e) => {
  e.target.setCustomValidity('')
  if (e.target.name === 'note') unsent[selected + ':note'] = e.target.value
  if (e.target.form?.id === 'request')
    unsent[selected + ':' + e.target.form.dataset.id] = e.target.value
})
sheet.addEventListener('submit', (e) => {
  e.preventDefault()
  const form = e.target
  const data = Object.fromEntries(new FormData(form))
  for (const name in data) {
    if (!data[name].trim()) {
      form.elements[name].setCustomValidity('Please add some text.')
      form.reportValidity()
      return
    }
  }
  if (groupSubmit(form, data) || followUpSubmit(form.id, data) || routesSubmit(form, data)) return
  if (form.id === 'direct') {
    mentor.directAnswer = data.answer
    seeker.read = false
    sheet.close()
    persist()
    notify('Answer available to ' + members[seekerId].first)
  } else if (form.id === 'advice') {
    state.reply = data.advice
    if (primaryMentor()) seeker.read = false
    else mentor.read = false
    sheet.close()
    persist()
    notify('Answer saved in Community answers')
  } else if (form.id === 'request') {
    if (+form.dataset.id === mentorId && mentor.paused) {
      sheet.close()
      notify('Private questions are paused. Draft kept.')
      return
    }
    delete unsent[selected + ':' + form.dataset.id]
    state.requests[form.dataset.id] = data.body
    if (+form.dataset.id === mentorId) mentor.read = false
    sheet.close()
    persist()
    notify(
      +form.dataset.id === mentorId
        ? 'Question available to ' + members[0].first
        : 'Intro saved to My requests · Demo',
    )
  } else {
    draft = data
    openSheet('preview')
    historyStack.splice(-2, 1, 'arrivalDraft')
  }
})

if (paired) {
  window.addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.type !== 'sync') return
    const { snapshot, code } = e.data
    if (snapshot) for (const i of [0, 1, 2]) worlds[i] = snapshot[i]

    const change = code !== selected
    selectAccount(code)
    if (change) {
      toast.textContent = ''
      go('Home')
    } else {
      if (page === 'Chat' && (otherAccount().sent?.length || 0) > (state.seen || 0)) {
        state.seen = otherAccount().sent.length
        persist()
      } else render()
      if (sheet.open && !sheet.querySelector('form')) {
        const route = historyStack.at(-1)
        if (route === 'group' && mentor.reply) historyStack[historyStack.length - 1] = 'shared:0'
        if (route === 'shared:7' && !seeker.reply) sheet.close()
        else openSheet(historyStack.at(-1), true)
      }
      if (sheet.open && sheet.querySelector('#direct') && !seeker.requests[mentorId]) sheet.close()
      if (page === 'Home' && !sheet.open && inMain()) screenEl.scrollTop = 0
    }
  })
  parent.postMessage({ type: 'ready' }, '*')
}
bindMessages()
bindRoutes()
bindJourney()
render()
