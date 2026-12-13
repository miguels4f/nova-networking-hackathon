import { toggleFollow } from './Questions'
import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { featured } from './network'
import type { Phone } from './phone'
import { SharedQuestion } from './SharedQuestion'
import { icon, on, stack } from './ui'

export function QuestionCarousel({p}:{p:Phone}) {
  const questions=featured(p)
  const total=questions.length+1
  const [index,select]=useState(0)
  const [paused,pause]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const [touching,touch]=useState(false)
  const [interaction,restart]=useState(0)
  const [visible,show]=useState(true)
  const [hidden,hide]=useState(document.hidden)
  const start=useRef<{x:number;y:number}|null>(null)
  const area=useRef<HTMLDivElement>(null)
  const item=questions[index-1]
  const readAnswer = !item && !!(p.state.reply || p.otherAccount().reply)
  useEffect(()=>{
    if (!window.IntersectionObserver) return
    const observer=new IntersectionObserver(([entry])=>show(entry.isIntersecting))
    observer.observe(area.current!)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    const update=()=>hide(document.hidden)
    document.addEventListener('visibilitychange',update)
    return ()=>document.removeEventListener('visibilitychange',update)
  },[])
  useEffect(()=>{
    if (paused || touching || !visible || hidden || p.sheetOpen) return
    const timer=setTimeout(()=>select((index+1)%total),readAnswer ? 16000 : 8000)
    return ()=>clearTimeout(timer)
  },[index,paused,touching,visible,hidden,p.sheetOpen,total,readAnswer,interaction])

  function move(delta:number) {
    select((index+delta+total)%total)
  }
  const following=item && p.state.follows?.includes(item.id)
  const answered=item && (p.state.answers?.[item.id] || p.otherAccount().answers?.[item.id])
  return <div ref={area} className="questionCarousel" role="region" aria-label="Featured questions"
    onTouchStart={e=>{
      const t=e.touches[0]
      start.current={x:t.clientX,y:t.clientY}
      touch(true)
    }}
    onTouchCancel={()=>{start.current=null;touch(false)}}
    onTouchEnd={e=>{
      const t=e.changedTouches[0]
      if(start.current){
        const dx=t.clientX-start.current.x,dy=t.clientY-start.current.y
        if(Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) move(dx<0?1:-1)
      }
      start.current=null
      touch(false)
    }}>
    <div key={index} className="questionSlide" onClickCapture={()=>restart(n=>n+1)} onFocus={e=>{if(e.target.matches(':focus-visible')) pause(true)}}>
      {!item ? <SharedQuestion p={p}/> :
        <article className="sharedQuestion">
          <button className="questionAudience" {...on(p,item.route)}>
            {stack(p,[4,6,8])}<span>{answered ? (p.isPersonalizedMentor ? 'You answered' : 'Answered') : p.isPersonalizedMentor ? 'Open question · Share your take' : 'Community question'}</span>{icon('chevron-right',16)}
          </button>
          <h2>{item.title}</h2>
          <div className="questionActions">
            {p.isPersonalizedMentor ? (
              <button className="primary" {...on(p,item.route)}>
                {answered ? 'Edit your answer' : 'Answer this question'}{icon('message-circle-plus',18)}
              </button>
            ) : (
              <>
                <button className="primary" aria-pressed={!!following} onClick={()=>{
                  toggleFollow(p,item.id)
                }}>{following?'Following this question':'I’m curious too'}{icon(following?'check':'plus',18)}</button>
                <button className="link" {...on(p,item.route)}>{answered?'View answers':p.career || p.isMentor()?'Share an answer':'View question'}{icon('message-circle-plus',18)}</button>
              </>
            )}
          </div>
        </article>}
    </div>
    <div className="slideControls">
      <button aria-label="Previous question" onClick={()=>move(-1)}>{icon('chevron-left',18)}</button>
      {Array.from({length:total},(_,i)=><button key={i} className="slideDot" aria-current={index===i?'true':undefined}
        aria-label={'Question '+(i+1)+' of '+total} onClick={()=>select(i)}><span/></button>)}
      <button aria-label="Next question" onClick={()=>move(1)}>{icon('chevron-right',18)}</button>
      <button aria-label={paused?'Play questions':'Pause questions'} onClick={()=>pause(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
    </div>
  </div>
}
