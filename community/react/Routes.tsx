import { RoutesLogo } from './RoutesLogo'
import { post } from './api'
// Post-call version of Miguel's Routes chat (7bc8dfb, d706c94).
// The interview stays in caminos. Only explicit questions go to its guide endpoint.
import { useLayoutEffect, useRef, useState } from 'react'
import type { Phone } from './phone'
import { icon, on } from './ui'
import './routes.css'

type Turn = { role: 'user' | 'guide'; text: string; link?: string; label?: string }
export type Conversation = { turns: Turn[]; draft: string; busy: boolean; signIn?: boolean; fallback?: boolean }

function suggestions(p: Phone) {
  const helper = p.primaryMentor()
  const answered = !!p.otherAccount().reply
  const contact = p.members[p.otherId()].first
  if (p.founders && !helper) return [
    {question:"How do I test my idea?",text:p.circle.task+" "+p.circle.hint,link:"match:3",label:"Practice with Hugo"},
    {question:"Who found customers before building?",text:p.members[1].story,link:"person:1",label:"Meet Iván"},
  ]
  if (p.career && !helper) return [
    {question:'How can I show ICU experience on my CV?', text:'Try a specific example. “Used a handover checklist to flag missing information before the next shift.” Adapt it to what you actually did.',link:'match:3', label:'Review with Hugo'},
    {question:'Who can help me prepare for a trial interview?',text:p.members[1].story,link:'person:1',label:'Meet Iván'},
  ]
  return [
    { question: answered ? 'How can I put this into practice?' : helper ? 'How can I follow up?' : 'What should I try next?',
      text: helper && !answered ? `Ask ${contact} what they tried after your call and what got in the way. Offer one example from your own experience.` : p.circle.task + ' ' + p.circle.hint,
      link: 'thread', label: 'Message ' + contact },
    { question: 'Who can I talk to?', text: p.members[1].first + ' · ' + p.members[1].role + '\n“' + p.members[1].story + '”',
      link: 'person:1', label: 'Meet ' + p.members[1].first },
  ]
}

function localAnswer(p: Phone, question: string) {
  const options = suggestions(p)
  if (p.career && /\bcv\b|résumé|currículum/i.test(question)) return options[0]
  if (/who|talk|people|connect|quién|hablar/i.test(question)) return options[1]
  if (/next|step|follow|try|siguiente|paso|practice|yes|sí/i.test(question)) return options[0]
  const words = question.toLowerCase().match(/[\p{L}]{3,}/gu) ?? []
  const index = p.questions.findIndex(([title]) => words.some(w => !['how','what','the','can','you','did','for','and'].includes(w) && title.toLowerCase().includes(w)))
  if (index >= 0) {
    const member = p.members[p.questions[index][1]]
    return { text: member.first + ' shared this in the community:\n“' + member.story + '”', link: 'answer:' + index, label: 'Read the answer' }
  }
  return { text: 'This offline demo uses examples from your community. Try one of the questions below.' }
}

export function Routes({p}: {p: Phone}) {
  const offline = p.paired || !/^https?:$/.test(location.protocol)
  const chat: Conversation = p.agentChats[p.selected] ??= { turns: [], draft: '', busy: false }
  const [draft, setDraft] = useState(chat.draft)
  const log = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [chat.turns.length, chat.busy])

  async function send(input: string, example?: ReturnType<typeof suggestions>[number]) {
    const question = input.trim()
    if (!question || chat.busy) return
    const followUp = example ?? (p.career && !p.primaryMentor() && /\bcv\b|résumé|currículum/i.test(question) ? suggestions(p)[0] : undefined)
    const history = chat.turns.slice(-8).map(({role, text}) => ({role, text: text.slice(0, 3000)}))
    chat.turns.push({role: 'user', text: question})
    if (!example) setDraft(chat.draft = '')
    if (offline) {
      chat.turns.push({role: 'guide', ...(example ?? localAnswer(p, question))})
      p.render()
      return
    }
    chat.busy = true
    chat.signIn = false
    p.render()
    try {
      const community = JSON.stringify({
        role:p.members[p.me].role, goal:p.circle.goal, circle:p.circle.title,
        members:p.members.filter(m=>m.id!==p.me && p.visibleMember(m.id)).slice(0,12).map(m=>({
          first:m.first,role:m.role,story:m.story
        })),
        questions:p.questions.map(([title])=>title)
      })
      const response = await post(p,'/api/ask',{question,history,community},22000)
      if (response.status === 401) {
        chat.signIn = true
        chat.turns.push({ role: 'guide', text: 'Sign in to Routes to ask your question, then come back here.' })
      } else {
        const data = await response.json()
        if (!response.ok || data.mode==='offline' || typeof data.answer !== 'string' || !data.answer.trim()) throw new Error('No answer')
        chat.fallback=false
        chat.turns.push({role:'guide',text:data.answer,link:followUp?.link,label:followUp?.label})
      }
    } catch {
      chat.fallback=true
      const fallback = example ?? localAnswer(p,question)
      chat.turns.push({role:'guide',...fallback,text:'Community example · '+fallback.text})
    } finally {
      chat.busy = false
      p.render()
    }
  }

  return <>
    <div className="chatTop row rtTop">
      <RoutesLogo/>
      <span className="identity"><strong>Routes agent</strong><small>{offline || chat.fallback ? 'Offline demo · Community examples' : 'Career guide'}</small></span>
    </div>
    <div className="log" role="log" aria-label="Conversation with the Routes agent" ref={log}>
      <div className="bubble">{p.otherAccount().reply
        ? p.members[p.otherId()].first + ' answered the community question. Want a small exercise to try next?'
        : 'Hi ' + p.members[p.me].first + '! What would help most after your call with ' + p.members[p.otherId()].first + '?'}</div>
      {chat.turns.map((turn,i) => <div key={i} className={'bubble' + (turn.role === 'user' ? ' mine' : '')}>
        {turn.text}
        {turn.link && <button className="link" {...on(p,turn.link)}>{turn.label}{icon('arrow-right',16)}</button>}
      </div>)}
      {chat.signIn && <a className="secondary" href="/" target="_blank" rel="noopener">Sign in to Routes</a>}
      {chat.busy && <div className="bubble" role="status">Thinking…</div>}
      <div className="rtSuggestions">
        {!offline && <small>Routes uses AI. Leave out private details.</small>}
        {suggestions(p).map(item => <button key={item.question} disabled={chat.busy} onClick={() => send(item.question, item)}>{item.question}{icon('arrow-right',15)}</button>)}
      </div>
    </div>
    <form id="routesSend" onSubmit={e => { e.preventDefault(); void send(draft) }}>
      <div className="composer">
        <textarea aria-label="Message the Routes agent" rows={1} maxLength={500}
          placeholder={offline ? 'Ask about this community' : 'Ask Routes…'} value={draft}
          onChange={e => setDraft(chat.draft = e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(draft)
            }
          }}/>
        <button aria-label="Send" disabled={chat.busy || !draft.trim()}>{icon('send',20)}</button>
      </div>
    </form>
  </>
}
