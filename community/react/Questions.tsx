import { post } from './api'
import { useEffect, useRef, useState } from 'react'
import { Mic } from 'lucide-react'
import type { Phone } from './phone'
import { action, icon, identity, on, type View } from './ui'
import { featured, nextId, save, topics } from './network'

type Dictation = {
  lang: string; continuous: boolean
  start(): void; stop(): void; abort(): void
  onresult: (event: {results: ArrayLike<ArrayLike<{transcript:string}>>}) => void
  onerror: () => void; onend: () => void
}
type SpeechWindow = Window & { SpeechRecognition?: new()=>Dictation; webkitSpeechRecognition?: new()=>Dictation }

export function Dictate() {
  const recognizer = useRef<Dictation | null>(null)
  const [status,setStatus] = useState('')
  const w = window as SpeechWindow
  const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition
  useEffect(()=>()=>{recognizer.current?.abort()},[])
  if (!Speech) return <small>Use the microphone on your keyboard to dictate.</small>
  return <>
    <button className="link" type="button" onClick={e=>{
      const area = e.currentTarget.form!.querySelector('textarea')!
      if(recognizer.current) {recognizer.current.stop();return}
      const fail = ()=>{recognizer.current=null;setStatus('Voice unavailable. Type your answer or use keyboard dictation.')}
      try {
        const recognition = new Speech()
        recognizer.current=recognition
        const base=area.value.trim()
        recognition.lang='en-US'
        recognition.continuous=true
        recognition.onresult=event=>{
          area.value=[base,...Array.from(event.results,r=>r[0].transcript.trim())].filter(Boolean).join(' ').slice(0,area.maxLength)
          area.setCustomValidity('')
          area.dispatchEvent(new Event('input',{bubbles:true}))
        }
        recognition.onerror=fail
        recognition.onend=()=>{if(recognizer.current===recognition){recognizer.current=null;setStatus('Review the text before sharing.')}}
        recognition.start()
        setStatus('Listening…')
      } catch {fail()}
    }}><Mic size={16}/> {recognizer.current?'Stop dictation':'Dictate'}</button>
    <small role="status">{status || 'Dictation uses your browser’s speech service.'}</small>
  </>
}

function words(text:string) {
  return new Set(text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/curriculum|resume|resumé|résumé/g,'cv').replace(/mock|rehearse|practise|practicar/g,'practice')
    .replace(/customer|cliente/g,'client').replace(/entrevista/g,'interview').replace(/hospital|ward|enfermeria|nursing/g,'patient')
    .split(/[^a-z0-9]+/).map(x=>x.replace(/s$/,'')).filter(x=>x==='cv'||(x.length>3&&!['your','have','with','what','when','that','from','should','about','could','would','como','para'].includes(x))))
}
export function localMatch(input:string, choices:string[]) {
  const ask=words(input)
  let score=0, best=-1
  choices.forEach((text,i)=>{
    const candidate=words(text)
    const common=[...ask].filter(x=>candidate.has(x)).length
    const weight=common/Math.max(1,Math.min(ask.size,candidate.size))
    const exact = text.trim().toLowerCase() === input.trim().toLowerCase()
    const similarity = exact ? 2 : common >= 2 && weight >= 0.4 ? weight : 0
    if (similarity > score) {
      best=i; score=similarity
    }
  })
  return best
}

import { founderIdeas } from './founders'
const clinicalIdeas = [
  ['First role','Which entry-level trial roles would you target with a nursing background?'],
  ['CV','How would you describe a shift handover on a research CV?'],
  ['Interviews','What did the interviewer ask in your first trial coordinator interview?'],
  ['Working hours','How often do you travel for site visits in a typical month?'],
  ['Training','Which courses were worth taking before your first application?'],
  ['Career change','What surprised you most about leaving patient care?'],
  ['Salary','How did you negotiate a first offer after switching careers?'],
  ['Day to day','What does a clinical research associate actually do between site visits?'],
  ['Getting hired','What helped you get a first interview without trial experience?'],
  ['Progression','When did you feel ready to move from coordinator to CRA?'],
]
const campusIdeas = [
  ['First role','Which internships helped you prepare for an FDE role?'],
  ['Projects','What makes a student project worth showing to a client?'],
  ['Interviews','How did you prepare for your first technical interview?'],
  ['Day to day','How much of your week is spent coding versus meeting clients?'],
  ['Skills','Which engineering courses do you still use at work?'],
  ['Portfolio','What should I put in a five-minute product demo?'],
  ['Career choice','How did you decide between software engineering and FDE?'],
  ['Clients','How do you handle a client who changes requirements halfway through?'],
  ['Applications','When should I apply for graduate roles?'],
  ['First month','What was the hardest part of your first deployment?'],
]
export const questionIdeas = (p:Phone) => p.circle.personalized && p.circle.questionIdeas?.length ? p.circle.questionIdeas : p.circle.school ? campusIdeas : p.founders ? founderIdeas : p.career ? clinicalIdeas : campusIdeas

function Ask({p,initial}:{p:Phone;initial:string}) {
  const [input,setInput]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [checked,check]=useState<{route?:string; title?:string; ai:boolean}>()
  const choices=[{title:p.circle.question,route:'main'},...featured(p),...topics(p).map(t=>({title:t.title,route:'topic:'+t.id})),
    ...p.questions.map(([title],i)=>({title,route:'answer:'+i}))]
  const online=p.live
  async function find() {
    if(!input.trim() || busy) return
    const titles=choices.map(c=>c.title).slice(0,20)
    let index=localMatch(input,titles), ai=false
    setBusy(true)
    if(online) try {
      const response=await post(p,'/api/community/match',{question:input.trim(),titles},10000)
      const result=await response.json()
      if(response.ok && Number.isInteger(result.index) && result.index>=-1 && result.index<titles.length){index=result.index;ai=true}
    } catch { /* The same local matching works in the offline export. */ }
    check({...choices[index],ai})
    setBusy(false)
  }
  return <>
    <label>What would you like to know?<textarea name="question" maxLength={240} value={input} disabled={busy}
      onChange={e=>{setInput(e.target.value);check(undefined)}} placeholder={p.circle.personalized ? p.circle.question : p.founders?'When should I charge for a pilot?':p.career?'How do I put hospital work on my CV?':'How can I practice a client interview?'}/></label>
    {!checked ? <>
      <button className="link" onClick={()=>setInput(p.circle.personalized ? (p.circle.featuredQuestions?.[0] || p.circle.question) : p.founders?'How did you get your first customers?':p.career?'How should I describe patient care on my CV?':'How can I practice a client interview?')}>Try a similar question</button>
      <button className="primary" data-act="findQuestion" disabled={!input.trim()||busy} onClick={find}>{busy?'Checking…':'Find similar questions'} {icon('sparkles',18)}</button>
      <small className="center">{online?'Routes may use AI to compare your text with public questions.':'Local matching · No question has been posted.'}</small>
    </> : <>
      {checked.route ? <div className="impactIntro">
        <small>{checked.ai?'AI match':'Similar question'}</small><h3>{checked.title}</h3>
        <button className="primary" data-act="merge" onClick={()=>{
          const route=checked.route!
          if(route.startsWith('answer:')) return p.openSheet(route)
          if(route==='main') {
            if(!p.state.reply) p.state.joined=true
            p.go('Q/A');p.persist()
          } else {
            const id=route.replace('featured:','featured-').replace('topic:','')
            if(!p.state.topics?.some(t=>t.id===id)) p.state.follows=[...new Set([...(p.state.follows??[]),id])]
            p.persist();p.openSheet(route)
          }
        }}>{checked.route.startsWith('answer:')?'Read the answer':'Join this question'}</button>
      </div> : <p>No similar question found.</p>}
      <button className="secondary" data-act="postQuestion" onClick={()=>{
        const q = input.trim()
        p.state.topics=[{title:q,owner:p.me,id:nextId(p)},...(p.state.topics??[])]
        p.onCommunityAction('asked', q)
        p.go('Q/A')
        save(p,'Question posted anonymously')
      }}>Post {checked.route?'separately':'anonymously'}</button>
      <small className="center">Only the text is shown. Leave out personal details.</small>
    </>}
  </>
}

export function TopicList({p}:{p:Phone}) {
  return <>{topics(p).sort((a,b)=>b.id.slice(2).localeCompare(a.id.slice(2))).map(t=><button key={t.id} className="networkRow" {...on(p,'topic:'+t.id)}>
    <span className="identity"><small>{p.state.answers?.[t.id]||p.otherAccount().answers?.[t.id]?'Answered':t.owner===p.me?'Your question':'New question'}</small><strong>{t.title}</strong></span>
    {icon('chevron-right',17)}
  </button>)}</>
}

export function toggleFollow(p:Phone,id:string) {
  const ids=new Set(p.state.follows)
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  p.state.follows=[...ids]
  p.persist()
}

export function questionView(p:Phone,type:string,id:string):View|undefined {
  // 'composeQuestion:draft' opens the form on the wording the Routes agent proposed.
  if(type==='composeQuestion') return ['Ask the community',<Ask p={p} initial={id==='draft' ? p.askDraft : id ? questionIdeas(p)[Number(id)]?.[1] ?? '' : ''}/>]
  if(type!=='topic' && type!=='featured')return
  const item=type==='featured' ? featured(p)[Number(id)] : undefined
  if(item) id=item.id
  const topic=item ? {...item,owner:-1} : topics(p).find(t=>t.id===id)
  if(!topic)return ['Question',<p>This question is unavailable.</p>]
  const author=topic.owner===p.me
  const reply=p.accounts[author?p.otherId():p.me].answers?.[id]
  return [p.isPersonalizedMentor ? 'Answer question' : 'Community question',<>
    <h2>{topic.title}</h2>
    {item && !p.isPersonalizedMentor && <button className="secondary" aria-pressed={!!p.state.follows?.includes(id)} onClick={()=>{
      toggleFollow(p,id)
    }}>{p.state.follows?.includes(id)?'Following this question':'I’m curious too'}</button>}
    {item && p.otherAccount().answers?.[id] && <><div className="row">{identity(p,p.otherId())}</div><p>{p.otherAccount().answers?.[id]}</p></>}
    {!item && <p>{author?'You asked':'Anonymous'}{p.accounts[topic.owner===p.me?p.otherId():p.me].follows?.includes(id)?' · 1 more following':''}</p>}
    {reply && <><div className="row">{identity(p,author?p.otherId():p.me)}</div><p>{reply}</p></>}
    {!author && (!item || p.career || p.isMentor()) && <form onSubmit={e=>{
      e.preventDefault();e.stopPropagation()
      const answer=String(new FormData(e.currentTarget).get('reply')).trim()
      if(!answer)return
      const answers=p.state.answers??={}
      answers[id]=answer
      p.onCommunityAction('answered', topic.title)
      save(p,'Answer shared')
    }}>
      <label>Your answer<textarea name="reply" required maxLength={500} defaultValue={reply??''}/></label>
      <Dictate/>
      <button className="primary">{reply?'Update answer':'Share answer'}</button>
      <small className="center">Shared with your name and role</small>
    </form>}
    {author && reply && action(p,'win','Share what happened next','flag')}
  </>]
}
