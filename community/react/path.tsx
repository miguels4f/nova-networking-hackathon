import { RoutesLogo } from './RoutesLogo'
// Right after the call: the private space of two people, and the seeker's debrief that ends
// in one concrete next step. Everything in the debrief is private to the seeker.
import type { ReactNode } from 'react'
import { mentorId } from './data'
import { dbRatings, dbWhen, type DbDraft, type Phone, type Plan } from './phone'
import { action, avatar, icon, identity, on, type View } from './ui'
import { answerCard, mentorTip } from './circle'
import { impactCard, nextStep } from './followup'

export function pathHeader(p: Phone) {
  return (
    <header className="pathHeader">
      <div className="bar">
        <strong><RoutesLogo/> Routes</strong>
        <button className="switcher" {...on(p, p.fixedProfile ? 'profile' : 'switcher')}>
          {avatar(p, p.me, 32)}{p.members[p.me].first}{icon('chevron-right', 14)}
        </button>
      </div>
      <h1>Your call with {p.members[p.otherId()].first}</h1>
    </header>
  )
}

export function privatePath(p: Phone) {
  const guide = p.primaryMentor()
  const { seeker, mentor } = p
  const contact = p.members[p.otherId()].first
  const unread = (p.otherAccount().sent?.length || 0) - (p.state.seen || 0)
  const personal = seeker.requests[mentorId]
  return (
    <div className="privatePath">
      {guide
        ? <>{impactCard(p)}{personal && action(p, 'direct', 'Private question from ' + p.firstName(), 'mail', 'secondary')}</>
        : <>{seeker.progress ? nextStep(p) : debriefCard(p)}{mentorTip(p)}{answerCard(p)}</>}
      {!guide && seeker.progress && seeker.debrief && action(p, 'callNotes', 'My private call notes', 'notebook-pen', 'link')}
      {action(p, 'thread', unread > 0 ? 'Read ' + contact + '’s message' : 'Message ' + contact, 'messages-square', 'secondary')}
      {!p.hasCircle() && action(p, 'showInvitation', 'View invitation · ' + p.circle.title, 'users', 'secondary')}
      {guide && action(p, 'availability', mentor.paused ? 'Messages paused' : 'Message preferences', 'clock', 'link')}
      {p.canPractice() && !p.hasCircle() && !seeker.skipPractice && (
        <aside className="practicePrompt">
          <h2>Want to practice with someone?</h2>
          <p>{p.practiceCopy()}</p>
          {action(p, 'practicePreview', 'See how it works', 'arrow-right', 'link')}
          {action(p, 'skipPractice', 'Not now', '', 'link')}
        </aside>
      )}
      {p.hasCircle() && action(p, 'page:Home', 'Open ' + p.circle.title, 'users', 'link')}
    </div>
  )
}

// Previewing practice partners does not join the circle.
export function practicePreview(p: Phone): View {
  return ['Practice together', <>
    <h2>{p.circle.title}</h2>
    <p>{p.practiceCopy()}</p>
    <div className="hint">{icon('users')}<span>{p.circle.peerMatch}</span></div>
    <h3>What joining means</h3>
    <p>You can ask for a practice partner and read group answers. Nobody gets a message when you join.</p>
    <p>
      {p.career
        ? 'Members will see your name, photo and professional profile in People.'
        : 'Members will see your name, photo and course in the directory.'} Your notes, plan and messages stay private.
    </p>
    {action(p, 'acceptPractice', 'Join the Community', 'users')}
    {action(p, 'skipPractice', 'Keep working on my own', '', 'secondary')}
  </>]
}

const dbSteps = (n: number) => (
  <div className="dbSteps" role="img" aria-label={`Step ${n} of 3`}>
    {[1, 2, 3].map((i) => <span key={i} className={i <= n ? 'on' : ''} />)}
  </div>
)
const dbLater = (p: Phone) => (
  <button type="button" className="link dbLater" {...on(p, 'dbDefer')}>Finish later</button>
)
const dbLock = (text: ReactNode) => (
  <p className="dbPrivate">{icon('lock-keyhole', 15)}<span>{text}</span></p>
)
const dbLink = (p: Phone, act: string, label: string, what: string) => (
  <button type="button" className="link dbEditLink" {...on(p, act)} aria-label={label + ' ' + what}>{label}</button>
)

// The card on the path: the call just ended, notes are waiting, or the plan is saved.
export function debriefCard(p: Phone) {
  if (!p.dbMine()) return null
  const guide = p.guideName()
  const plan = p.seeker.debrief
  if (plan)
    return (
      <article className="dbCard dbPlanCard">
        <span className="row">{identity(p, mentorId, 'Your plan · From your call', 44)}<span className="badge">{plan.when}</span></span>
        <span className="quote">{plan.task}</span>
        <span className="dbCardActions">
          <button className="pathLink" {...on(p, 'step')}>Take the next step {icon('arrow-right', 17)}</button>
          <button className="link" {...on(p, 'dbPlan')}>View plan</button>
        </span>
      </article>
    )
  if (p.seeker.deferred)
    return (
      <button className="panel dbResume" {...on(p, 'dbResume')}>
        <span className="row">{identity(p, mentorId, 'Your call notes are waiting', 44)}{icon('chevron-right', 18)}</span>
        <span className="note">Pick up where you left off. About 2 minutes, and only you see it.</span>
      </button>
    )
  return null
}

function dbReflect(p: Phone): View {
  const d = p.dbDraft()
  const guide = p.members[p.otherId()].first
  const starters = p.reflectionStarters().map(text=>text.trimEnd()+'…')
  return ['After your call', <>
    {p.reflecting ? p.beforeInvitation && <div className="dbSteps" role="img" aria-label="Step 1 of 2"><span className="on"/><span/></div> : dbSteps(1)}
    <div className="row dbWho">{identity(p, p.otherId(), p.beforeInvitation || !p.reflecting ? 'Your call just now' : 'Your private notes', 44)}</div>
    <form id="dbReflect">
      <h3>What’s one thing you want to remember?</h3>
      <div className="dbChips" aria-label="Sentence starters">
        {starters.map((s, i) => <button type="button" key={s} className="dbChip" {...on(p, 'dbStarter:' + i)}>{s}</button>)}
      </div>
      <label className="dbHidden" htmlFor="dbTakeaway">Your takeaway</label>
      <textarea id="dbTakeaway" data-name="takeaway" maxLength={400} placeholder="In my own words…" defaultValue={d.takeaway} />
      <button type="button" className="link dbExample" {...on(p, 'dbExample')}>{icon('notebook-pen', 16)} Use demo example</button>
      <fieldset className="dbRate">
        <legend>How useful was the call? <small>Optional</small></legend>
        <div>
          {dbRatings.map((r) => <label key={r}><input type="radio" name="rating" value={r} defaultChecked={d.rating === r} />{r}</label>)}
        </div>
        <button type="button" className="link dbClearRating" {...on(p, 'dbClearRating')}>Clear rating</button>
      </fieldset>
      {dbLock(`Only you see your notes and rating. ${guide} is never told.`)}
      <button className="primary">{p.reflecting && !p.beforeInvitation ? 'Save notes' : 'Continue'} {icon('arrow-right', 17)}</button>
      {dbLater(p)}
    </form>
  </>]
}

function dbTask(p: Phone): View {
  const d = p.dbDraft()
  return ['Your next step', <>
    {dbSteps(2)}
    <div className="hint">{icon('messages-square', 19)}<span><strong>From your call.</strong> {p.circle.context}</span></div>
    <form id="dbTask">
      <label>One concrete thing you’ll do<textarea name="task" required maxLength={200} className="dbTaskField" defaultValue={d.task} /></label>
      <small className="dbNote">Small and specific works best. Edit it in your own words.</small>
      <fieldset className="dbRate dbWhen">
        <legend>When?</legend>
        <div>
          {dbWhen.map((w) => <label key={w}><input type="radio" name="when" value={w} defaultChecked={d.when === w} />{w}</label>)}
        </div>
      </fieldset>
      <div className="hint">{icon('notebook-pen', 19)}<span>{p.circle.hint}</span></div>
      <button className="primary">Review my plan {icon('arrow-right', 17)}</button>
      {dbLater(p)}
    </form>
  </>]
}

function dbSummary(p: Phone, d: DbDraft | Plan, editable: boolean) {
  return <>
    <div className="dbSummary">
      <div className="dbItem">
        <span className="dbLabel">Next step{editable && dbLink(p, 'dbTask', 'Edit', 'next step')}</span>
        <p className="copy">{d.task}</p><span className="badge">{d.when}</span>
      </div>
      <div className="dbItem">
        <span className="dbLabel">{icon('lock-keyhole', 14)} Takeaway{editable && dbLink(p, 'dbReflect', d.takeaway.trim() ? 'Edit' : 'Add', 'takeaway')}</span>
        {d.takeaway.trim() ? <p className="copy">{d.takeaway}</p> : <p>Nothing added.</p>}
      </div>
      <div className="dbItem">
        <span className="dbLabel">{icon('lock-keyhole', 14)} Your rating{editable && dbLink(p, 'dbReflect', d.rating ? 'Edit' : 'Add', 'rating')}</span>
        <p>{d.rating || 'Skipped'}</p>
      </div>
    </div>
    {dbLock(`${p.fixedProfile ? 'Local demo · Cleared on reload.' : 'Private on this device.'} ${p.guideName()} doesn’t see your takeaway or rating. You decide later if you share an update.`)}
  </>
}

function dbReview(p: Phone): View {
  return ['Review your plan', <>
    {dbSteps(3)}
    <div className="row dbWho">{identity(p, mentorId, 'From your call', 44)}</div>
    {dbSummary(p, p.dbDraft(), true)}
    <button className="primary" {...on(p, 'dbSave')}>{p.seeker.debrief ? 'Save changes' : 'Save my plan'} {icon('check', 17)}</button>
    {dbLater(p)}
  </>]
}

function dbPlan(p: Phone): View {
  const plan = p.seeker.debrief
  if (!plan) return dbReflect(p)
  return ['Your plan', <>
    <div className="row dbWho">{identity(p, mentorId, 'From your call', 44)}</div>
    {dbSummary(p, plan, false)}
    {action(p, 'step', 'Take the next step', 'arrow-right')}
    {action(p, 'dbEdit', 'Edit plan', 'notebook-pen', 'secondary')}
  </>]
}

// The sheet for a debrief route, or nothing so another module can answer.
export function debriefView(p: Phone, type: string): View | undefined {
  if (type === 'callReflection') return dbReflect(p)
  const views: Record<string, (p: Phone) => View> = { dbReflect, dbTask, dbReview, dbPlan }
  if (!views[type]) return
  if (!p.dbMine()) return ['Not available', <p>This page is private to its owner.</p>]
  return views[type](p)
}
