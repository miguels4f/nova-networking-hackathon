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

export function impactView(p:Phone,type:string): View | undefined {
  const name = p.members[p.otherId()].first
  if(type==='activity') return ['Your impact', <>
    <div className="impactIntro">{icon('sparkles',22)}<strong>What happened next?</strong>
      <p>Let {name} know how your call helped.</p>
      {action(p,'win','Share a milestone','flag')}
    </div>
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
