import { Journal, SharedEntries } from './Journal'
import { JournalLocked, journalLocked } from './intro'
import { seekerLabels } from './MentorSpace'
import { seekerId } from './data'
import type { Phone } from './phone'
import { action, icon, identity, on, type View } from './ui'
import { activity, nextId, save, unreadActivity } from './network'

export function ImpactBell({p}:{p: Phone}) {
  const count = unreadActivity(p).length
  return <button className="round impactBell" aria-label="Activity and impact" data-act="activity" onClick={()=>{
    p.state.viewed = activity(p).map(n=>n.id)
    p.openSheet('activity')
    p.persist()
  }}>{icon('bell',20)}{count>0 && <span className="counter">{count}</span>}</button>
}

export function ImpactBanner({p}:{p:Phone}) {
  const entries = p.circle.journal?.entries
  if (p.primaryMentor() && entries?.length) return (
    <button className="winBanner" {...on(p,'wins')}>
      {icon('notebook-pen',19)}
      <span className="identity"><strong>Updates from {p.members[p.otherId()].first}</strong>
        <small>{entries[0].title || entries[0].note}</small>
      </span>{icon('chevron-right',17)}
    </button>
  )
  const item = unreadActivity(p).find(x => x.route === 'wins')
  if (!item) return null
  return <button className="winBanner" onClick={()=>{
    p.state.viewed = [...(p.state.viewed ?? []),item.id]
    p.openSheet(item.route)
    p.persist()
  }}>{icon('sparkles',19)}<span className="identity"><strong>{item.title}</strong><small>{item.detail}</small></span>{icon('chevron-right',17)}</button>
}

function Milestones({p}:{p:Phone}) {
  const other = p.otherAccount()
  const name = p.members[p.otherId()].first
  return <>
    {(other.milestones ?? []).map(m=><article className="milestone" key={m.id}>
      <div className="row">{identity(p,p.otherId(),'Shared privately with you')}</div>
      <h2>{m.title}</h2><p>“{m.note}”</p>
      {p.state.cheers?.includes(m.id) ? <small className="answerThanks">{icon('check',16)}Congratulations sent</small>
        : <button className="primary" data-act="celebrate" onClick={()=>{
          p.state.cheers = [...(p.state.cheers??[]),m.id]
          p.persist()
        }}>Congratulate {name} {icon('sparkles',18)}</button>}
    </article>)}
    {p.state.milestones?.map(m=><article className="milestone" key={m.id}>
      <small>Shared with {name}</small><h2>{m.title}</h2><p>{m.note}</p>
      {other.cheers?.includes(m.id) && <strong className="answerThanks">{icon('sparkles',18)}{name} celebrated this with you</strong>}
    </article>)}
    {action(p,'win','Share a milestone','flag')}
    {action(p,'thread','Message '+name,'messages-square','secondary')}
  </>
}

function MentorHelpedView({ p }: { p: Phone }) {
  const seeker = p.members[seekerId]
  const s = seekerLabels(seeker.first)
  const entries = p.circle.journal?.entries ?? []
  const peersCount = Object.keys(p.state.contacts ?? {}).length
  const answersCount = Object.keys(p.state.answers ?? {}).length + (p.state.reply ? 1 : 0)

  return (
    <div className="msHelped">
      <div className="msStats">
        <div className="msStat">
          <strong>1</strong>
          <span>{p.circle.school ? 'Student' : 'Mentee'}</span>
        </div>
        <div className="msStat">
          <strong>{peersCount}</strong>
          <span>Peers met</span>
        </div>
        <div className="msStat">
          <strong>{answersCount}</strong>
          <span>Answers</span>
        </div>
      </div>

      <div className="msHelpedCard">
        <div className="row">
          {identity(p, seekerId, `${seeker.role} → ${p.circle.goal}`, 46)}
        </div>
        {entries.length > 0 ? (
          <SharedEntries p={p} />
        ) : (
          <p className="msHelpedEmpty">
            Private updates from {s.lower} will show up here whenever they share what they tried after your call.
          </p>
        )}
        <button
          type="button"
          className="primary"
          data-act="messageMenteeFromProfile"
          onClick={() => {
            p.closeSheet()
            p.activeChat = 'mentor'
            p.chatSlideIn = true
            p.go('Routes')
          }}
        >
          Message {s.lower} {icon('messages-square', 17)}
        </button>
      </div>
    </div>
  )
}

export function impactView(p:Phone,type:string): View | undefined {
  const name = p.members[p.otherId()].first
  if (p.roadmap && ['activity','wins','win'].includes(type)) return ['My journal', journalLocked(p) ? <JournalLocked/> : <Journal p={p}/>]
  if (p.isPersonalizedMentor && ['activity','wins','win'].includes(type)) return ['People I’ve helped', <MentorHelpedView p={p}/>]
  if (p.primaryMentor() && type === 'wins' && p.circle.journal) return ['Updates from ' + name, <SharedEntries p={p}/>]
  if(type==='activity') return ['Your impact', <>
    {p.primaryMentor() && !!p.circle.journal?.entries.length
      ? action(p,'wins','Updates from '+name,'notebook-pen')
      : <div className="impactIntro">{icon('sparkles',22)}<strong>What happened next?</strong>
      <p>Let {name} know how your call helped.</p>
      {action(p,'win','Share a milestone','flag')}
    </div>}
    {activity(p).map(item=><button key={item.id} className="row person" {...on(p,item.route)}>
      <span className="identity"><strong>{item.title}</strong><small>{item.detail}</small></span>{icon('chevron-right',17)}
    </button>)}
    {!!p.state.milestones?.length && action(p,'wins','Your milestones','flag','link')}
  </>]
  if(type==='wins') return ['The difference you made', <Milestones p={p}/>]
  if(type==='win') return ['Share with '+name, <>
    <div className="row">{identity(p,p.otherId(),'Private · Only the two of you')}</div>
    <form id="win" onSubmit={e=>{
      e.preventDefault();e.stopPropagation()
      const data = new FormData(e.currentTarget)
      const note = String(data.get('note')).trim()
      if(!note) return
      p.state.milestones = [{id:nextId(p),title:String(data.get('title')),note},...(p.state.milestones??[])]
      save(p,'Milestone shared with '+name)
    }}>
      <label>What changed?<select name="title">
        {p.circle.personalized
          ? p.circle.outcomes.map((o) => <option key={o}>{o}</option>)
          : p.founders ? <><option>I signed a pilot!</option><option>I launched my company!</option></> : <><option>I got an interview!</option><option>I landed the job!</option></>}
        <option>I tried your advice</option><option>We made a breakthrough</option>
      </select></label>
      <label>What helped?<textarea name="note" maxLength={350} required placeholder="Your advice helped me…" /></label>
      <button type="button" className="link" onClick={e=>{
        const area = e.currentTarget.form!.querySelector('textarea')!
        if (!area.value) area.value = p.primaryMentor() ? 'Our conversation gave me a new way to explain my work. Thank you!' : p.circle.receipt
        area.focus()
      }}>Use a demo example</button>
      <button className="primary">Send privately {icon('send',17)}</button>
    </form>
  </>]
}
