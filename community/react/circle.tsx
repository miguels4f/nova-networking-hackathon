import { RoutesLogo } from './RoutesLogo'
// The circle a person may join after their call: this week, people, answers and meetups,
// plus every sheet that opens over the phone. Ported from the classic prototype's app.js.
import { Fragment } from 'react'
import { Lock } from 'lucide-react'
import { journalLocked } from './intro'
import comillas from '../assets/comillas.svg'
import { careerCircle, mentorId, mentorPeers, seekerId, university, type Circle, type Member } from './data'
import type { Phone } from './phone'
import { action, avatar, heading, icon, identity, on, role, round, saveButton, stack, type View } from './ui'
import { debriefView, practicePreview, privatePath } from './path'
import { followUpView, impactCard, meetingList, nextStep } from './followup'
import { SharedQuestion, answerSheet, groupedQuestions } from './SharedQuestion'
import { Community } from './Community'
import { exchangeView } from './Exchange'
import { impactView, ImpactBell } from './Impact'
import { questionView } from './Questions'
import { groupView } from './groups'
import { roadmapNodeView } from './RoadmapView'
import { mentorNodeView } from './MentorSpace'

function switcher(p: Phone): View {
  const rows = (group: Circle, index: number) => <>
    <h3 className="groupTitle">{group.title}</h3>
    {[seekerId, mentorId].map((id) => {
      const code = index * 10 + id
      const m = group.members[id]
      const account = p.worlds[index][id]
      const title = p.communityRole(id, index)
      const detail = account.arrival ? group.job + ' at ' + account.arrival.company : m.role
      return (
        <button key={code} className="row person account" {...on(p, 'switch:' + code)} aria-pressed={p.selected === code}>
          {avatar(p, id, 44, index === 1, group)}
          <span className="identity"><strong>{m.name}</strong><small>{detail}</small><span className="memberRole">{title}</span></span>
          {icon(code === p.selected ? 'circle-check' : 'chevron-right')}
        </button>
      )
    })}
  </>
  return ['Switch profile', <>
    {rows(university, 0)}{rows(careerCircle, 1)}
    {action(p, 'profile', 'My profile', 'user-round', 'secondary')}
    <small className="center">Demo · Fictional activity on this device</small>
    {action(p, 'resetPreview', 'Restart this demo', 'route', 'link reset')}
  </>]
}

function brand(p: Phone) {
  if (!p.career) return <img className="brand" alt="Comillas Universidad Pontificia" src={comillas} />
  return (
    <strong className="wordmark"><RoutesLogo/> Routes</strong>
  )
}

export function header(p: Phone) {
  const page = p.shown
  const group = p.currentGroup()
  const main = p.inMain()
  const total = p.participants(group).length
  const me = p.members[p.me]
  return (
    <header className={page === 'Home' ? (main ? 'campus postCall' : 'groupHero') : ''}>
      <div className="bar">
        {brand(p)}
        {!p.roadmap && !p.isPersonalizedMentor && <>
          <ImpactBell p={p} />
          <button className="switcher" {...on(p, p.fixedProfile ? 'profile' : 'switcher')} aria-label={`${p.fixedProfile ? 'My profile' : 'Switch profile'}, ${me.first}, ${p.accountLabel()}`}>
            {avatar(p, p.me, 32)}{p.accountLabel()}{!p.fixedProfile && icon('chevron-right', 15)}
          </button>
        </>}
      </div>
      {page === 'Home'
        ? <>
            <h1>{group.title}</h1>
            {main && p.career && !p.roadmap && !p.isPersonalizedMentor && <span className="memberRole myRole">{me.first} · {p.communityRole(p.me)}</span>}
            <button className="memberlink" {...on(p, 'page:People')}>
              {stack(p, main ? [3, 4, 1] : p.participants(group).slice(0, 3))} {total} {total === 1 ? 'member' : 'members'} {icon('chevron-right', 15)}
            </button>
          </>
        : <>
            <h1>{page}</h1>
            {(page === 'People' || page === 'Saved') && action(p, 'page:Home', group.title, 'arrow-right', 'link')}
          </>}
    </header>
  )
}

const feature = (p: Phone) => (
  <article className="feature">
    <button {...on(p, 'path')} className="story">
      <span className="row">{identity(p, 0)}<span className="badge">Just landed</span></span>
      <span className="quote">“{p.circle.storyQuote}”</span>
      <span className="pathLink">See {p.members[0].first}’s path {icon('arrow-right', 17)}</span>
    </button>
    {saveButton(p, 'path')}
  </article>
)

function memberDetails(p: Phone, m: Member) {
  return <>{role(p, m)}<span className="memberRole">{p.communityRole(m.id)}</span></>
}

export function person(p: Phone, id: number) {
  const m = p.members[id]
  return (
    <button className="row person" {...on(p, id === p.me ? 'profile' : id === 0 ? 'path' : 'person:' + id)}>
      {identity(p, id, p.inMain() ? memberDetails(p, m) : role(p, m))}
      {id !== p.me && <span className="topic">{m.topic}</span>}{icon('chevron-right', 17)}
    </button>
  )
}
const people = (p: Phone, ids: number[]) => ids.map((id) => <Fragment key={id}>{person(p, id)}</Fragment>)

export function question(p: Phone, i: number) {
  const entry = p.questions[i]
  if (!entry) return null
  const [title, id, date] = entry
  const author = p.members[id]
  if (!author) return null
  return (
    <button className="question" {...on(p, 'answer:' + i)}>
      <strong>{title}</strong>
      <span className="row">{avatar(p, id, 24)}{author.name} · {date}{icon('chevron-right', 16)}</span>
    </button>
  )
}
const questionIndexFor = (p: Phone, id: number) => p.questions.findIndex((q) => q[1] === id)
const questionCardFor = (p: Phone, id: number) => {
  const idx = questionIndexFor(p, id)
  return idx >= 0 ? question(p, idx) : null
}

export function answerCard(p: Phone) {
  if (!p.seeker.requests[mentorId] || !p.mentor.directAnswer) return null
  return (
    <button className="panel inbox" {...on(p, 'ask:0')}>
      <span className="row">{identity(p, 0, 'Answered your question')}{icon('chevron-right')}</span>
      <span className="note">{p.mentor.directAnswer}</span>
    </button>
  )
}

function direct(p: Phone): View {
  const { seeker, mentor } = p
  return ['Private question', <>
    <div className="row">{identity(p, seekerId)}</div>
    <p className="copy">{seeker.requests[mentorId]}</p>
    <form id="direct">
      <label>Your answer<textarea name="answer" required maxLength={500} placeholder="One thing that helped me…" defaultValue={mentor.directAnswer || ''} /></label>
      <button className="primary">{mentor.directAnswer ? 'Update answer' : 'Reply to ' + p.firstName()} {icon('send', 17)}</button>
      <small className="center">Private · Only visible to {p.firstName()} and {p.guideName()} in this demo</small>
    </form>
  </>]
}

export function mentorTip(p: Phone) {
  if (!p.mentor.followup || p.seeker.progress || p.primaryMentor()) return null
  return (
    <button className="panel inbox" {...on(p, 'step')}>
      <span className="row">{identity(p, mentorId, 'Sent you a follow-up')}{icon('chevron-right')}</span>
      <span className="note">{p.mentor.followup}</span>
    </button>
  )
}

const landed = (p: Phone) =>
  p.circle.personalized ? 'I landed the role' : p.circle.landedLabel || (p.founders ? 'I started a company' : p.career ? 'I landed a CRA role' : 'I landed an FDE role')

export function home(p: Phone) {
  if (p.shown === 'Path' || !p.hasCircle()) return privatePath(p)
  return <Community p={p}/>
}

export function peoplePage(p: Phone) {
  const { seeker, filter } = p
  const isCampus = !!p.circle.school || !p.career
  const shown = p.members
    .filter((m) => p.visibleMember(m.id))
    .filter((m) => filter === 'All' || ['Alumni', 'In the field'].includes(filter) === (m.alum || !!(m.id === seekerId && seeker.arrival)))
  return <>
    <div className="filters">
      {['All', isCampus ? 'Alumni' : 'In the field', isCampus ? 'Students' : 'Exploring'].map((f) => (
        <button key={f} {...on(p, 'filter:' + f)} aria-pressed={filter === f}>{f}</button>
      ))}
    </div>
    {people(p, shown.map((m) => m.id))}
  </>
}

export function eventCard(p: Phone) {
  return (
    <button className="panel" {...on(p, 'event')}>
      <span className="row">
        <span className="date">DEC<b>17</b></span>
        <span className="identity"><strong>{p.circle.meetup}</strong><small>Thu, 18:30 · {p.career && !p.circle.school ? 'Online' : 'Madrid'}</small></span>
        {icon('chevron-right', 18)}
      </span>
      <span className="note row">{stack(p, shownAttendees(p))}{p.seatLabel()}</span>
    </button>
  )
}
// A career changer's seat never shows their picture to others.
const shownAttendees = (p: Phone) => p.attendees().filter((id) => !p.career || (id !== seekerId && id !== mentorId) || p.me === id)

export function saved(p: Phone) {
  if (p.state.saved.length)
    return p.state.saved.map((id) => <Fragment key={id}>{id === 'path' ? feature(p) : question(p, Number(id))}</Fragment>)
  return (
    <div className="empty">
      {icon('bookmark', 34)}
      <h2>Save a path or answer</h2>
      <p>Tap the bookmark on {p.members[0].first}’s story or a community answer to keep it here.</p>
      {action(p, 'page:Home', 'Go to this week')}
    </div>
  )
}

function requestButton(p: Phone, m: Member) {
  const { seeker, mentor, state } = p
  if (p.state.contacts?.[m.id]) return action(p,'peerChat:'+m.id,'Message '+m.first,'send')
  if (m.id === p.me) return action(p, 'profile', 'My profile', 'user-round')
  if (p.isPersonalizedMentor && p.mentor.paused && m.id !== seekerId) {
    return action(p, 'mentorNode:locked', 'Peer networking paused · Unlock', 'lock-keyhole', 'secondary')
  }
  if (p.primaryMentor() && m.id === seekerId && seeker.requests[mentorId]) return action(p, 'direct', 'View private question', 'mail')
  if (m.id === mentorId && mentor.paused && !seeker.requests[mentorId]) return <p>Private questions are paused this week.</p>
  if (p.primaryMentor() && m.id === seekerId) {
    if (p.isPersonalizedMentor) {
      return action(p, 'mentorNode:mentee', `Open ${m.first}’s journal & chat`, 'messages-square')
    }
    return seeker.progress ? action(p, 'impact', 'View follow-up', 'mail') : <p>You’ve already met.</p>
  }
  if (p.circle.personalized && m.id !== p.otherId() && p.visibleMember(m.id)) {
    return action(p, 'match:' + m.id, 'Meet ' + m.first, 'sparkles')
  }
  const asked = state.requests[m.id]
  return action(p, 'ask:' + m.id,
    asked ? 'View my request' : m.alum ? 'Ask ' + m.first + ' a question' : 'Meet ' + m.first,
    asked ? 'check' : 'message-circle-plus')
}

function profile(p: Phone): View {
  const { seeker, state, circle } = p
  const guide = p.primaryMentor()
  const notes = p.roadmap || p.isPersonalizedMentor ? null : !guide && seeker.debrief
    ? action(p, 'callNotes', 'My private call notes', 'notebook-pen', 'secondary')
    : state.reflection && action(p, 'callReflection', state.reflection.deferred ? 'Finish my call notes' : 'My private call notes', 'notebook-pen', 'secondary')
  if (p.shown === 'Path' || !p.hasCircle())
    return ['My profile', <>
      <div className="row">{identity(p, p.me)}</div>
      {guide && circle.mentorHighlights && (
        <div className="mentorCardSummary">
          {circle.mentorHighlights.path && <p><strong>Your move:</strong> {circle.mentorHighlights.path}</p>}
          {!!circle.mentorHighlights.helpsWith.length && <p><strong>You help with:</strong> {circle.mentorHighlights.helpsWith.join(' · ')}</p>}
        </div>
      )}
      {notes}
      {p.canPractice() && !p.hasCircle() && action(p, 'practicePreview', 'Explore practice partners', 'users', 'secondary')}
      {guide && action(p, 'availability', 'Message preferences', 'clock', 'secondary')}
      <small className="center">{circle.personalized ? 'Built from your Routes interview & call' : 'Local demo · Fictional profiles'}</small>
    </>]
  const story = guide ? p.members[mentorId].story : state.arrival?.story
  const requests = Object.keys(state.requests)
  return [p.roadmap || p.isPersonalizedMentor ? 'My profile' : 'My community', <>
    <div className="row">{identity(p, p.me, memberDetails(p, p.members[p.me]), 54)}</div>
    {p.roadmap && !story && <div className="profileGoal"><strong>My goal</strong><p>{circle.goal}</p></div>}
    {p.isPersonalizedMentor && (
      <div className={'msToggleCard' + (p.mentor.paused ? ' isPaused' : '')}>
        <div>
          <strong>{p.mentor.paused ? 'Helping others · Paused' : 'Helping others · On'}</strong>
          <small>{p.mentor.paused ? 'Peer networking is locked while paused' : 'Open to intro calls · Networking unlocked'}</small>
        </div>
        <button type="button" className="msConnectBtn" data-act="pause" onClick={() => p.act('pause')}>
          {p.mentor.paused ? 'Resume' : 'Pause'}
        </button>
      </div>
    )}
    {p.roadmap
      ? journalLocked(p)
        ? <button type="button" className="secondary journalRowLocked" disabled><Lock size={17} aria-hidden="true" /> My journal <small>opens with your first mentor</small></button>
        : action(p,'activity','My journal','notebook-pen','secondary')
      : p.isPersonalizedMentor
        ? action(p,'activity','People I’ve helped','users','secondary')
        : action(p,'activity','My impact','bell','secondary')}
    {!p.roadmap && !story && <p>My goal · {circle.goal}</p>}
    {guide && circle.mentorHighlights && (
      <div className="mentorCardSummary">
        {circle.mentorHighlights.path && <p><strong>Your move:</strong> {circle.mentorHighlights.path}</p>}
        {!!circle.mentorHighlights.turningPoints.length && <p><strong>What made it work:</strong> {circle.mentorHighlights.turningPoints.join(' · ')}</p>}
        {!!circle.mentorHighlights.helpsWith.length && <p><strong>You help with:</strong> {circle.mentorHighlights.helpsWith.join(' · ')}</p>}
        {circle.mentorHighlights.adviceStyle && <p><strong>How you help:</strong> {circle.mentorHighlights.adviceStyle}</p>}
      </div>
    )}
    {story
      ? <>
          <h3>{p.isPersonalizedMentor ? 'My background' : 'My arrival story'}</h3><p className="copy">{story}</p>
          {guide
            ? action(p, 'path', 'View my path', 'route', 'secondary')
            : <>{action(p, 'arrival', 'Edit story', 'notebook-pen', 'secondary')}{action(p, 'confirmRemove', 'Remove story', 'x', 'link')}</>}
        </>
      : action(p, 'arrival', landed(p), 'flag', 'secondary')}
    {guide && !p.isPersonalizedMentor
      ? action(p, 'availability', 'Message preferences', 'clock', 'secondary')
      : null}
    {notes}
    {!!state.saved.length && action(p, 'page:Saved', 'Saved paths and answers', 'bookmark', 'secondary')}
    {!!requests.length && heading('My requests')}
    {requests.map((id) => (
          <button key={id} className="row person" {...on(p, 'ask:' + id)}>{identity(p, +id, 'View request')}{icon('chevron-right')}</button>
        ))}
    <p className="fine">{circle.personalized ? 'Built from your Routes call' : 'Demo · Fictional members and activity.'}</p>
  </>]
}

function path(p: Phone): View {
  const guide = p.members[0]
  const stageBadge = p.circle.school
    ? 'Your stage'
    : p.circle.personalized
      ? 'Starting point'
      : p.founders
        ? 'Also building'
        : p.career
          ? 'Also from nursing'
          : 'Your stage'
  return [guide.first + '’s path', <>
    <div className="row">{identity(p, 0, memberDetails(p, guide), 52)}{saveButton(p, 'path')}</div>
    <div className="timeline">
      {p.circle.timeline.map(([date, step], i) => (
        <div key={date}>
          <small>{date}</small><strong>{step}</strong>
          {!p.isMentor() && !p.primaryMentor() && i === 0 && <span className="badge">{stageBadge}</span>}
        </div>
      ))}
    </div>
    <h3>What made the difference?</h3><p className="storyText">“{guide.story}”</p>
    {p.primaryMentor() ? action(p, 'page:Home', 'Back to my community', 'house') : requestButton(p, guide)}
  </>]
}

function ask(p: Phone, m: Member): View {
  if (p.isPersonalizedMentor && p.mentor.paused && m.id !== seekerId) {
    return mentorNodeView(p, 'locked')!
  }
  const { state, mentor, circle } = p
  const asked = state.requests[m.id]
  const toMentor = m.id === mentorId
  return [asked ? 'My request' : m.alum ? 'Ask ' + m.first : 'Meet ' + m.first, <>
    <div className="row">{identity(p, m.id)}</div>
    {asked
      ? <>
          <p className="copy">{asked}</p>
          {toMentor && mentor.directAnswer
            ? <><h3>{p.guideName()}’s private answer</h3><p className="copy">{mentor.directAnswer}</p></>
            : <p className="fine">Saved in this demo. No message was sent.</p>}
          {action(p, 'cancel:' + m.id, 'Remove request', 'x', 'secondary')}
        </>
      : <form id="request" data-id={m.id}>
          <label>
            {m.alum ? 'Your question' : 'What would you like to work on together?'}
            <textarea maxLength={400} name="body" placeholder={m.alum ? 'What did you…' : 'I’d love to practice…'} required defaultValue={p.unsent[p.selected + ':' + m.id] || ''} />
          </label>
          <p className="fine">
            {toMentor
              ? 'Your follow-up goes directly to ' + p.guideName() + '.'
              : `Routes introduces you ${p.career && !circle.school ? 'by your first name only' : 'as a ' + circle.school + ' ' + (p.isMentor() || p.primaryMentor() ? 'alum' : 'student')} and shares your exact words privately. You only hear back if ${m.first} accepts.`}
          </p>
          <button className="primary">{toMentor ? 'Ask privately' : 'Request intro'} {icon('send', 17)}</button>
          <small className="center">Demo only · No email will be sent</small>
        </form>}
    {!asked && m.alum && m.id !== 0 && m.id < 9 && questionIndexFor(p, m.id) >= 0 && <><h3>Already answered by {m.first}</h3>{questionCardFor(p, m.id)}</>}
  </>]
}

function arrival(p: Phone, value = p.state.arrival): View {
  return ['I landed the role', <>
    <p>What would have helped you a year ago? Leave one tip for the next {p.career && !p.circle.school ? 'career changer' : p.circle.school + ' student'}.</p>
    <form id="arrival">
      <label>Company<input required name="company" maxLength={50} defaultValue={value?.company || ''} placeholder="Where did you start?" /></label>
      <label>What worked for you?<textarea required name="story" maxLength={500} placeholder="The moment things changed was…" defaultValue={value?.story || ''} /></label>
      <button className="primary">Preview my story {icon('arrow-right', 17)}</button>
    </form>
  </>]
}

// What the bottom sheet shows for a route such as 'step', 'person:3' or 'answer:1'.
export function view(p: Phone, route: string): View {
  const [type, n] = route.split(':')
  const id = Number(n)
  const m = p.members[id]
  const { seeker, mentor, state, circle } = p
  const guide = p.primaryMentor()
  if (type === 'practicePreview') return p.canPractice() && !p.hasCircle() ? practicePreview(p) : profile(p)
  if (!p.hasCircle() && ['weekly', 'person', 'group', 'path', 'arrival', 'reply', 'event', 'inspect', 'newCircle'].includes(type)) return profile(p)
  if (!p.hasCircle() && type === 'updates') return ['Your follow-up', privatePath(p)]
  if (p.hasCircle()) {
    const network = exchangeView(p,type,id) || impactView(p,type) || questionView(p,type,n)
    if (network) return network
  }
  const extra = debriefView(p, type) || groupView(p, type, n) || followUpView(p, type)
  if (extra) return extra
  switch (type) {
    case 'switcher':
      return switcher(p)
    case 'direct':
      return direct(p)
    case 'callNotes':
      if (guide || !seeker.debrief) return profile(p)
      return ['Private call notes', <>
        <div className="hint">{icon('lock-keyhole', 18)} Only you can see these notes in your profile.</div>
        <h3>What I learned</h3><p className="copy">{seeker.debrief.takeaway || 'No note added.'}</p>
        <h3>My next step</h3><p className="copy">{seeker.debrief.task}</p>
      </>]
    case 'shared':
      return ['Community answer', <>
        <div className="row">{identity(p, id)}</div>
        <h2>{circle.question}</h2>
        <p className="copy">{p.accounts[id].reply}</p>
        {state.thanked
          ? <div className="hint">{icon('circle-check')} You let {m.first} know this helped.</div>
          : action(p, 'thank', 'This helped me', 'sparkles')}
        <small className="center">Anonymous feedback · Visible only to the author</small>
      </>]
    case 'roadmap':
      return roadmapNodeView(p, n) || ['Roadmap', <p>Step not found.</p>]
    case 'mentorNode':
      return mentorNodeView(p, n) || ['Network', <p>Not found.</p>]
    case 'groupedQuestions':
      return groupedQuestions(p)
    case 'reply':
      return answerSheet(p)
    case 'confirmRemove':
      return ['Remove your story?', <>
        <p>{p.career ? 'Your story will be removed. You’ll stay in the circle.' : 'Your story and your community answer will be removed.'}</p>
        {action(p, 'remove', 'Remove my story', 'x')}
        {action(p, 'back', 'Keep my story', '', 'secondary')}
      </>]
    case 'path':
      return path(p)
    case 'ask':
      return ask(p, m)
    case 'arrival':
      return arrival(p)
    case 'arrivalDraft':
      return arrival(p, p.draft)
    case 'preview': {
      const draft = p.draft ?? { company: '', story: '' }
      return ['Your arrival story', <>
        <div className="row">{identity(p, p.me, circle.job + ' at ' + draft.company)}</div>
        <p className="copy">{draft.story}</p>
        {!p.career && !state.arrival && <h3>Want to help others follow your path and connect with {mentorPeers(circle)}?</h3>}
        <p>{state.arrival ? 'Update your story for the community.' : 'Share your story with your name and role on your member profile.'}</p>
        {action(p, 'publish', state.arrival ? 'Update story' : 'Share story', 'flag')}
        <small className="center">Demo only · Stays on this device</small>
      </>]
    }
    case 'person': {
      const arrived = id === seekerId && seeker.arrival
      return [p.career ? 'Meet a member' : arrived ? 'Career update' : m.alum ? 'Available this week' : p.isMentor() ? 'Meet a member' : 'Meet a peer', <>
        <div className="row">{identity(p, id, memberDetails(p, m), 55)}</div>
        {id === 3 && !p.primaryMentor() && !p.isMentor() && <div className="hint">{icon('users')}{circle.peerMatch}</div>}
        <h3>{arrived ? 'Arrival story' : m.topic}</h3>
        <p className="storyText">“{arrived ? arrived.story : m.story}”</p>
        {id !== p.me && id !== p.otherId() && p.visibleMember(id) && !state.contacts?.[id]
          ? action(p,'match:'+id,'Meet ' + m.first,'sparkles')
          : requestButton(p, m)}
        {m.alum && id !== 0 && id < 9 && questionIndexFor(p, id) >= 0 && <><h3>Community answer</h3>{questionCardFor(p, id)}</>}
      </>]
    }
    case 'answer': {
      const entry = p.questions[id]
      if (!entry) return ['Community answer', <p>This answer is unavailable.</p>]
      const [title, who, date] = entry
      const author = p.members[who]
      if (!author) return ['Community answer', <p>This answer is unavailable.</p>]
      return ['Community answer', <>
        <div className="row">{identity(p, who)}{saveButton(p, n)}</div>
        <h2>{title}</h2>
        <p className="storyText">“{author.story}”</p>
        <p>Answered {date}</p>
        {requestButton(p, author)}
      </>]
    }
    case 'updates':
      if (p.career) return ['Notifications', <>
        {p.otherAccount().reply && <button className="question" {...on(p, 'shared:' + p.otherId())}>{circle.question}</button>}
        {question(p, 0)}
        {eventCard(p)}
      </>]
      return ['Notifications', <>
        {seeker.progress ? meetingList(p) || (guide ? impactCard(p) : nextStep(p)) : mentorTip(p)}
        {guide
          ? seeker.requests[mentorId]
            ? <button className="row person" {...on(p, 'direct')}>{identity(p, seekerId, 'Asked a private question')}{icon('chevron-right')}</button>
            : <SharedQuestion p={p} />
          : <>
              {answerCard(p)}
              <button className="row person" {...on(p, 'path')}>{identity(p, 0, 'Started as ' + circle.job + ' this week')}{icon('chevron-right')}</button>
            </>}
        {mentor.reply && !guide && <button className="question" {...on(p, 'shared:0')}>{circle.question}</button>}
        {question(p, 0)}
        {state.going && eventCard(p)}
      </>]
    case 'event':
      return [circle.meetup, <>
        <p className="row">{icon('calendar-days')} Thu, Dec 17 · 18:30 – 19:30 CET</p>
        <p className="row">{icon('map-pin')} {circle.place}</p>
        <p>{circle.event}</p>
        {heading(p.attendees().length + ' of 6 going', stack(p, shownAttendees(p)))}
        {action(p, 'rsvp', state.going ? 'Leave meetup' : 'Reserve my seat', state.going ? 'x' : 'calendar-check', state.going ? 'secondary' : 'primary')}
        <small className="center">Demo reservation · Local to this device</small>
      </>]
    default:
      return profile(p)
  }
}
