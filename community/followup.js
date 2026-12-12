// The first call is already complete in the demo. Progress is private until shared.
const firstName = () => members[seekerId].first
const guideName = () => members[mentorId].first
const slots = ['Tue, Dec 15 · 18:30', 'Wed, Dec 16 · 13:00']
function nextStep() {
  const note = seeker.progress
  let subtitle = 'Your mentor · Dec 9',
    title = circle.task,
    cta = 'Take the next step',
    badge = '10 min'
  if (note) {
    title = note.milestone
    subtitle = 'You shared an update'
    badge = 'Private'
    cta = 'View update'
  }
  if (mentor.encouragement) {
    title = mentor.encouragement
    subtitle = 'Responded to your update'
    cta = 'See reply'
  }
  if (mentor.slot) {
    title = seeker.confirmed ? circle.follow : guideName() + ' invited you to a second call.'
    subtitle = mentor.slot + ' CET'
    cta = seeker.confirmed ? 'View meeting' : 'Review invite'
    badge = seeker.confirmed ? 'Booked' : '15 min'
  }
  return `<article class="feature task"><button class="story" data-act="step">
    <span class="row">${identity(mentorId, subtitle, 44)}<span class="badge">${badge}</span></span>
    <span class="quote">${esc(title)}</span>
    <span class="pathLink">${cta} ${icon('arrow-right', 17)}</span>
  </button></article>`
}
function stepSheet() {
  if (seeker.progress) return conversation()
  return [
    'Your next step',
    `<div class="row">${identity(mentorId, 'From your call · Dec 9')}</div>
    <h2>${circle.task}</h2><p>${circle.context}</p>
    <div class="hint">${icon('notebook-pen', 19)}<span>${circle.hint}</span></div>
    ${action('progress', 'Share what happened', 'arrow-right')}
    ${action('person:3', 'Practice with ' + members[3].first, 'users', 'secondary')}
    <small class="center">Nothing is shared until you choose to send it.</small>`,
  ]
}
function progressForm() {
  return [
    'Update ' + guideName(),
    `<form id="progress"><h3>What changed after your call?</h3>
    <div class="options">${circle.outcomes.map((item, i) => `<label><input type="radio" name="milestone" value="${item}" ${i === 0 ? 'checked' : ''}>${item}</label>`).join('')}</div>
    <label>A note for ${guideName()}<textarea name="note" maxlength="450" required placeholder="${circle.placeholder}">${esc(unsent[selected + ':note'] || '')}</textarea></label>
    <button type="button" class="link" data-act="example">${icon('notebook-pen', 16)} Use demo example</button>
    <button class="primary">Send privately to ${guideName()} ${icon('send', 17)}</button>
    <small class="center">Only your mentor sees this update · Local demo</small></form>`,
  ]
}
function impactCard() {
  const progress = seeker.progress
  const who = progress ? seekerId : 4
  const text = progress ? progress.note : circle.receipt
  const subtitle = seeker.confirmed
    ? 'Second call confirmed'
    : progress
      ? progress.milestone
      : circle.recipient
  const label = seeker.confirmed
    ? 'View meeting'
    : mentor.encouragement || mentor.slot
      ? 'View exchange'
      : progress
        ? 'Reply to ' + firstName()
        : 'Read the note'
  return `<button data-act="impact" class="letter">
    <span class="row">${identity(who, subtitle, 43)}${icon('mail', 20)}</span>
    <span class="quote">“${esc(text)}”</span>
    <span class="letterLink">${label} ${icon('arrow-right', 17)}</span>
  </button>`
}
function impactSheet() {
  if (seeker.progress) return conversation()
  return [
    'A note just for you',
    `<div class="row">${identity(4, circle.recipient)}</div>
    <p class="copy">“${circle.receipt}”</p>
    <p>Shared privately after your call with ${members[4].first}.</p>
    ${mentor.cheered ? '<div class="hint">' + icon('circle-check') + ' You cheered ' + members[4].first + ' on.</div>' : action('cheer', 'Cheer ' + members[4].first + ' on', 'sparkles')}`,
  ]
}
function conversation() {
  const guide = primaryMentor()
  const note = seeker.progress
  const reply = mentor.encouragement
  const slot = mentor.slot
  let next = ''
  if (slot) {
    next = `<div class="invite"><div class="row">${icon('calendar-check')}<strong>${seeker.confirmed ? 'Second call confirmed' : guide ? 'Invitation sent' : guideName() + ' invites you'}</strong></div>
      <p>${circle.follow}<br>${slot} CET · 15 min</p>
      ${seeker.confirmed ? '<small>Online · Demo reservation</small>' : guide ? '<small>Waiting for ' + firstName() + ' to confirm.</small>' : action('confirmCall', 'Confirm second call', 'check') + action('passCall', 'Not this time', '', 'link')}</div>`
  } else if (guide && !seeker.passed) {
    next = `${!reply ? action('encourage', 'Send encouragement', 'mail', 'secondary') : ''}${action('offer', 'Offer a 15-minute call', 'calendar-days')}`
  } else if (!guide && !reply) {
    next = `<small>Only ${guideName()} can see this update.</small>`
  }
  return [
    seeker.confirmed ? 'Your second call' : 'Private follow-up',
    `
    <div class="row">${identity(seekerId, note.milestone)}</div>
    <p class="copy">${esc(note.note)}</p>
    ${reply ? `<div class="row">${identity(mentorId, 'In reply')}</div><p class="copy">${esc(reply)}</p>` : ''}
    ${next}`,
  ]
}
function meetingList() {
  if (!mentor.slot) return ''
  return (
    heading('One-to-one') +
    `<button class="panel row" data-act="${primaryMentor() ? 'impact' : 'step'}">${identity(primaryMentor() ? seekerId : mentorId, mentor.slot + ' CET')}<span class="badge">${seeker.confirmed ? 'Booked' : 'Invite'}</span></button>`
  )
}
function groupInvite() {
  return `<button class="panel grouped join" data-act="group">
    <span class="row">${stack([3, 4, 6])}<small>${seeker.joined ? 'You and 3 others' : '3 people are asking'}</small>${icon('chevron-right', 18)}</span>
    <strong>${circle.question}</strong>
    <span class="letterLink">${seeker.joined ? 'Following this question' : 'I’m curious too'} ${icon(seeker.joined ? 'check' : 'plus', 17)}</span></button>`
}
function weeklyHighlights() {
  const item = (id, act, title, detail) =>
    `<button class="person row" data-act="${act}">${avatar(id, 41)}<span class="identity"><strong>${title}</strong><small>${detail}</small></span>${icon('chevron-right', 17)}</button>`
  return `<div class="highlights">
    ${mentor.reply ? item(0, 'shared:0', guideName() + ' answered your group', career ? 'What to keep on your CV' : circle.question) : ''}
    ${!seeker.arrival ? item(3, 'person:3', 'Practice with ' + members[3].first, circle.peer) : ''}
    <div class="arrivalRow">${item(0, 'path', guideName() + ' joined ' + circle.employer, circle.route)}${saveButton('path')}</div>
    </div>`
}
function weekly() {
  return [
    'Dec 7 – 13',
    `<p>New in ${circle.title}</p>
    <button class="row person" data-act="path">${identity(0, 'Started as ' + circle.job + ' · Dec 10')}${icon('chevron-right')}</button>
    <h3>Available for questions</h3>${[1, 2].map(person).join('')}
    <h3>Community answers</h3>${mentor.reply ? `<button class="question" data-act="shared:0">${circle.question}</button>` : ''}${question(0)}${question(1)}
    <small class="center">Demo week · Based on fictional member activity</small>`,
  ]
}
function followUpView(type) {
  switch (type) {
    case 'resetPreview':
      return [
        'Restart this demo?',
        `<p>This clears your local activity for all profiles, including notes, bookings, answers and saved stories. The sample conversations will return.</p>${action('resetDemo', 'Restart all profiles', 'route')}${action('back', 'Keep my progress', '', 'secondary')}`,
      ]
    case 'group':
      return [
        'Ask together',
        `<div class="row">${identity(0, 'Your mentor')}</div>
    <h2>${circle.question}</h2><p>${guideName()} can answer once for everyone. Your name stays private. You’ll find the answer in this week’s brief.</p>
    ${action('join', seeker.joined ? 'Unfollow question' : 'Join the question', seeker.joined ? 'x' : 'plus')}`,
      ]
    case 'weekly':
      return weekly()
    case 'step':
      return stepSheet()
    case 'progress':
      return progressForm()
    case 'impact':
      return impactSheet()
    case 'offer':
      return [
        'Offer a second call',
        `<h3>${circle.follow}</h3>
      <p>Choose a time to meet ${firstName()} for 15 minutes online. They’ll confirm if it works.</p>
      <form id="offer"><div class="options">${slots.map((time, i) => `<label><input name="time" type="radio" value="${time}" ${!i ? 'checked' : ''}>${time} CET</label>`).join('')}</div>
      <button class="primary">Send invitation ${icon('calendar-days', 17)}</button><small class="center">Demo only · No calendar invite is sent</small></form>`,
      ]
    case 'encourage':
      return [
        'Encourage ' + firstName(),
        `<form id="encourage"><label>What stood out to you?<textarea name="encouragement" required maxlength="350" placeholder="I’m glad you tried…"></textarea></label><button class="primary">Send privately ${icon('send', 17)}</button></form>`,
      ]
    case 'privacy':
      return [
        'Your privacy',
        `<div class="hint">${icon('lock-keyhole')}<strong>Private career exploration</strong></div>
      <p>Your profile is hidden from the member directory by default. María already knows you from your call. Only she sees the updates you send her.</p>
      <p>New introductions use your first name. Joining a meetup reserves a seat without showing your picture to others.</p>
      ${action('visibility', seeker.listed ? 'Hide me from People' : 'Show my profile in People', 'user-round', 'secondary')}
      <small class="center">Demo visibility only · All profiles share this browser</small>`,
      ]
    case 'availability':
      return [
        'Mentoring preferences',
        `<h3>${mentor.paused ? 'Private questions paused' : 'Open to private questions'}</h3>
      <p>${firstName()} can have one private question open with you. Pausing stops new requests and messages. You can still read past conversations.</p>
      ${action('pause', mentor.paused ? 'Resume questions' : 'Pause new questions', 'clock')}`,
      ]
  }
}
function finishExchange(message, other) {
  if (other) other.read = false
  sheet.close()
  persist()
  notify(message)
}
function followUpAction(act) {
  switch (act) {
    case 'resetDemo':
      worlds[0] = newPair()
      worlds[1] = newPair()
      worlds[2] = newPair()
      for (const key of Object.keys(unsent)) delete unsent[key]
      for (const key of Object.keys(chatDrafts)) delete chatDrafts[key]
      draft = undefined
      selectAccount(seekerId)
      go('Home')
      persist()
      notify('Demo restarted')
      break
    case 'join':
      seeker.joined = !seeker.joined
      finishExchange(seeker.joined ? 'Following this question' : 'Question unfollowed', mentor)
      break
    case 'thank':
      state.thanked = true
      finishExchange('Thanks shared anonymously', primaryMentor() ? seeker : mentor)
      break
    case 'example': {
      const field = sheet.querySelector('[name=note]')
      if (field.value.trim() && field.value !== circle.sample) {
        field.setCustomValidity('Clear your note to use the example.')
        field.reportValidity()
        field.setCustomValidity('')
        field.focus()
        return
      }
      field.value = circle.sample
      field.setCustomValidity('')
      unsent[selected + ':note'] = field.value
      sheet.querySelector('[name=milestone]').checked = true
      break
    }
    case 'visibility':
      seeker.listed = !seeker.listed
      finishExchange(seeker.listed ? 'Visible in People' : 'Hidden from People')
      break
    case 'pause':
      mentor.paused = !mentor.paused
      finishExchange(mentor.paused ? 'Questions paused' : 'Available for questions')
      break
    case 'cheer':
      mentor.cheered = true
      finishExchange('Encouragement sent · Demo')
      break
    case 'confirmCall':
      seeker.confirmed = true
      finishExchange('Second call confirmed', mentor)
      go('Meetups')
      break
    case 'passCall':
      delete mentor.slot
      seeker.passed = true
      finishExchange('Invitation dismissed')
      break
    default:
      return false
  }
  return true
}
function followUpSubmit(id, data) {
  switch (id) {
    case 'progress':
      seeker.progress = data
      delete unsent[selected + ':note']
      finishExchange('Update shared with ' + guideName(), mentor)
      break
    case 'offer':
      mentor.slot = data.time
      finishExchange('Invitation sent to ' + firstName(), seeker)
      break
    case 'encourage':
      mentor.encouragement = data.encouragement
      finishExchange('Note sent to ' + firstName(), seeker)
      break
    default:
      return false
  }
  return true
}
