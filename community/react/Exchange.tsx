import { connectedDemo, post } from './api'
import { Fragment, useEffect, useState } from 'react'
import type { Phone } from './phone'
import { action, avatar, icon, identity, on, type View } from './ui'
import { matchContext, matches, save } from './network'

const cvExample = 'I used a handover checklist to flag missing information before the next ICU shift. Would that make sense to a trial team?'
const cvPartner = (p:Phone, id:number) => p.career && !p.founders && !p.primaryMentor() && id === 3

// Reuse a recommendation across tab changes. Never send private form drafts or chat logs.
const recommendations = new WeakMap<Phone,Map<string,Promise<number | null>>>()
function useRecommendation(p:Phone,people:ReturnType<typeof matches>) {
  const key = JSON.stringify({context:matchContext(p),candidates:people.map(({id,direct})=>{
    const {role,topic,story}=p.members[id]
    return {id,role,topic,story,direct}
  })})
  const [suggestion,setSuggestion] = useState<{key:string;id:number|null}>()
  useEffect(()=>{
    if (!connectedDemo(p) || !people.length) return
    const cache = recommendations.get(p) ?? new Map<string,Promise<number|null>>()
    recommendations.set(p,cache)
    if (!cache.has(key)) {
      cache.set(key,post(p,'/api/community/recommend',JSON.parse(key),16000)
        .then(async r=>r.ok ? (await r.json()).id : null)
        .catch(()=>null))
    }
    let active=true
    cache.get(key)!.then(id=>{if(active) setSuggestion({key,id})})
    return ()=>{active=false}
  },[p,key])
  return suggestion?.key===key ? suggestion.id : null
}

export function WeeklyMatch({p}: {p: Phone}) {
  const list = matches(p)
  const available = list.filter(m=>!p.state.skippedMatches?.includes(m.id) && !p.state.contacts?.[m.id])
  const direct = available.filter(m=>m.direct)
  const shortlist = direct.length ? direct : available
  const reviewing = cvPartner(p,3) && !p.state.topics?.length && p.state.contacts?.[3]
  const recommended = useRecommendation(p,reviewing ? [] : available.slice(0,12))
  const match = available.find(m=>m.id===recommended) ?? shortlist[0]
  if (reviewing) {
    const sent = reviewing.length > 0
    return <article className="peerPick cvPick">
      <div className="netTitle"><strong>{icon('check',16)} Connected with Hugo</strong>
        <button {...on(p,'peerChat:3')}>Open chat {icon('arrow-right',16)}</button></div>
      <h2>{sent ? 'How did the CV review go?' : 'Share one line from your CV'}</h2>
      {sent ? <button className="cvAction" {...on(p,'win')}>Update María privately {icon('arrow-right',16)}</button>
        : <button className="cvAction" {...on(p,'peerChat:3')}>Message Hugo {icon('send',16)}</button>}
    </article>
  }
  if (list.every(m=>p.state.contacts?.[m.id])) return action(p,'page:People','See your connections','users','secondary')
  if (!match) return <button className="networkRow" onClick={() => {p.state.skippedMatches = []; p.persist()}}>
    {icon('users')} Review skipped matches
  </button>
  const {id} = match
  if (cvPartner(p,id)) return <article className="peerPick cvPick">
    <div className="netTitle"><strong>{icon('sparkles',16)} Routes recommends</strong></div>
    <h2>Get a second opinion on your CV</h2>
    <button className="peerBody" {...on(p,'match:'+id)}>
      {avatar(p,id,46)}<span className="identity"><strong>{p.members[id].name}</strong><small>Physiotherapist · Moving into trials</small></span>
    </button>
    <p>You’re both moving from patient care into trials. Hugo is also rewriting his CV and wants to compare one line at a time.</p>
    <button className="cvAction" {...on(p,'match:'+id)}>Meet Hugo {icon('arrow-right',17)}</button>
    <button className="draftWithRoutes" onClick={()=>{
      const chat=p.agentChats[p.selected] ??= {turns:[],draft:'',busy:false}
      if (!chat.draft) chat.draft='Help me write one CV line for a clinical trial role. I use a handover checklist in the ICU to flag missing information.'
      p.go('Routes')
    }}>{icon('sparkles',16)} Draft my CV line with Routes</button>
  </article>
  const member=p.members[id]
  return <article className="peerPick cvPick">
    <div className="netTitle"><strong>{icon('sparkles',16)} Routes recommends</strong></div>
    <h2>{member.topic}</h2>
    <button className="peerBody" {...on(p,'match:'+id)}>
      {avatar(p,id,46)}
      <span className="identity"><strong>{member.name}</strong><small>{member.role}</small></span>
    </button>
    <p>“{member.story}”</p>
    <button className="cvAction" {...on(p,'match:'+id)}>Meet {member.first} {icon('arrow-right',17)}</button>
  </article>
}

function PeerChat({p,id}:{p:Phone;id:number}) {
  const [draft,setDraft] = useState('')
  const cv = cvPartner(p,id)
  const chat = p.state.contacts?.[id]
  if (!chat) return null
  return <>
    <div className="row">{identity(p,id)}</div>
    <div className="peerLog" role="log">
      <small className="center">Mutual connection · Simulated private chat</small>
      <div className="bubble">{cv ? 'Hi Paquita! Want to swap one CV line each? I’m applying for trial roles between shifts too.' : <>Hi {p.members[p.me].first}! I’d love to talk about {p.members[id].topic.toLowerCase()}. What are you working on?</>}</div>
      {chat.map((text,i) => <Fragment key={i}><div className="bubble mine">{text}</div>
        {cv && text === cvExample && <div className="bubble">“Flagged missing information” is the part I’d lead with. It shows you can spot gaps in records. What changed for the next shift?</div>}
      </Fragment>)}
      {cv && !chat.length && !draft && <button className="link" onClick={()=>setDraft(cvExample)}>Try a CV example {icon('arrow-right',16)}</button>}
    </div>
    <form className="composer" onSubmit={e => {
      e.preventDefault(); e.stopPropagation()
      if (!draft.trim()) return
      chat.push(draft.trim())
      setDraft('')
      p.persist()
      const log = e.currentTarget.previousElementSibling!
      requestAnimationFrame(() => {log.scrollTop=log.scrollHeight})
    }}>
      <textarea aria-label="Message connection" maxLength={500} rows={1} placeholder={'Message '+p.members[id].first} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <button aria-label="Send to connection" disabled={!draft.trim()}>{icon('send')}</button>
    </form>
  </>
}

export function Connections({p}:{p:Phone}) {
  return <>{Object.entries(p.state.contacts ?? {}).map(([id,chat]) =>
    <button key={id} className="row person" {...on(p,'peerChat:'+id)}>
      {identity(p,+id,chat.at(-1) || 'New connection · Say hello')}{icon('chevron-right',17)}
    </button>)}</>
}

export function exchangeView(p: Phone, type: string, id: number): View | undefined {
  if (type === 'peerChat' && p.state.contacts?.[id]) return ['Messages', <PeerChat p={p} id={id}/>]
  if (type !== 'match') return
  const m = p.members[id]
  return ['Meet ' + m.first, <>
    <div className="row">{identity(p,id, m.role,58)}</div>
    <h3>{m.topic}</h3>
    <p className="copy">“{m.story}”</p>
    {p.state.contacts?.[id] ? action(p,'peerChat:'+id,'Message '+m.first,'send') : <>
      <p className="fine">{m.first} has opted in to meet you in this demo. Accept to share your name and role privately.</p>
      <button className="primary" data-act="connect" onClick={() => {
        const contacts = p.state.contacts ??= {}
        contacts[id] ??= []
        p.persist()
        p.openSheet('peerChat:'+id)
      }}>Connect with {m.first} {icon('messages-square',17)}</button>
      <button className="link netCenter" onClick={()=>{
        p.state.skippedMatches = [...(p.state.skippedMatches ?? []),id]
        save(p)
      }}>Show another match</button>
    </>}
  </>]
}
