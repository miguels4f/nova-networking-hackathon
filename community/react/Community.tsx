import { useEffect, useState } from 'react'
import { connectedDemo, post } from './api'
import { WeeklyMatch } from './Exchange'
import { ImpactBanner } from './Impact'
import { SeniorTable } from './SeniorTable'
import { TopicList, questionIdeas } from './Questions'
import { QuestionCarousel } from './QuestionCarousel'
import { featured, topics } from './network'
import type { Phone } from './phone'
import { action, icon, on, round } from './ui'
import './network.css'

const joining = new WeakMap<Phone,Promise<void>>()

export function Community({p}:{p:Phone}) {
  useEffect(()=>{
    if (!connectedDemo(p) || p.isPersonalizedMentor || new URLSearchParams(location.search).has('preview') || joining.has(p)) return
    joining.set(p,post(p,'/api/community/join',{name:p.circle.title,displayName:p.members[p.me].first})
      .then(r=>{if (!r.ok) throw new Error('Join failed')})
      .catch(()=>{joining.delete(p);p.notify('You’re viewing the local demo. Couldn’t sync membership.')}))
  },[p])
  const recent = topics(p).sort((a,b)=>b.id.slice(2).localeCompare(a.id.slice(2)))
  const preview = [
    ...recent.map(t=>({title:t.title,route:'topic:'+t.id,
      status:p.state.answers?.[t.id] || p.otherAccount().answers?.[t.id] ? 'Answered' : t.owner===p.me ? 'Your question' : 'New question'})),
    ...p.questions.map(([title],i)=>({title,route:'answer:'+i,status:'Answered'}))
  ]
  return <>
    <ImpactBanner p={p}/>
    {p.isPersonalizedMentor ? (
      <>
        <QuestionCarousel key={p.selected} p={p}/>
        <SeniorTable p={p}/>
      </>
    ) : (
      <>
        <WeeklyMatch p={p}/>
        <QuestionCarousel key={p.selected} p={p}/>
      </>
    )}
    {p.otherAccount().reply && <button className="networkRow impactLink" {...on(p,'win')}>
      {icon('flag',17)}Tell {p.members[p.otherId()].first} what happened next {icon('chevron-right',17)}
    </button>}
    <div className="qaPreview">
      <button className="qaEntry" {...on(p,'page:Q/A')}>
        <span className="qaMark">{icon('messages-square',22)}</span>
        <span className="identity"><strong>Q/A</strong></span>
        <span className="qaAll">View all {preview.length + 1 + featured(p).length} {icon('chevron-right',17)}</span>
      </button>
      {preview.slice(0,2).map(item=><button key={item.route} className="qaSample" {...on(p,item.route)}>
        <span className="identity"><small>{item.status}</small><strong>{item.title}</strong></span>
        {icon('chevron-right',17)}
      </button>)}
    </div>
  </>
}

export function QuestionsMenu({p,children}:{p:Phone;children:React.ReactNode}) {
  const [ideas,setIdeas]=useState(false)
  const prompts=questionIdeas(p)
  const isMentor = p.isPersonalizedMentor
  return <>
    <header className="qaTop">
      {round(p,'page:Home','Back to community','chevron-left')}
      <span className="identity"><strong>{isMentor ? 'Questions to answer' : 'Q/A'}</strong><small>{p.circle.title}</small></span>
      {!isMentor && action(p,'composeQuestion','Ask','plus','link')}
    </header>
    <section className="qaMenu">
      {!isMentor && (
        <div className="qaTabs">
          <button aria-pressed={!ideas} onClick={()=>setIdeas(false)}>Community</button>
          <button aria-pressed={ideas} onClick={()=>setIdeas(true)}>Ideas to ask</button>
        </div>
      )}
      {!isMentor && ideas ? <>
        <p>Pick a question to edit before posting.</p>
        {prompts.map(([category,title],i)=><button className="networkRow" key={title} {...on(p,'composeQuestion:'+i)}>
          <span className="identity"><small>{category}</small><strong>{title}</strong></span>
          {icon('plus',18)}
        </button>)}
      </> : <>
        <TopicList p={p}/>
        <QuestionCarousel key={p.selected} p={p}/>
        <div className="compactQuestions">
          <h2>Answered by members</h2>
          {children}
        </div>
      </>}
    </section>
  </>
}
