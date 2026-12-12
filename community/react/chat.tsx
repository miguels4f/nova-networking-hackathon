// A first call already took place in each scenario, so the two people can write to each
// other. Other introductions stay in Requests until accepted. Ported from messages.js.
import { Fragment, useLayoutEffect, useRef } from 'react'
import { mentorId } from './data'
import type { Phone } from './phone'
import { action, avatar, heading, icon, identity, on, round } from './ui'
import { mentorTip } from './circle'
import { meetingList } from './followup'
import { Pin, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Connections } from './Exchange'
import { groupRow } from './groups'

function pinnedChat(p:Phone, id:number, helping:boolean, preview:string, unread:boolean) {
  const member = p.members[id]
  const Direction = helping ? ArrowUpRight : ArrowDownLeft
  return <button className="pinnedChat" {...on(p,'thread')}>
    <span className="pinRelation"><Direction size={16} aria-hidden="true"/>{helping?'You’re helping':'Helping you'}</span>
    <span className="row">
      {avatar(p,id,50)}
      <span className="identity"><strong>{member.name}</strong><small>{member.role}</small></span>
      {unread && <span className="newChat" aria-label="Unread"/>}
      {icon('chevron-right',17)}
    </span>
    <span className="pinPreview">{preview}</span>
  </button>
}

export function messageList(p: Phone) {
  const { seeker, mentor, state } = p
  const guide = p.primaryMentor()
  const latest = p.thread().at(-1)
  const pending = Object.keys(state.requests).filter((id) => +id !== mentorId)
  const unread = (p.otherAccount().sent?.length || 0) > (state.seen || 0)
  const invitations = p.invitations()
  const solo = p.demoRole === 'worker'
  const more = !solo && Object.keys(state.contacts ?? {}).length > 0
  return <>
    <div className="pinGroup">
      <h2><Pin size={16} aria-hidden="true"/> Pinned</h2>
      {pinnedChat(p,p.otherId(),guide,latest ? (latest.from===p.me?'You · ':'')+latest.text : 'Continue your conversation after the call',unread)}
    </div>
    {action(p, 'mainPeople', 'Find a connection', 'users', 'secondary')}
    <p className="fine row">{icon('lock-keyhole', 17)}Private messages open after both people connect.</p>
    {more && <>{heading('Conversations')}<Connections p={p}/></>}
    {!solo && invitations.length > 0 && <>
      {heading('Circle invitations')}
      {invitations.map((g) => <Fragment key={g.id}>{groupRow(p, g)}</Fragment>)}
    </>}
    {seeker.requests[mentorId] && (
      <button className="row person" {...on(p, guide ? 'direct' : 'ask:0')}>
        {icon('mail')}
        <span className="identity"><strong>{mentor.directAnswer ? 'Answered question' : 'Private question'}</strong><small>{seeker.requests[mentorId]}</small></span>
        {icon('chevron-right', 17)}
      </button>
    )}
    {mentorTip(p)}
    {seeker.progress && <>
      {heading('Follow-up')}
      {meetingList(p) || (
        <button className="row person" {...on(p, guide ? 'impact' : 'step')}>
          {icon('flag')}
          <span className="identity"><strong>{seeker.progress.milestone}</strong><small>{mentor.encouragement || seeker.progress.note}</small></span>
          {icon('chevron-right', 17)}
        </button>
      )}
    </>}
    {!solo && pending.length > 0 && <>
      {heading('My introductions')}
      {pending.map((id) => (
        <button key={id} className="row person" {...on(p, 'ask:' + id)}>{identity(p, +id, state.requests[id])}{icon('chevron-right', 17)}</button>
      ))}
    </>}
  </>
}

function callLabel(p: Phone) {
  if (p.callStage() === 'completed') return 'Second call completed'
  if (p.seeker.confirmed) return 'Second call booked'
  if (p.seeker.proposed) return 'Time requested'
  if (p.mentor.slot) return 'Second call invitation'
  return 'View follow-up'
}

export function Chat({ p }: { p: Phone }) {
  const { seeker, mentor } = p
  const guide = p.primaryMentor()
  const messages = p.thread()
  const draft = p.chatDrafts[p.selected] || {}
  const frozen = !guide && mentor.paused
  const log = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  // Follow new messages unless the person scrolled up to read earlier ones.
  const nearEnd = useRef(true)
  useLayoutEffect(() => {
    if (log.current && nearEnd.current) log.current.scrollTop = log.current.scrollHeight
  }, [messages.length])
  useLayoutEffect(() => {
    if (!field.current) return
    field.current.style.height = 'auto'
    field.current.style.height = Math.min(116, field.current.scrollHeight) + 'px'
  }, [draft.text])

  function send() {
    if (!draft.text?.trim()) return
    nearEnd.current = true
    p.sendMessage()
    field.current?.focus({ preventScroll: true })
  }
  return <>
    <div className="chatTop row" style={{paddingLeft: p.chatReturn === 'Home' ? 16 : undefined}}>
      {p.chatReturn !== 'Home' && round(p, 'page:' + p.chatReturn, 'Back to ' + p.chatReturn, 'chevron-left')}
      {identity(p, p.otherId(), (guide?'You’re helping':'Helping you')+' · '+p.circle.title, 40)}
    </div>
    <div
      className="log" role="log" aria-label="Private conversation" ref={log}
      onScroll={(e) => {
        const el = e.currentTarget
        nearEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
      }}
    >
      <small className="center">Private · Just the two of you</small>
      {!messages.length && !draft.text && !frozen && <button className="prompt" onClick={() => {
        p.typeMessage(guide ? 'How did it go after our call?' : 'Thanks for the call! Can I share what I tried?')
        field.current?.focus()
      }}>
        <strong>{icon('messages-square', 16)}Start a conversation</strong>
        {guide ? 'How did it go after our call?' : 'Thanks for the call! Can I share what I tried?'}
      </button>}
      {!guide && seeker.debrief && (
        <button className="history" {...on(p, 'callNotes')}>{icon('lock-keyhole', 17)} My private call notes{icon('chevron-right', 16)}</button>
      )}
      {seeker.requests[mentorId] && (
        <button className="history" {...on(p, guide ? 'direct' : 'ask:0')}>
          {icon('mail', 17)} {mentor.directAnswer ? 'View question and answer' : 'View private question'} {icon('chevron-right', 16)}
        </button>
      )}
      {(seeker.progress || mentor.followup) && (
        <button className="history" {...on(p, guide ? 'impact' : 'step')}>{icon('calendar-days', 17)} {callLabel(p)} {icon('chevron-right', 16)}</button>
      )}
      {messages.map((m) => (
        <div key={m.from + ':' + m.at} className={'bubble ' + (m.from === p.me ? 'mine' : '')}>
          {m.topic && <b>{m.topic}</b>}
          {m.text}
          <time>{new Date(m.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
        </div>
      ))}
    </div>
    {frozen
      ? <p className="fine paused">New messages are paused. Your conversation is still here.</p>
      : <form id="sendMessage" onSubmit={(e) => { e.preventDefault(); send() }}>
          {draft.topic && <button type="button" className="topicChip" {...on(p, 'noTopic')}>{draft.topic} {icon('x', 15)}</button>}
          <div className="composer">
            <textarea
              ref={field} name="message" aria-label="Message" maxLength={800} rows={1}
              placeholder={`Message ${p.members[p.otherId()].first}…`}
              value={draft.text || ''}
              onChange={(e) => p.typeMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <button aria-label="Send message" disabled={!draft.text?.trim()}>{icon('send', 20)}</button>
          </div>
        </form>}
  </>
}
