import {useRef,useState} from 'react'
import type {Circle} from './data'
import {RoutesLogo} from './RoutesLogo'

// Optional rehearsal for the steps owned by the main Routes app. Never sends mail.
export function BeforeCall({circle:c}:{circle:Circle}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [step,advance]=useState(0)
  const [guide,member]=[c.members[0],c.members[7]]
  const founder=c.job==='Founder'
  const stages=[
    ['Routes interview','Explore a path'],
    ['Your route','Meet '+guide.first],
    ['Your match','Preview invitation'],
    ['Inbox · '+guide.first,'Continue as '+guide.first],
    ['Mentor sign-in','Accept the call'],
    ['On the call','End call & reflect'],
  ]
  return <>
    <button className="sg-before" onClick={()=>{advance(0);dialog.current?.showModal()}}>Before the call ↗</button>
    <dialog ref={dialog} className="sg-intro" aria-label="Before the call">
      <div className="sg-brand"><RoutesLogo/>Routes <small>Simulation · {step+1} / 6</small></div>
      <h2>{stages[step][0]}</h2>
      {step===0 && <small>{founder?'Founders':'ICAI · FDEs at Comillas'} · {c.members.filter(m=>m.directory).length+7} fictional members</small>}
      {step===0 && <><strong>{member.first}, what would you like to try?</strong><p>“{member.story}”</p></>}
      {step===1 && <><strong>{member.role} → {c.goal}</strong><p>{founder?'Test one shift-planning problem with a restaurant owner. Find a paying pilot before leaving your job.':'Turn a class project into a working demo, test it with a real user and bring that story to an FDE interview.'}</p></>}
      {step===2 && <><strong>{guide.name} · {guide.role}</strong><p>{c.route}</p><p>“{c.storyQuote}”</p></>}
      {step===3 && <><strong>From Routes · A call with {member.first}</strong><p>Hi {guide.first}, I’m {member.first}. {c.reason}</p><p>Could we talk for 15 minutes this week?</p></>}
      {step===4 && <><strong>{guide.name} · {guide.role}</strong><p>Demo account selected. Help {member.first} with one decision on a short call.</p></>}
      {step===5 && <><strong>{member.first} & {guide.first}</strong><p>{member.first} · {c.reason}</p><p>{guide.first} · {guide.story}</p></>}
      <button className="sg-next" onClick={()=>step===5?dialog.current?.close():advance(step+1)}>{stages[step][1]} →</button>
      <button onClick={()=>dialog.current?.close()}>Close preview</button>
    </dialog>
  </>
}
