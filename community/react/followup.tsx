// After the first call. The seeker keeps a private plan and chooses what to share: progress
// or a blocker. The mentor keeps private feedback, can send one follow-up note, replies and
// offers a second call. A second call is booked only when both have confirmed the same time.
import { Fragment, useState, type ReactNode } from 'react'
import { mentorId, seekerId } from './data'
import { blockers, callRatings, slots, type Phone, type Stage, type Update } from './phone'
import { action, avatar, heading, icon, identity, on, radios, saveButton, stack, type View } from './ui'
import { mentorTip, person, question } from './circle'

const pausedHint = (p: Phone) =>
  p.mentor.paused && !p.primaryMentor() && (
    <div className="hint fuPaused">
      {icon('clock', 19)}
      <span>{p.guideName()} has paused new messages for now. Write your draft here. It stays on this phone until {p.guideName()} is back.</span>
    </div>
  )
// Remembers what the moment looked like when the form opened, to spot changes from the other phone.
function Frozen({ name, value }: { name: string; value: string }) {
  const [initial] = useState(value)
  return <input type="hidden" name={name} value={initial} />
}

// The seeker's card on the path once a plan exists: it always names the next thing to do.
export function nextStep(p: Phone) {
  const { seeker, mentor } = p
  const stage = p.callStage()
  const note = seeker.progress
  let subtitle = 'From your call'
  let title = p.myTask()
  let cta = 'Take the next step'
  let badge = seeker.debrief?.when || '10 min'
  if (mentor.followup && !note) {
    subtitle = p.guideName() + ' sent a follow-up'
    cta = 'Read it'
  }
  if (note) {
    title = note.milestone
    subtitle = note.kind === 'stuck' ? 'You asked for a hand' : 'You shared an update'
    badge = 'Private'
    cta = 'View update'
  }
  if (note && mentor.encouragement) {
    title = mentor.encouragement
    subtitle = 'Replied to your ' + (note.kind === 'stuck' ? 'question' : 'update')
    cta = 'See reply'
  }
  if (stage === 'declined') {
    subtitle = 'No second call booked'
    cta = 'Suggest a time'
  }
  if (stage === 'requested') {
    title = 'You asked to meet on ' + seeker.proposed
    subtitle = 'Waiting for ' + p.guideName() + ' to confirm'
    cta = 'View request'
    badge = 'Requested'
  }
  if (stage === 'held') {
    title = p.guideName() + ' invited you to a second call.'
    subtitle = mentor.slot + ' CET · Held for you'
    cta = 'Review invite'
    badge = 'Confirm'
  }
  if (stage === 'completed') {
    title = 'You both confirmed you met.'
    subtitle = 'Second call completed'
    cta = 'Review follow-up'
    badge = 'Completed'
  }
  if (stage === 'booked') {
    title = p.circle.follow
    subtitle = mentor.slot + ' CET · 15 min'
    cta = 'View call'
    badge = 'Booked'
  }
  return (
    <article className={`feature task fuStage ${stage}`}>
      <button className="story" {...on(p, 'step')}>
        <span className="row">{identity(p, mentorId, subtitle, 44)}<span className="badge">{badge}</span></span>
        <span className="quote">{title}</span>
        <span className="pathLink">{cta} {icon('arrow-right', 17)}</span>
      </button>
    </article>
  )
}

function stepSheet(p: Phone): View {
  if (p.primaryMentor()) return impactSheet(p)
  const { seeker, mentor, circle } = p
  if (seeker.progress) return conversation(p)
  const plan = seeker.debrief
  return ['Your next step', <>
    <div className="row">{identity(p, mentorId, plan ? 'Your plan · ' + plan.when : 'From your call')}</div>
    <h2>{p.myTask()}</h2>
    {plan?.takeaway
      ? <div className="fuPrivate"><small>{icon('lock-keyhole', 14)} Your takeaway · Only you</small><p className="copy">{plan.takeaway}</p></div>
      : <p>{circle.context}</p>}
    {mentor.followup && followNote(p)}
    <div className="hint">{icon('notebook-pen', 19)}<span>{circle.hint}</span></div>
    {pausedHint(p)}
    {action(p, 'progress', 'Share how it went', 'arrow-right')}
    {action(p, 'stuck', 'I’m stuck', 'message-circle-plus', 'secondary')}
    {p.hasCircle()
      ? action(p, 'person:3', 'Practice with ' + p.members[3].first, 'users', 'link')
      : p.canPractice() && !seeker.skipPractice && action(p, 'practicePreview', 'Explore practice partners', 'users', 'link')}
    <small className="center">Nothing reaches {p.guideName()} until you send it. Your plan and takeaway stay private.</small>
  </>]
}

const followNote = (p: Phone) => (
  <div className="fuNote">
    <div className="row">{identity(p, mentorId, p.primaryMentor() ? 'You sent a follow-up' : 'Sent you a follow-up')}</div>
    <p className="copy">{p.mentor.followup}</p>
  </div>
)

function progressForm(p: Phone, kind: 'progress' | 'stuck'): View {
  if (p.primaryMentor()) return impactSheet(p)
  const stuck = kind === 'stuck'
  const draft = p.unsentOf(kind)
  const guide = p.guideName()
  const paused = p.mentor.paused
  return [stuck ? 'Ask ' + guide + ' for a hand' : 'Update ' + guide, <>
    {pausedHint(p)}
    <form id={kind}>
      <h3>{stuck ? 'What’s getting in the way?' : 'What changed after your call?'}</h3>
      {radios('milestone', stuck ? blockers : p.circle.outcomes, draft.milestone)}
      <label>
        {stuck ? 'What happened?' : 'A note for ' + guide}
        <textarea name="note" maxLength={450} required placeholder={stuck ? 'I tried… but…' : p.circle.placeholder} defaultValue={draft.note || ''} />
      </label>
      {!stuck && <button type="button" className="link" {...on(p, 'example')}>{icon('notebook-pen', 16)} Use demo example</button>}
      <button className="primary">{paused ? 'Keep as draft' : 'Send privately to ' + guide} {icon(paused ? 'clock' : 'send', 17)}</button>
      <small className="center">Only {guide} sees this. Your plan and takeaway stay private.</small>
    </form>
  </>]
}

// The mentor's card on the path: what the seeker shared and what the mentor can do about it.
export function impactCard(p: Phone) {
  const { seeker, mentor } = p
  const stage = p.callStage()
  const note = seeker.progress
  if (!note && stage === 'ended')
    return (
      <button {...on(p, 'impact')} className="letter fuCall">
        <span className="row">{identity(p, seekerId, 'Your call just ended', 43)}{icon('calendar-check', 20)}</span>
        <small className="fuLabel">You suggested</small>
        <span className="quote">“{p.circle.task}”</span>
        <span className="letterLink">
          {!mentor.feedback ? 'How did it go?' : mentor.followup ? 'View your follow-up' : 'Send a follow-up'} {icon('arrow-right', 17)}
        </span>
      </button>
    )
  const subtitles: Partial<Record<Stage, string>> = {
    completed: 'Second call completed',
    booked: 'Second call booked · ' + mentor.slot,
    held: 'Invitation held · ' + mentor.slot,
    requested: 'Asked to meet ' + seeker.proposed,
    declined: 'That time didn’t work',
    replied: 'You replied',
    stuck: 'Needs a hand · ' + note?.milestone,
    shared: note?.milestone,
  }
  const labels: Partial<Record<Stage, string>> = {
    completed: 'Review follow-up',
    booked: 'View meeting',
    held: 'View invitation',
    declined: 'Offer another time',
    replied: 'Offer a second call',
  }
  const label =
    stage === 'requested'
      ? 'Confirm the time'
      : note && p.unanswered()
        ? note.kind === 'stuck' ? 'Help ' + p.firstName() : 'Reply to ' + p.firstName()
        : labels[stage]
  return (
    <button {...on(p, 'impact')} className={`letter fuStage ${stage}`}>
      <span className="row">{identity(p, seekerId, subtitles[stage], 43)}{icon('mail', 20)}</span>
      <span className="quote">“{note?.note || ''}”</span>
      <span className="letterLink">{label} {icon('arrow-right', 17)}</span>
    </button>
  )
}

function impactSheet(p: Phone): View {
  if (!p.primaryMentor()) return stepSheet(p)
  const { seeker, mentor } = p
  if (seeker.progress) return conversation(p)
  const fb = mentor.feedback
  return ['After your call', <>
    <div className="row">{identity(p, seekerId, 'Your call just ended')}</div>
    <div className="fuRecap"><small>You suggested</small><p className="copy">{p.circle.task}</p></div>
    <p>{p.firstName()} decides whether to share how it goes. You’ll only see what they send.</p>
    <h3>Private feedback <small>Optional</small></h3>
    {fb
      ? <>
          <div className="fuPrivate">
            <small>{icon('lock-keyhole', 14)} Only you</small>
            <p><strong>{fb.rating || 'No rating'}</strong>{fb.note && <><br />{fb.note}</>}</p>
          </div>
          {action(p, 'mentorFeedback', 'Edit feedback', '', 'link')}
        </>
      : action(p, 'mentorFeedback', 'Add private feedback', 'lock-keyhole', 'secondary')}
    <h3>Follow up <small>Optional</small></h3>
    {mentor.followup
      ? followNote(p)
      : <><p>Share the link, example or contact you mentioned.</p>{action(p, 'mentorNote', 'Send a resource or tip', 'send', 'secondary')}</>}
  </>]
}

function feedbackForm(p: Phone): View {
  if (!p.primaryMentor()) return stepSheet(p)
  const draft = { ...p.mentor.feedback, ...p.unsentOf('mentorFeedback') }
  return ['Private feedback',
    <form id="mentorFeedback">
      <h3>How was your call with {p.firstName()}?</h3>
      {radios('rating', callRatings, draft.rating || callRatings[0])}
      <label>
        A note for yourself <small>Optional</small>
        <textarea data-name="note" maxLength={300} placeholder="What to remember for next time…" defaultValue={draft.note || ''} />
      </label>
      <button className="primary">Save privately {icon('lock-keyhole', 17)}</button>
      <small className="center">{p.firstName()} never sees this. Saved only in this demo.</small>
    </form>]
}

function noteForm(p: Phone): View {
  if (!p.primaryMentor()) return stepSheet(p)
  return ['Follow up with ' + p.firstName(),
    <form id="mentorNote">
      <label>
        Something useful from your call
        <textarea name="note" required maxLength={350} placeholder="Here’s the example I mentioned…" defaultValue={p.unsentOf('mentorNote').note || ''} />
      </label>
      <button className="primary">Send to {p.firstName()} {icon('send', 17)}</button>
      <small className="center">Private to you and {p.firstName()} · Demo</small>
    </form>]
}

const updateBlock = (p: Phone, update: Update, reply?: string | null) => (
  <div className={'fuUpdate ' + (update.kind === 'stuck' ? 'stuck' : '')}>
    <div className="row">{identity(p, seekerId, (update.kind === 'stuck' ? 'Asked for a hand · ' : '') + update.milestone)}</div>
    <p className="copy">{update.note}</p>
    {reply && <><div className="row">{identity(p, mentorId, 'In reply')}</div><p className="copy">{reply}</p></>}
  </div>
)

// The second call, from the first offer to both people confirming they met.
function callBox(p: Phone) {
  const { mentor, seeker, state } = p
  const stage = p.callStage()
  const mine = p.primaryMentor()
  const box = (title: string, body: ReactNode, actions?: ReactNode) => (
    <div className={`invite fuSlot ${stage}`}>
      <div className="row">{icon('calendar-check')}<strong>{title}</strong></div>
      {body}{actions}
    </div>
  )
  const when = (slot?: string) => <p>{p.circle.follow}<br />{slot} CET · 15 min · Online</p>
  const day = (slot?: string) => slot?.split(' · ')[0]
  const move = mine
    ? action(p, 'offer', 'Change time', '', 'link')
    : action(p, 'suggestTime', 'Ask for another time', '', 'link')
  switch (stage) {
    case 'completed':
      return box('Second call completed', <>{when(mentor.slot)}<small>You both confirmed you met.</small></>)
    case 'booked':
      return box('Second call booked', <>{when(mentor.slot)}<small>You both confirmed · Demo reservation</small></>, <>
        {state.attended === mentor.slot
          ? <><p>You marked this call as completed. Waiting for the other person.</p>{action(p, 'undoAttendance', 'Undo', '', 'link')}</>
          : <button className="primary" {...on(p, 'attend', mentor.slot)} data-slot={mentor.slot}>We met · Confirm attendance</button>}
        {move}
      </>)
    case 'held':
      return mine
        ? box('Invitation held', <>{when(mentor.slot)}<small>Waiting for {p.firstName()} to confirm. It’s booked once they do.</small></>, move)
        : box(p.guideName() + ' invites you', <>{when(mentor.slot)}<small>Held for you. It’s booked once you confirm.</small></>, <>
            <button className="primary" {...on(p, 'confirmCall', mentor.slot)} data-slot={mentor.slot}>Confirm {day(mentor.slot)} {icon('check', 17)}</button>
            {action(p, 'suggestTime', 'Suggest another time', 'calendar-days', 'secondary')}
            <button className="link" {...on(p, 'passCall', mentor.slot)} data-slot={mentor.slot}>Not this time</button>
          </>)
    case 'requested':
      return mine
        ? box(p.firstName() + ' asked for another time', <>{when(seeker.proposed)}<small>Nothing is booked until you confirm.</small></>, <>
            <button className="primary" {...on(p, 'acceptTime', seeker.proposed)} data-slot={seeker.proposed}>Confirm {day(seeker.proposed)} {icon('check', 17)}</button>
            {action(p, 'offer', 'Offer another time', '', 'link')}
          </>)
        : box('Time requested', <>{when(seeker.proposed)}<small>Waiting for {p.guideName()} to confirm. Nothing is booked yet.</small></>,
            action(p, 'suggestTime', 'Change request', '', 'link'))
    case 'declined':
      return mine
        ? box('That time didn’t work', <p>{p.firstName()} passed on the last time you offered.</p>,
            action(p, 'offer', 'Offer another time', 'calendar-days'))
        : box('No second call yet', <p>You passed on the last time. {p.guideName()} can offer another, or you can suggest one.</p>,
            action(p, 'suggestTime', 'Suggest a time', 'calendar-days', 'secondary'))
  }
  return mine ? action(p, 'offer', 'Offer a 15-minute call', 'calendar-days', p.unanswered() ? 'secondary' : 'primary') : null
}

function conversation(p: Phone): View {
  const { seeker, mentor } = p
  const mine = p.primaryMentor()
  const note = seeker.progress!
  const stage = p.callStage()
  return [stage === 'booked' ? 'Your second call' : stage === 'held' ? 'Second call invitation' : 'Private follow-up', <>
    {mentor.followup && followNote(p)}
    {(seeker.earlier || []).map((u) => <Fragment key={u.at}>{updateBlock(p, u, u.reply)}</Fragment>)}
    {updateBlock(p, note, mentor.encouragement)}
    {pausedHint(p)}
    {mine && p.unanswered() && action(p, 'encourage', note.kind === 'stuck' ? 'Suggest a way forward' : 'Reply to ' + p.firstName(), 'mail')}
    {callBox(p)}
    {!mine && mentor.encouragement && action(p, 'progress', 'Share a new update', 'plus', 'link')}
    <small className="center">Only {mine ? 'you and ' + p.firstName() : 'you and ' + p.guideName()} can see this.</small>
  </>]
}

function timeForm(p: Phone, id: 'offer' | 'suggestTime'): View {
  const mine = id === 'offer'
  if (mine !== p.primaryMentor()) return mine ? stepSheet(p) : impactSheet(p)
  const { mentor, seeker } = p
  const current = mentor.slot || seeker.proposed
  const options = slots.filter((time) => time !== current)
  const draft = p.unsentOf(id).time
  return [mine ? (mentor.slot ? 'Change the time' : 'Offer a second call') : 'Suggest a time', <>
    {pausedHint(p)}
    <h3>{p.circle.follow}</h3>
    <p>
      {mine
        ? `Pick a time to meet ${p.firstName()} for 15 minutes online. It’s held until they confirm.`
        : `Pick a time that works for you. ${p.guideName()} confirms before anything is booked.`}
    </p>
    <form id={id}>
      {radios('time', options, draft && options.includes(draft) ? draft : options[0])}
      <Frozen name="v" value={p.callSig()} />
      <button className="primary">{mine ? 'Send invitation' : mentor.paused ? 'Keep as draft' : 'Ask ' + p.guideName()} {icon('calendar-days', 17)}</button>
      <small className="center">Demo only · No calendar invite is sent</small>
    </form>
  </>]
}

export function meetingList(p: Phone) {
  const { mentor, seeker } = p
  const stage = p.callStage()
  if (stage !== 'held' && stage !== 'booked' && stage !== 'requested' && stage !== 'completed') return null
  const mine = p.primaryMentor()
  const note = {
    completed: 'Both attended',
    booked: 'Both confirmed',
    held: mine ? 'Waiting for ' + p.firstName() : 'Confirm to book',
    requested: mine ? p.firstName() + ' asked for this time' : 'Waiting for ' + p.guideName(),
  }[stage]
  const badge = { completed: 'Completed', booked: 'Booked', held: 'Held', requested: 'Requested' }[stage]
  return <>
    {heading('One-to-one')}
    <button className={`panel row fuSlotRow ${stage}`} {...on(p, mine ? 'impact' : 'step')}>
      {identity(p, mine ? seekerId : mentorId, (mentor.slot || seeker.proposed) + ' CET · ' + note)}
      <span className={`badge ${stage}`}>{badge}</span>
    </button>
  </>
}

export const groupInvite = (p: Phone) => (
  <button className="panel grouped join" {...on(p, 'group')}>
    <span className="row">{stack(p, [3, 4, 6])}<small>{p.seeker.joined ? 'You and 3 others' : '3 people are asking'}</small>{icon('chevron-right', 18)}</span>
    <strong>{p.circle.question}</strong>
    <span className="letterLink">{p.seeker.joined ? 'Following this question' : 'I’m curious too'} {icon(p.seeker.joined ? 'check' : 'plus', 17)}</span>
  </button>
)

export function weeklyHighlights(p: Phone) {
  const { circle, mentor, seeker } = p
  const item = (id: number, act: string, title: string, detail: string) => (
    <button className="person row" {...on(p, act)}>
      {avatar(p, id, 41)}<span className="identity"><strong>{title}</strong><small>{detail}</small></span>{icon('chevron-right', 17)}
    </button>
  )
  return (
    <div className="highlights">
      {mentor.reply && item(0, 'shared:0', p.guideName() + ' answered your group', p.career && !p.founders ? 'What to keep on your CV' : circle.question)}
      {!seeker.arrival && item(3, 'person:3', 'Practice with ' + p.members[3].first, circle.peer)}
      {mentor.inCircle && <div className="arrivalRow">{item(0, 'path', p.guideName() + ' joined ' + circle.employer, circle.route)}{saveButton(p, 'path')}</div>}
    </div>
  )
}

function weekly(p: Phone): View {
  const { circle, mentor } = p
  return ['Your weekly brief', <>
    <p>New in {circle.title}</p>
      {mentor.inCircle && <button className="row person" {...on(p, 'path')}>{identity(p, 0, 'Started as ' + circle.job + ' · Dec 10')}{icon('chevron-right')}</button>}
    <h3>Available for questions</h3>{person(p, 1)}{person(p, 2)}
    <h3>Community answers</h3>
    {mentor.reply && <button className="question" {...on(p, 'shared:0')}>{circle.question}</button>}
    {question(p, 0)}{question(p, 1)}
    <small className="center">Demo week · Based on fictional member activity</small>
  </>]
}

// The sheet for a follow-up route, or nothing so another module can answer.
export function followUpView(p: Phone, type: string): View | undefined {
  const { circle, mentor, seeker } = p
  switch (type) {
    case 'resetPreview':
      return ['Restart this demo?', <>
        <p>This clears your local activity for all profiles, including notes, bookings, answers and saved stories. The sample conversations will return.</p>
        {action(p, 'resetDemo', 'Restart all profiles', 'route')}
        {action(p, 'back', 'Keep my progress', '', 'secondary')}
      </>]
    case 'group':
      return ['Q/A', <>
        <div className="row">{identity(p, 0, 'Comillas alumni')}</div>
        <h2>{circle.question}</h2>
        <p>{p.guideName()} can answer once for everyone. Your name stays private. You’ll find the answer in this week’s brief.</p>
        {action(p, 'join', seeker.joined ? 'Unfollow question' : 'Join the question', seeker.joined ? 'x' : 'plus')}
      </>]
    case 'weekly': {
      const [title, content] = weekly(p)
      if (p.primaryMentor()) return [title, content]
      const progress = seeker.progress ? meetingList(p) || nextStep(p) : mentorTip(p)
      const notes = seeker.debrief && action(p, 'callNotes', 'Review my private notes', 'notebook-pen', 'link')
      const arrival = seeker.arrival && (
        <button className="row person" {...on(p, 'profile')}>
          {identity(p, seekerId, 'Now at ' + seeker.arrival.company)}{icon('chevron-right')}
        </button>
      )
      return [title, <>{(progress || notes || arrival) && <><h3>My path</h3>{progress}{notes}{arrival}</>}{content}</>]
    }
    case 'step':
      return stepSheet(p)
    case 'progress':
    case 'stuck':
      return progressForm(p, type)
    case 'impact':
      return impactSheet(p)
    case 'mentorFeedback':
      return feedbackForm(p)
    case 'mentorNote':
      return noteForm(p)
    case 'offer':
    case 'suggestTime':
      return timeForm(p, type)
    case 'encourage': {
      if (!p.primaryMentor() || !seeker.progress) return impactSheet(p)
      const stuck = seeker.progress.kind === 'stuck'
      return [stuck ? 'Help ' + p.firstName() + ' get unstuck' : 'Reply to ' + p.firstName(), <>
        {updateBlock(p, seeker.progress)}
        <form id="encourage">
          <label>
            {stuck ? 'One thing to try next' : 'What stood out to you?'}
            <textarea name="encouragement" required maxLength={350} placeholder={stuck ? 'Try starting with…' : 'I’m glad you tried…'} defaultValue={p.unsentOf('encourage').encouragement || ''} />
          </label>
          <Frozen name="about" value={String(seeker.progress.at)} />
          <button className="primary">Send privately {icon('send', 17)}</button>
        </form>
      </>]
    }
    case 'availability':
      if (p.isPersonalizedMentor) {
        return ['Helping others', <>
          <h3>{mentor.paused ? 'Helping others is paused' : 'You’re open to helping others'}</h3>
          <p>
            Routes works on give-and-take. Pausing stops new intro requests from people exploring your field — and locks your peer networking until you resume.
          </p>
          <p style={{ color: 'var(--grey)', fontSize: 13.5 }}>
            Your past call and private journal updates stay available either way.
          </p>
          {action(p, 'pause', mentor.paused ? 'Resume helping & unlock networking' : 'Pause helping others', mentor.paused ? 'arrow-right' : 'clock')}
        </>]
      }
      return ['Message preferences', <>
        <h3>{mentor.paused ? 'New messages paused' : 'Open to private questions'}</h3>
        <p>Pausing stops new questions, updates and time requests from {p.firstName()}. You can still read past conversations, and a call you’ve both confirmed stays booked.</p>
        {action(p, 'pause', mentor.paused ? 'Resume messages' : 'Pause new messages', 'clock')}
      </>]
  }
}
