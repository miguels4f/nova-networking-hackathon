import { RoutesLogo } from './RoutesLogo'
import { beforeCall } from './intro'
import { post } from './api'
// Post-call version of Miguel's Routes chat (7bc8dfb, d706c94).
// The interview stays in caminos. Only explicit questions go to its guide endpoint.
import { useLayoutEffect, useRef, useState } from 'react'
import { featured, topics } from './network'
import type { Phone } from './phone'
import { icon, role as publicRole } from './ui'
import './routes.css'

// A reply may carry one button. `draft` is text the agent wrote for the member to review.
type Follow = { link: string; label: string; draft?: string }
type Turn = { role: 'user' | 'guide'; text: string } & Partial<Follow>
export type Conversation = { turns: Turn[]; draft: string; busy: boolean; signIn?: boolean; fallback?: boolean }

function suggestions(p: Phone) {
  if (p.circle.personalized && p.circle.routesSuggestions?.length) return p.circle.routesSuggestions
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

const greeting = (p: Phone) => p.otherAccount().reply
  ? p.members[p.otherId()].first + ' answered the community question. Want a small exercise to try next?'
  : (beforeCall(p) ? 'Hi! What would help most with your first steps?' : 'Hi ' + p.members[p.me].first + '! What would help most after your call with ' + p.members[p.otherId()].first + '?')

// What the agent is told. Only the member's public profile, who the call was with, the step
// that came out of it and what every member of the community can already see. Private notes,
// the plan, ratings, drafts, private messages and connections never leave the phone.
export function communityContext(p: Phone) {
  const me = p.members[p.me]
  const partner = p.members[p.otherId()]
  const helping = p.primaryMentor()
  return {
    community: p.circle.title,
    me: {first: me.first, role: publicRole(p, me), status: p.communityRole(p.me), about: me.story,
      ...(helping ? {helping: true} : {goal: p.circle.goal})},
    call: {with: partner.first, role: publicRole(p, partner), [helping ? 'suggested' : 'nextStep']: p.circle.task, tip: p.circle.hint},
    members: p.members.filter(m => m.id !== p.me && p.visibleMember(m.id)).map(m => ({
      id: m.id, first: m.first, role: publicRole(p, m), status: p.communityRole(m.id), topic: m.topic, story: m.story,
      connected: !!p.state.contacts?.[m.id],
    })),
    appState: {
      connectedPeerIds: Object.keys(p.state.contacts ?? {}).map(Number),
      helpingPaused: !!p.mentor.paused,
      completedSteps: [
        ...p.completedNodes,
        ...(p.mentorGrowthDone ? ['senior-growth-read'] : []),
      ],
      journalEntriesShared: p.circle.journal?.entries?.length ?? 0,
      partnerMessagesSent: p.state.sent?.length ?? 0,
      recentActions: p.activityLog.slice(-8),
    },
    answered: p.questions.map(([question, who], index) => ({index, question, by: p.members[who].first, answer: p.members[who].story})),
    shared: {question: p.circle.question, answers: [p.otherId(), p.me].filter(id => p.accounts[id].reply)
      .map(id => ({by: id === p.me ? 'me' : p.members[id].first, answer: p.accounts[id].reply}))},
    open: [...featured(p), ...topics(p)].map(t => t.title),
    meetup: {name: p.circle.meetup, when: 'Thu, Dec 17 · 18:30 CET', where: p.circle.place, about: p.circle.event},
  }
}

// Turns the button the agent proposed into one this phone can open. Anything that does not
// point at a real, visible part of this community is dropped: the model never gets the last word.
export function resolveAction(p: Phone, action: unknown): Follow | undefined {
  if (!action || typeof action !== 'object') return
  const {type, id, draft} = action as {type?: unknown; id?: unknown; draft?: unknown}
  const text = typeof draft === 'string' ? draft.trim() : ''
  const partner = p.members[p.otherId()]
  const messagePartner = (words = '') => !p.primaryMentor() && p.mentor.paused ? undefined
    : {link: 'thread', label: (words ? 'Review message to ' : 'Message ') + partner.first, draft: words.slice(0, 800)}
  switch (type) {
    case 'member': {
      const member = Number.isInteger(id) ? p.members[id as number] : undefined
      if (!member || member.id === p.me) return
      if (member.id === partner.id) return messagePartner()
      if (!p.visibleMember(member.id)) return
      return p.state.contacts?.[member.id]
        ? {link: 'peerChat:' + member.id, label: 'Message ' + member.first}
        : {link: 'match:' + member.id, label: 'Meet ' + member.first}
    }
    case 'answer': {
      const answered = Number.isInteger(id) ? p.questions[id as number] : undefined
      return answered && {link: 'answer:' + id, label: 'Read ' + p.members[answered[1]].first + '’s answer'}
    }
    case 'message_partner':
      return messagePartner(text)
    case 'ask_community':
      return {link: 'composeQuestion:draft', label: 'Ask the community', draft: text.slice(0, 240)}
    case 'meetup':
      return {link: 'event', label: 'See the meetup'}
  }
}

export function Routes({p}: {p: Phone}) {
  const offline = !p.live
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
    // The agent reads its own greeting too, so "yes" to it makes sense.
    const history = [{role: 'guide' as const, text: greeting(p)}, ...chat.turns.slice(-8)]
      .map(({role, text}) => ({role, text: text.slice(0, 3000)}))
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
      const community = JSON.stringify(communityContext(p))
      const response = await post(p,'/api/ask',{question,history,community},22000)
      if (response.status === 401) {
        chat.signIn = true
        chat.turns.push({ role: 'guide', text: 'Sign in to Routes to ask your question, then come back here.' })
      } else {
        const data = await response.json()
        if (!response.ok || data.mode==='offline' || typeof data.answer !== 'string' || !data.answer.trim()) throw new Error('No answer')
        chat.fallback=false
        // The agent's own button first. A suggestion chip keeps its button when the agent offers none.
        const follow = resolveAction(p,data.action) ?? (followUp && {link:followUp.link,label:followUp.label})
        chat.turns.push({role:'guide',text:data.answer.trim(),...follow})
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

  // A draft goes where the member can edit it. Nothing is sent or posted from here.
  function follow(turn: Turn) {
    if (turn.link === 'thread' && turn.draft) {
      const unsent = p.chatDrafts[p.selected]?.text?.trim()
      const text = unsent && unsent !== turn.draft ? unsent + '\n' + turn.draft : turn.draft
      p.chatDrafts[p.selected] = {...p.chatDrafts[p.selected], text: text.slice(0, 800)}
    }
    if (turn.link === 'composeQuestion:draft') p.askDraft = turn.draft ?? ''
    p.act(turn.link!)
  }

  return <>
    <div className="chatTop row rtTop">
      <RoutesLogo/>
      <span className="identity"><strong>Routes</strong><small>{offline || chat.fallback ? 'Offline demo · Community examples' : 'Career guide'}</small></span>
    </div>
    <div className="log" role="log" aria-label="Conversation with Routes" ref={log}>
      <div className="bubble">{greeting(p)}</div>
      {chat.turns.map((turn,i) => <div key={i} className={'bubble' + (turn.role === 'user' ? ' mine' : '')}>
        {turn.text}
        {turn.link && <button className="link" data-act={turn.link} onClick={() => follow(turn)}>{turn.label}{icon('arrow-right',16)}</button>}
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
        <textarea aria-label="Message Routes" rows={1} maxLength={500}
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
