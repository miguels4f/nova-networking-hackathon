const sectorCatalog = [
  [
    'health',
    'Digital Health',
    'sparkles',
    'healthtech healthcare nursing product hospital software digital salud enfermeria',
    'Map a hospital workflow that could work better with software.',
    'From care to health tech',
    'Clinical product specialist',
    'Vera Paz',
    'Care platform',
  ],
  [
    'banking',
    'Retail Banking',
    'briefcase-business',
    'banca finanzas finance bancos banking',
    'Compare customer-facing and risk roles in a retail bank.',
    'Careers in banking',
    'Credit analyst',
    'Luis Mar',
    'Retail bank',
  ],
  [
    'energy',
    'Renewable Energy',
    'flag',
    'solar wind energy renewable climate sostenibilidad renovables energia',
    'Find one skill from your current job that transfers to a solar project.',
    'Working in solar energy',
    'Solar project manager',
    'Elisa Rojo',
    'Solar developer',
  ],
  [
    'biotech',
    'Biotechnology',
    'route',
    'biotech pharma biologics biotecnologia',
    'Compare a lab role with a quality role in biotechnology.',
    'From lab to industry',
    'Quality specialist',
    'Eric Cano',
    'Biotech company',
  ],
]
const roleCatalog = [
  [
    'mechanical',
    'Mechanical Engineers',
    'Mechanical Engineer',
    'route',
    'ingeniero ingenieros mecanico mecanicos ingenieria mecanica mechanical engineering',
    'Show how one design change made a part easier to assemble.',
    'CAD portfolio reviews',
  ],
  [
    'ai',
    'AI Engineers',
    'AI Engineer',
    'sparkles',
    'ingeniero ingenieros ingenieria de ia inteligencia artificial machine learning',
    'Compare a model with a simple baseline. What improved for the user?',
    'First AI projects',
  ],
  [
    'law',
    'Lawyers',
    'Lawyer',
    'briefcase-business',
    'abogado abogados derecho legal law abogacia',
    'Prepare a two-minute explanation of a case for a non-lawyer.',
    'First legal internships',
  ],
]
function addProfessional(source, name, job, company, topic, story) {
  const id = source.members.length
  source.members.push({
    id,
    name,
    first: name.split(' ')[0],
    role: job + ' at ' + company,
    currentRole: job,
    school: source.school,
    alum: true,
    topic,
    story,
  })
  return id
}
const roleRecords = [
  [
    university,
    'Mónica Leal',
    'Mechanical Engineer',
    'Talgo',
    'Design reviews',
    'I showed how I redesigned a bracket after a workshop visit.',
  ],
  [
    university,
    'Andrés Ramos',
    'AI Engineer',
    'Cabify',
    'Model evaluation',
    'I included a failed experiment and the baseline in my portfolio.',
  ],
  [
    university,
    'Alba Ruiz',
    'Lawyer',
    'Garrigues',
    'Legal internships',
    'A short case summary helped me explain my reasoning in the interview.',
  ],
  [
    uc3m,
    'Paula Díaz',
    'AI Engineer',
    'Indra',
    'Data projects',
    'I showed how a small change to my training data reduced errors.',
  ],
  [
    uc3m,
    'Álvaro Vera',
    'Lawyer',
    'Cuatrecasas',
    'Legal writing',
    'I practiced turning a long brief into a one-page recommendation.',
  ],
]
for (const row of roleRecords) addProfessional(...row)
const sectors = sectorCatalog.map(
  ([id, title, symbol, tags, task, meetup, job, name, company], index) => {
    const expert = addProfessional(careerCircle, name, job, company, meetup, task)
    return {
      id,
      title,
      symbol,
      tags,
      task,
      meetup,
      people: [expert, 3, 4],
      day: 18 + index,
      time: '17:00',
      why: job + ' · ' + name,
      detail: task,
    }
  },
)
function alumniFor(job) {
  return members.filter((p) => p.alum && p.school === circle.school && p.currentRole === job)
}
function catalog() {
  if (career) return sectors
  return roleCatalog.flatMap(([id, label, job, symbol, tags, task, meetup], i) => {
    const alumni = alumniFor(job)
    if (!alumni.length || job === circle.job) return []
    return [
      {
        id,
        title: label + ' at ' + circle.school,
        symbol,
        tags,
        task,
        meetup,
        day: 18 + i,
        time: '17:00',
        detail: task,
        people: alumni.map((p) => p.id),
        why:
          alumni.map((p) => p.role.split(' at ')[1]).join(' · ') +
          ' · ' +
          alumni.length +
          ' ' +
          (alumni.length === 1 ? 'alum' : 'alumni'),
      },
    ]
  })
}
const otherId = () => (primaryMentor() ? seekerId : mentorId)
const otherAccount = () => accounts[otherId()]
const homeGroup = () => ({
  id: 'main',
  title: circle.title,
  symbol: career ? 'briefcase-business' : 'graduation-cap',
  tags: circle.tags,
  why: career
    ? 'Clinical trials and research operations'
    : alumniFor(circle.job).length +
      ' alumni · ' +
      alumniFor(circle.job)
        .map((p) => p.role.split(' at ')[1])
        .join(', '),
})
function groups() {
  if (!career) return [...(alumniFor(circle.job).length ? [homeGroup()] : []), ...catalog()]
  return [
    homeGroup(),
    ...catalog(),
    ...(state.created || []),
    ...(otherAccount().created || []).filter((g) => g.invited),
  ]
}
const groupById = (id) => groups().find((g) => g.id === id)
const joined = (g) => g.id === 'main' || g.owner === me || state.memberships?.includes(g.id)
const currentGroup = () => {
  const g = groupById(state.focus)
  return g && joined(g) ? g : homeGroup()
}
const inMain = () => currentGroup().id === 'main'
function participants(g) {
  if (g.id === 'main') return members.filter((p) => p.id < 9).map((p) => p.id)
  return [
    ...(g.people || []),
    ...[seekerId, mentorId].filter((id) => {
      if (
        career &&
        id === seekerId &&
        me !== id &&
        !seeker.listed &&
        !seeker.arrival &&
        g.owner == null
      )
        return false
      return g.owner === id || accounts[id].memberships?.includes(g.id)
    }),
  ]
}
function groupSign(g) {
  return `<span aria-hidden="true" class="sign ${g.symbol}">${icon(g.symbol, 22)}</span>`
}
function groupRow(g) {
  const active = currentGroup().id === g.id
  const label =
    g.owner != null
      ? !joined(g)
        ? 'Invited by ' + members[g.owner].first
        : 'Private · ' + (groupById(g.sector)?.title || circle.title)
      : g.id === 'main'
        ? g.why
        : g.why
  return `<button class="row person groupRow" data-act="${joined(g) ? 'choose' : 'inspect'}:${g.id}">${groupSign(g)}<span class="identity"><strong>${esc(g.title)}</strong><small>${label}</small></span>${active ? '<span class="badge">Active</span>' : icon('chevron-right', 17)}</button>`
}
const norm = (value) =>
  value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
function invitations() {
  return groups().filter(
    (g) => g.invited && g.owner !== me && !joined(g) && !state.dismissed?.includes(g.id),
  )
}
function exploreResults(value) {
  const terms = norm(value)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !['to', 'from', 'in', 'de', 'a', 'en', 'the', 'into', 'para'].includes(w))
  const visible = groups().filter((g) => joined(g) || g.owner == null || invitations().includes(g))
  const includesWord = (g, w) =>
    norm(
      g.title + ' ' + (g.tags || '') + ' ' + (g.sector ? groupById(g.sector)?.title || '' : ''),
    ).includes(w)
  const matches = visible.filter((g) => terms.every((w) => includesWord(g, w)))
  const related = !matches.length
    ? visible.filter((g) => terms.some((w) => w.length >= 3 && includesWord(g, w))).slice(0, 2)
    : []
  const mine = matches.filter(joined)
  const suggested = matches.filter((g) => !joined(g) && g.owner == null)
  if (career) suggested.sort((a, b) => Number(b.id === 'health') - Number(a.id === 'health'))

  const invited = matches.filter((g) => g.owner != null && !joined(g))
  return `${invited.length ? heading('Invitations') + invited.map(groupRow).join('') : ''}
    ${mine.length ? heading('My circles') + mine.map(groupRow).join('') : ''}
    ${suggested.length ? heading(career ? 'Explore sectors' : 'Roles at ' + circle.school) + suggested.map(groupRow).join('') : ''}
    ${!matches.length ? `<div class="noMatch">${icon('search', 28)}<h2>No circle for “${esc(value.trim())}” yet</h2><p>${career ? 'Start a private circle within your sector.' : 'Only jobs held by ' + circle.school + ' alumni appear here. Try another role.'}</p></div>` : ''}
    ${career ? action('newCircle', 'Start a private circle', 'plus', 'secondary') : ''}
    ${related.length ? heading('Related circles') + related.map(groupRow).join('') : ''}`
}
function explorer() {
  return `<div class="searchBox">${icon('search', 19)}<input type="search" aria-label="Find a circle" placeholder="${career ? 'Search professional sectors' : 'Search jobs at ' + circle.school}" maxlength="64" id="findCircle" autocomplete="off"></div>
  <p class="fine">${career ? 'Explore by industry, regardless of university.' : 'Only roles held by ' + circle.school + ' alumni. Demo profiles.'}</p><div id="results">${exploreResults('')}</div>`
}
function groupDetail(g) {
  const invitation = g.owner != null && g.owner !== me
  return [
    invitation ? 'Private invitation' : 'Explore circle',
    `
    ${groupSign(g)}<h2>${esc(g.title)}</h2>
    <p>${invitation ? members[g.owner].first + ' invited you to this private circle.' : g.why}</p>
    <div class="row">${stack(participants(g))}<small>${participants(g).length} ${participants(g).length === 1 ? 'member' : 'members'}</small></div>
    ${!career ? g.people.map((id) => '<div class="row alumniProof">' + identity(id, members[id].role + ' · ' + circle.school) + '</div>').join('') : ''}
    <h3>${invitation ? 'Opening question' : 'This week’s exercise'}</h3>
    <p class="copy">${esc(g.task)}</p>
    ${g.meetup ? '<h3>Next meetup</h3><p>' + g.meetup + ' · Dec ' + g.day + '</p>' : ''}
    ${action('joinCircle:' + g.id, invitation ? 'Accept invitation' : 'Join circle', 'plus')}
    ${invitation ? action('decline:' + g.id, 'Dismiss invitation', '', 'link') : ''}
    <small class="center">You’ll keep your other circles and conversations.</small>`,
  ]
}
function newCircle() {
  const initial = screenEl.querySelector('#findCircle')?.value.trim() || ''
  return [
    'Start a circle',
    `<div class="hint">${icon('lock-keyhole')}<span>Only you can see this until you invite someone. No public listing.</span></div>
    <form id="createCircle"><label>Sector<select name="sector">${[homeGroup(), ...catalog()].map((g) => `<option value="${g.id}" ${g.id === state.focus ? 'selected' : ''}>${g.title}</option>`).join('')}</select></label><label>Focus<input name="title" placeholder="e.g. Moving from nursing to software" maxlength="64" value="${esc(initial)}" required></label>
    <label>What do you want to figure out?<textarea name="task" required maxlength="280" placeholder="What would I need to show to get my first interview?"></textarea></label>
    <button class="primary">Create private circle ${icon('arrow-right', 18)}</button></form>`,
  ]
}
function groupHome(g) {
  const custom = g.owner != null
  const pair = participants(g).includes(otherId())
  const note = state.notes?.[g.id]
  return `${heading(custom ? 'First question' : 'This week', custom ? icon('lock-keyhole', 18) : '')}
    <article class="feature task"><button class="story" data-act="note:${g.id}"><span class="quote">${esc(g.task)}</span><span class="pathLink">${note ? 'Review my notes' : 'Write a private note'} ${icon('notebook-pen', 17)}</span></button></article>
    ${custom && !pair ? `<h3>Start with one person</h3><p>Ask ${members[otherId()].first} to explore this with you. Your notes stay private.</p>${g.invited ? '<div class="hint">' + icon('mail') + ' Invitation sent · Only you have joined so far</div>' : action('invitePreview:' + g.id, 'Invite ' + members[otherId()].first, 'mail', 'secondary')}` : ''}
    ${pair ? action('chatFrom:' + g.id, 'Discuss with ' + members[otherId()].first, 'messages-square', 'secondary') : ''}
    ${heading('In this circle')}
    ${groupPeople(g)}
    ${g.meetup ? heading('Next meetup') + extraEvent(g) : ''}
    ${action('page:Circles', 'Switch circles', 'users', 'secondary')}
    ${g.owner !== me ? action('leavePreview:' + g.id, 'Leave circle', '', 'link') : ''}`
}
function groupPeople(g) {
  return participants(g)
    .map((id) =>
      id === me
        ? person(id)
        : id === otherId()
          ? `<button class="row person" data-act="chatFrom:${g.id}">${identity(id, 'Connected')}${icon('messages-square')}</button>`
          : person(id),
    )
    .join('')
}
function extraEvent(g) {
  return `<button class="panel row" data-act="extraEvent:${g.id}"><span class="date">DEC<b>${g.day}</b></span><span class="identity"><strong>${g.meetup}</strong><small>${state.events?.includes(g.id) ? 'Going · ' : ''}${g.time} CET · Online</small></span>${icon('chevron-right', 18)}</button>`
}
function allMeetups() {
  const extra = catalog()
    .filter(joined)
    .sort((a, b) => a.day - b.day)
  return meetingList() + heading('December 2026') + eventCard() + extra.map(extraEvent).join('')
}
function groupView(type, id) {
  const g = groupById(id)
  switch (type) {
    case 'inspect':
      return groupDetail(g)
    case 'newCircle':
      if (career) return newCircle()
      break
    case 'note':
      return [
        'My private note',
        `<p class="copy">${esc(g.task)}</p><form id="circleNote" data-id="${id}"><label>What’s your next step?<textarea name="text" required maxlength="800" placeholder="I’ll start by…">${esc(state.notes?.[id] || '')}</textarea></label><button class="primary">Save note</button><small class="center">Only visible to you in this demo</small></form>`,
      ]
    case 'invitePreview':
      return [
        'Invite ' + members[otherId()].first,
        `<div class="row">${identity(otherId(), 'Existing connection')}</div><h2>${esc(g.title)}</h2><p class="copy">${esc(g.task)}</p><p>They’ll see your name, circle title and question. They choose whether to join.</p>${action('invite:' + id, 'Send private invitation', 'send')}`,
      ]
    case 'leavePreview':
      return [
        'Leave circle?',
        `<p>Leave ${esc(g.title)}? ${g.owner == null ? 'Any meetup seat will be released.' : 'The invitation will remain in Circles.'} Your private notes will be here if you rejoin.</p>${action('leave:' + id, 'Leave circle', 'x')}`,
      ]
    case 'extraEvent':
      return [
        g.meetup,
        `<p>${esc(g.title)} · Dec ${g.day} · ${g.time} CET</p><p>${g.detail}</p>${action('seat:' + id, state.events?.includes(id) ? 'Leave meetup' : 'Reserve my seat', 'calendar-check')}<small class="center">Local demo · No calendar invite is sent</small>`,
      ]
  }
}
function activate(id) {
  state.focus = id
  go('Home')
  persist()
}
function groupAction(act, id) {
  if (
    ['joinCircle', 'choose', 'invite', 'decline', 'leave', 'seat'].includes(act) &&
    !groupById(id)
  )
    return true
  switch (act) {
    case 'joinCircle':
      state.dismissed = state.dismissed?.filter((k) => k !== id)
      state.memberships = [...new Set([...(state.memberships || []), id])]
      activate(id)
      break
    case 'choose':
      activate(id)
      break
    case 'invite':
      groupById(id).invited = true
      finishExchange('Invitation available in Messages', otherAccount())
      break
    case 'decline':
      state.dismissed = [...(state.dismissed || []), id]
      finishExchange('Invitation dismissed')
      break
    case 'leave':
      state.memberships = state.memberships.filter((k) => k !== id)
      state.events = state.events?.filter((k) => k !== id)
      activate('main')
      break
    case 'seat':
      state.events = state.events?.includes(id)
        ? state.events.filter((k) => k !== id)
        : [...(state.events || []), id]
      finishExchange(state.events.includes(id) ? 'Seat reserved in demo' : 'Seat released')
      break
    default:
      return false
  }
  return true
}
function groupSubmit(form, data) {
  if (form.id === 'createCircle') {
    if (!career || ![homeGroup(), ...catalog()].some((g) => g.id === data.sector)) return true
    const existing = groups().find(
      (g) => norm(g.title) === norm(data.title) && !state.dismissed?.includes(g.id),
    )
    if (existing) {
      if (joined(existing)) activate(existing.id)
      else openSheet('inspect:' + existing.id)
      return true
    }
    const group = {
      id: 'private-' + selected + '-' + Date.now(),
      owner: me,
      sector: data.sector,
      symbol: 'lock-keyhole',
      title: data.title.trim(),
      task: data.task.trim(),
    }
    state.created = [...(state.created || []), group]
    activate(group.id)
    return true
  }
  if (form.id === 'circleNote') {
    state.notes = { ...state.notes, [form.dataset.id]: data.text }
    finishExchange('Private note saved')
    return true
  }
  return false
}
