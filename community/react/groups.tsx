// Other circles a member can explore: roles held by alumni of the same school, or sectors
// for career changers, who can also start a private circle. Ported from communities.js.
import { Fragment } from 'react'
import type { Group } from './data'
import type { Phone } from './phone'
import { action, heading, icon, identity, on, stack, type View } from './ui'
import { eventCard, person } from './circle'
import { meetingList } from './followup'

const groupSign = (g: Group) => (
  <span aria-hidden="true" className={'sign ' + g.symbol}>{icon(g.symbol, 22)}</span>
)

export function groupRow(p: Phone, g: Group) {
  const active = p.currentGroup().id === g.id
  const label =
    g.owner != null
      ? !p.joined(g)
        ? 'Invited by ' + p.members[g.owner].first
        : 'Private · ' + (p.groupById(g.sector)?.title || p.circle.title)
      : g.why
  return (
    <button className="row person groupRow" {...on(p, (p.joined(g) ? 'choose' : 'inspect') + ':' + g.id)}>
      {groupSign(g)}
      <span className="identity"><strong>{g.title}</strong><small>{label}</small></span>
      {active ? <span className="badge">Active</span> : icon('chevron-right', 17)}
    </button>
  )
}
const rows = (p: Phone, list: Group[]) => list.map((g) => <Fragment key={g.id}>{groupRow(p, g)}</Fragment>)

export function explorer(p: Phone) {
  const { matches, related, suggested, mine, invited } = p.explore(p.search)
  return <>
    <div className="searchBox">
      {icon('search', 19)}
      <input
        type="search" id="findCircle" aria-label="Find a circle" maxLength={64} autoComplete="off"
        placeholder={p.career ? 'Search professional sectors' : 'Search jobs at ' + p.circle.school}
        value={p.search}
        onChange={(e) => {
          p.search = e.target.value
          p.render()
        }}
      />
    </div>
    <p className="fine">{p.career ? 'Explore by industry, regardless of university.' : 'Only roles held by ' + p.circle.school + ' alumni. Demo profiles.'}</p>
    <div id="results">
      {invited.length > 0 && <>{heading('Invitations')}{rows(p, invited)}</>}
      {mine.length > 0 && <>{heading('My circles')}{rows(p, mine)}</>}
      {suggested.length > 0 && <>{heading(p.career ? 'Explore sectors' : 'Roles at ' + p.circle.school)}{rows(p, suggested)}</>}
      {!matches.length && (
        <div className="noMatch">
          {icon('search', 28)}
          <h2>No circle for “{p.search.trim()}” yet</h2>
          <p>{p.career ? 'Start a private circle within your sector.' : 'Only jobs held by ' + p.circle.school + ' alumni appear here. Try another role.'}</p>
        </div>
      )}
      {p.career && action(p, 'newCircle', 'Start a private circle', 'plus', 'secondary')}
      {related.length > 0 && <>{heading('Related circles')}{rows(p, related)}</>}
    </div>
  </>
}

function groupDetail(p: Phone, g: Group): View {
  const invitation = g.owner != null && g.owner !== p.me
  const members = p.participants(g)
  return [invitation ? 'Private invitation' : 'Explore circle', <>
    {groupSign(g)}
    <h2>{g.title}</h2>
    <p>{invitation ? p.members[g.owner!].first + ' invited you to this private circle.' : g.why}</p>
    <div className="row">{stack(p, members)}<small>{members.length} {members.length === 1 ? 'member' : 'members'}</small></div>
    {!p.career && (g.people || []).map((id) => (
      <div key={id} className="row alumniProof">{identity(p, id, p.members[id].role + ' · ' + p.circle.school)}</div>
    ))}
    <h3>{invitation ? 'Opening question' : 'This week’s exercise'}</h3>
    <p className="copy">{g.task}</p>
    {g.meetup && <><h3>Next meetup</h3><p>{g.meetup} · Dec {g.day}</p></>}
    {action(p, 'joinCircle:' + g.id, 'Join the Community', 'plus')}
    {invitation && action(p, 'decline:' + g.id, 'Dismiss invitation', '', 'link')}
    <small className="center">You’ll keep your other circles and conversations.</small>
  </>]
}

function newCircle(p: Phone): View {
  const sectors = [p.homeGroup(), ...p.catalog()]
  const focus = sectors.some((g) => g.id === p.state.focus) ? p.state.focus : sectors[0].id
  return ['Start a circle', <>
    <div className="hint">{icon('lock-keyhole')}<span>Only you can see this until you invite someone. No public listing.</span></div>
    <form id="createCircle">
      <label>Sector
        <select name="sector" defaultValue={focus}>
          {sectors.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>
      <label>Focus<input name="title" placeholder="e.g. Moving from nursing to software" maxLength={64} defaultValue={p.search.trim()} required /></label>
      <label>What do you want to figure out?<textarea name="task" required maxLength={280} placeholder="What would I need to show to get my first interview?" /></label>
      <button className="primary">Create private circle {icon('arrow-right', 18)}</button>
    </form>
  </>]
}

export function groupHome(p: Phone, g: Group) {
  const custom = g.owner != null
  const other = p.members[p.otherId()].first
  const pair = p.participants(g).includes(p.otherId())
  const note = p.state.notes?.[g.id]
  return <>
    {heading(custom ? 'First question' : 'This week', custom && icon('lock-keyhole', 18))}
    <article className="feature task">
      <button className="story" {...on(p, 'note:' + g.id)}>
        <span className="quote">{g.task}</span>
        <span className="pathLink">{note ? 'Review my notes' : 'Write a private note'} {icon('notebook-pen', 17)}</span>
      </button>
    </article>
    {custom && !pair && <>
      <h3>Start with one person</h3>
      <p>Ask {other} to explore this with you. Your notes stay private.</p>
      {g.invited
        ? <div className="hint">{icon('mail')} Invitation sent · Only you have joined so far</div>
        : action(p, 'invitePreview:' + g.id, 'Invite ' + other, 'mail', 'secondary')}
    </>}
    {pair && action(p, 'chatFrom:' + g.id, 'Discuss with ' + other, 'messages-square', 'secondary')}
    {heading('In this circle')}
    {groupPeople(p, g)}
    {g.meetup && <>{heading('Next meetup')}{extraEvent(p, g)}</>}
    {action(p, 'page:Circles', 'Switch circles', 'users', 'secondary')}
    {g.owner !== p.me && action(p, 'leavePreview:' + g.id, 'Leave circle', '', 'link')}
  </>
}

export const groupPeople = (p: Phone, g: Group) =>
  p.participants(g).map((id) => (
    <Fragment key={id}>
      {id !== p.me && id === p.otherId()
        ? <button className="row person" {...on(p, 'chatFrom:' + g.id)}>{identity(p, id, 'Connected')}{icon('messages-square')}</button>
        : person(p, id)}
    </Fragment>
  ))

const extraEvent = (p: Phone, g: Group) => (
  <button className="panel row" {...on(p, 'extraEvent:' + g.id)}>
    <span className="date">DEC<b>{g.day}</b></span>
    <span className="identity"><strong>{g.meetup}</strong><small>{p.state.events?.includes(g.id) ? 'Going · ' : ''}{g.time} CET · Online</small></span>
    {icon('chevron-right', 18)}
  </button>
)

export function allMeetups(p: Phone) {
  const extra = p.catalog().filter((g) => p.joined(g)).sort((a, b) => a.day! - b.day!)
  return <>
    {meetingList(p)}
    {heading('December 2026')}
    {eventCard(p)}
    {extra.map((g) => <Fragment key={g.id}>{extraEvent(p, g)}</Fragment>)}
  </>
}

// The sheet for a circle route, or nothing so another module can answer.
export function groupView(p: Phone, type: string, id: string): View | undefined {
  if (type === 'newCircle') return p.career ? newCircle(p) : undefined
  if (!['inspect', 'note', 'invitePreview', 'leavePreview', 'extraEvent'].includes(type)) return
  const g = p.groupById(id)
  if (!g) return
  const other = p.members[p.otherId()].first
  switch (type) {
    case 'inspect':
      return groupDetail(p, g)
    case 'note':
      return ['My private note', <>
        <p className="copy">{g.task}</p>
        <form id="circleNote" data-id={id}>
          <label>What’s your next step?<textarea name="text" required maxLength={800} placeholder="I’ll start by…" defaultValue={p.state.notes?.[id] || ''} /></label>
          <button className="primary">Save note</button>
          <small className="center">Only visible to you in this demo</small>
        </form>
      </>]
    case 'invitePreview':
      return ['Invite ' + other, <>
        <div className="row">{identity(p, p.otherId(), 'Existing connection')}</div>
        <h2>{g.title}</h2>
        <p className="copy">{g.task}</p>
        <p>They’ll see your name, circle title and question. They choose whether to join.</p>
        {action(p, 'invite:' + id, 'Send private invitation', 'send')}
      </>]
    case 'leavePreview':
      return ['Leave circle?', <>
        <p>Leave {g.title}? {g.owner == null ? 'Any meetup seat will be released.' : 'The invitation will remain in Circles.'} Your private notes will be here if you rejoin.</p>
        {action(p, 'leave:' + id, 'Leave circle', 'x')}
      </>]
    case 'extraEvent':
      return [g.meetup ?? '', <>
        <p>{g.title} · Dec {g.day} · {g.time} CET</p>
        <p>{g.detail}</p>
        {action(p, 'seat:' + id, p.state.events?.includes(id) ? 'Leave meetup' : 'Reserve my seat', 'calendar-check')}
        <small className="center">Local demo · No calendar invite is sent</small>
      </>]
  }
}
