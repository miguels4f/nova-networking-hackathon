import { post } from './api'
import { Fragment, useEffect, useState } from 'react'
import type { Phone } from './phone'
import { action, avatar, icon, identity, on, type View } from './ui'
import { matchContext, matches, save } from './network'

const cvExample = 'I used a handover checklist to flag missing information before the next ICU shift. Would that make sense to a trial team?'
const cvPartner = (p:Phone, id:number) => !p.circle.personalized && p.career && !p.founders && !p.primaryMentor() && id === 3

// Reuse a recommendation across tab changes. Never send private form drafts or chat logs.
type Pick = {pending:Promise<void>; id?:number|null}
const recommendations = new WeakMap<Phone,Map<string,Pick>>()
function useRecommendation(p:Phone,people:ReturnType<typeof matches>,steady=false) {
  const key = JSON.stringify({context:matchContext(p),candidates:people.map(({id,direct})=>{
    const {role,topic,story}=p.members[id]
    return {id,role,topic,story,direct}
  })})
  const wanted = p.live && people.length > 0
  const [,redraw] = useState(0)
  useEffect(()=>{
    if (!wanted) return
    const cache = recommendations.get(p) ?? new Map<string,Pick>()
    recommendations.set(p,cache)
    let active=true
    // A phone of the paired demo learns which profile it shows a moment after it loads.
    // Wait for the situation to settle, so nothing is asked about a profile nobody sees.
    const settle = setTimeout(()=>{
      let pick = cache.get(key)
      if (!pick) {
        const asked:Pick = {pending:post(p,'/api/community/recommend',JSON.parse(key),16000)
          .then(async r=>r.ok ? (await r.json()).id : null)
          .catch(()=>null)
          .then(id=>{asked.id=id})}
        cache.set(key,pick=asked)
      }
      if (!('id' in pick)) pick.pending.then(()=>{if(active) redraw(n=>n+1)})
    },150)
    return ()=>{active=false;clearTimeout(settle)}
  },[p,key,wanted])
  const arrived = wanted ? recommendations.get(p)?.get(key)?.id ?? null : null
  // The card keeps the member it opened on: nobody should see it change while they read it.
  // An answer that arrives later shows the next time the card opens.
  const [opened,open] = useState({key,id:arrived})
  if (opened.key !== key) open({key,id:arrived})
  return steady ? (opened.key === key ? opened.id : arrived) : arrived
}

const availableMatches = (p:Phone) => matches(p).filter(m=>!p.state.skippedMatches?.includes(m.id) && !p.state.contacts?.[m.id])
const reviewingCv = (p:Phone) => cvPartner(p,3) && !p.state.topics?.length && p.state.contacts?.[3]
const candidates = (p:Phone) => reviewingCv(p) ? [] : availableMatches(p).slice(0,12)

// Ask as soon as the situation is known: during the call follow-up, or when the member posts a
// new question. The answer takes about a second, so the card usually opens on it.
export function useEarlyRecommendation(p:Phone) {
  useRecommendation(p,candidates(p))
}

export function WeeklyMatch({p}: {p: Phone}) {
  if (p.isPersonalizedMentor && p.mentor.paused) {
    return (
      <article className="peerPick cvPick">
        <div className="netTitle"><strong>{icon('lock-keyhole', 16)} Peer networking paused</strong></div>
        <h2>Resume helping to meet peers</h2>
        <p>Routes works on give-and-take. Turn helping others back on to unlock introductions with peers at your level.</p>
        <button className="cvAction" {...on(p, 'pause')}>Resume helping {icon('arrow-right', 17)}</button>
      </article>
    )
  }
  const list = matches(p)
  const available = availableMatches(p)
  const direct = available.filter(m=>m.direct)
  const shortlist = direct.length ? direct : available
  const reviewing = reviewingCv(p)
  const recommended = useRecommendation(p,candidates(p),true)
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
    <div className="netTitle"><strong>{icon('users',16)} Suggested connection</strong></div>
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
    <div className="netTitle"><strong>{icon('users',16)} {p.isPersonalizedMentor ? 'Peer at your level' : 'Suggested connection'}</strong></div>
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
  const showStarter = !p.circle.personalized || chat.length === 0
  return <>
    <div className="row">{identity(p,id)}</div>
    <div className="peerLog" role="log">
      <small className="center">{p.circle.personalized ? 'Private chat' : 'Mutual connection · Simulated private chat'}</small>
      {showStarter && (
        <div className="bubble">{cv ? 'Hi Paquita! Want to swap one CV line each? I’m applying for trial roles between shifts too.' : <>{p.members[p.me].first.toLowerCase() === 'you' ? 'Hi!' : `Hi ${p.members[p.me].first}!`} I’d love to chat about “{p.members[id].topic}”. What are you working on?</>}</div>
      )}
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
      <textarea
        aria-label="Message connection"
        maxLength={500}
        rows={1}
        placeholder={'Message '+p.members[id].first}
        value={draft}
        onChange={e=>setDraft(e.target.value)}
        onKeyDown={e=>{
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            e.currentTarget.form?.requestSubmit()
          }
        }}
      />
      <button aria-label="Send to connection" disabled={!draft.trim()}>{icon('send')}</button>
    </form>
  </>
}

function MatchConnect({ p, id }: { p: Phone; id: number }) {
  const m = p.members[id]
  const defaultIntro = p.isPersonalizedMentor
    ? `Hi ${m.first}! Saw you’re also working on ${m.topic.toLowerCase()} — would love to swap notes sometime.`
    : `Hi ${m.first}! I’m also exploring ${p.circle.title} — would love to compare notes on ${m.topic.toLowerCase()}.`
  const [intro, setIntro] = useState(p.circle.personalized ? defaultIntro : '')

  function connectNow() {
    const contacts = p.state.contacts ??= {}
    const text = intro.trim()
    contacts[id] ??= text ? [text] : []
    p.onPeerConnected(id)
    p.persist()
    p.openSheet('peerChat:' + id)
  }

  return (
    <>
      <div className="row">{identity(p, id, m.role, 58)}</div>
      <h3>{m.topic}</h3>
      <p className="copy">“{m.story}”</p>
      {p.state.contacts?.[id] ? action(p, 'peerChat:' + id, 'Message ' + m.first, 'send') : <>
        {p.circle.personalized ? (
          <label>
            Your intro message (editable)
            <textarea
              aria-label={`Intro message to ${m.first}`}
              maxLength={500}
              rows={3}
              placeholder={`Write a quick note to ${m.first}…`}
              value={intro}
              onChange={(e) => setIntro(e.target.value)}
            />
          </label>
        ) : (
          <p className="fine">{m.first} has opted in to meet you in this demo. Accept to share your name and role privately.</p>
        )}
        <button className="primary" data-act="connect" onClick={connectNow}>
          {p.circle.personalized && intro.trim() ? `Send & connect with ${m.first}` : `Connect with ${m.first}`} {icon('send', 17)}
        </button>
        <button className="link netCenter" onClick={() => {
          p.state.skippedMatches = [...(p.state.skippedMatches ?? []), id]
          save(p)
        }}>Show another match</button>
      </>}
    </>
  )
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
  if (p.isPersonalizedMentor && p.mentor.paused) {
    return ['Peer networking is paused', <>
      <p>Routes works on give-and-take. Turn helping others back on to unlock introductions with peers at your level.</p>
      {action(p, 'pause', 'Resume helping & unlock networking', 'arrow-right')}
    </>]
  }
  const m = p.members[id]
  return ['Meet ' + m.first, <MatchConnect p={p} id={id} />]
}
