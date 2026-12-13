// The time between sending an introduction and the call. The community is open from the moment the introduction is
// sent, but it only shows what exists: before anyone answers there is no mentor, no name and no chat (a row that
// waits would read as a rejection), and the journal stays locked. When the mentor says yes their chat appears, and the
// time is picked there. The server says where things stand (/api/community/stage); this file follows it.
import { useEffect, useState } from 'react'
import { Bell, CalendarCheck, Check, Clock, Lock, Video } from 'lucide-react'
import { post } from './api'
import type { Phone } from './phone'

export type IntroStage = {
  stage: 'none' | 'pending' | 'accepted' | 'scheduled' | 'met'
  demo?: boolean
  mentorId?: string
  firstName?: string
  requestId?: string | null
  slots?: { iso: string; text: string }[]
  scheduledText?: string
  meetingUrl?: string | null
  /** When the call is (ISO) and its room inside the app (the server's web/call.html). */
  scheduledFor?: string
  callUrl?: string
}

const stageOf = (p: Phone) => p.roadmap?.stage
/** Nobody has said yes yet: no mentor to show anywhere. */
export const noMentorYet = (p: Phone) => stageOf(p) === 'pending' || stageOf(p) === 'none'
/** A mentor said yes, the call has not happened: their chat is about the time, not about the call. */
export const awaitingCall = (p: Phone) => stageOf(p) === 'accepted' || stageOf(p) === 'scheduled'
/** The call has not happened yet (or nobody has even answered): nothing may speak of "your call". */
export const beforeCall = (p: Phone) => noMentorYet(p) || awaitingCall(p)
/** The journal is shared with a mentor: it opens when there is one. */
export const journalLocked = (p: Phone) => noMentorYet(p)
export const introOf = (p: Phone): IntroStage | undefined => p.roadmap?.intro
const cap = (s = '') => s.charAt(0).toUpperCase() + s.slice(1)

// Inside the phone app the page can ask the app itself for things a page cannot do: here, reminders that arrive as
// the phone's own notifications 24 hours, 12 hours and 1 hour before the call (the app's shell schedules them).
type AppBridge = { postMessage: (text: string) => void }
const appBridge = () => (window as unknown as { ReactNativeWebView?: AppBridge }).ReactNativeWebView
export const inPhoneApp = () => !!appBridge()
let remindersFor = ''
/** Tells the app when the call is. Asked again on every visit: the app replaces what it had for this call. */
function askReminders(intro: IntroStage, justBooked = false) {
  const app = appBridge()
  if (!app || intro.stage !== 'scheduled' || !intro.scheduledFor || !intro.requestId) return
  const key = `${intro.requestId}@${intro.scheduledFor}`
  if (remindersFor === key && !justBooked) return
  remindersFor = key
  try {
    // preview: a demo account's call is days away, so the app shows one reminder right after booking, to see how they look.
    app.postMessage(JSON.stringify({ routes: 'callReminders', id: intro.requestId, at: intro.scheduledFor, name: cap(intro.firstName) || 'your mentor', preview: justBooked && !!intro.demo }))
  } catch { /* the reminders are an extra: the booking stands without them */ }
}
/** The call took place: the app drops the reminders it still held for it. */
function forgetReminders(intro: IntroStage) {
  try {
    if (intro.requestId) appBridge()?.postMessage(JSON.stringify({ routes: 'callReminders', id: intro.requestId, cancel: true }))
  } catch { /* nothing to take back */ }
}

/** Asks the server where the introduction stands while there is something to wait for, and brings the news in. */
export function StageWatch({ p }: { p: Phone }) {
  useEffect(() => {
    const road = p.roadmap
    if (!road || p.isPersonalizedMentor || !road.stage || road.stage === 'met') return
    let stopped = false
    let busy = false
    let played = false
    const since = Date.now()
    async function look() {
      if (stopped || busy || document.hidden || !p.roadmap) return
      busy = true
      try {
        const now = p.roadmap.stage
        // A demo account has no real mentor to answer: their yes arrives by itself after a little while in the community.
        if (now === 'pending' && p.roadmap.intro?.demo && p.roadmap.intro.mentorId && !played && Date.now() - since > 18000) {
          played = true
          await post(p, '/api/demo/accept', { mentorId: p.roadmap.intro.mentorId }, 8000)
        }
        const res = await post(p, '/api/community/stage', {}, 6000)
        const next = res.ok ? ((await res.json().catch(() => null)) as IntroStage | null) : null
        if (!next || stopped || !p.roadmap) return
        if (next.stage === 'met' && now !== 'met') return void location.reload() // the call happened: the community is rebuilt with it
        const changed = next.stage !== now
        p.roadmap.intro = next
        p.roadmap.stage = next.stage
        if (changed && next.stage === 'accepted') {
          p.roadmap.introUnread = true
          p.notify(`${cap(next.firstName) || 'Someone'} accepted to talk with you`)
        }
        if (changed) p.render()
      } catch { /* a missed look is tried again */ } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => void look(), 4000)
    return () => { stopped = true; window.clearInterval(timer) }
  }, [p])
  return null
}

/** The mentor's chat before the call: their yes and the time, then the booking. Nothing to write yet. */
export function IntroThread({ p, back }: { p: Phone; back: () => void }) {
  const intro = introOf(p)
  const [ix, setIx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (p.roadmap?.introUnread) { p.roadmap.introUnread = false; p.render() }
  }, [p])
  if (!intro) return null
  const name = cap(intro.firstName) || 'Your mentor'
  const slots = intro.slots ?? []
  const slot = slots.length ? slots[ix % slots.length] : undefined
  // The mentor offers up to five times over the week: all of them are shown, the person taps the one that suits.
  const [day, hour] = [(t: string) => t.replace(/,?\s*\d{1,2}:\d{2}.*$/, ''), (t: string) => t.match(/\d{1,2}:\d{2}/)?.[0] ?? '']
  useEffect(() => { if (intro) askReminders(intro) }, [intro?.stage, intro?.scheduledFor])
  async function refresh(justBooked = false) {
    const res = await post(p, '/api/community/stage', {}, 6000)
    const next = res.ok ? ((await res.json().catch(() => null)) as IntroStage | null) : null
    if (next && p.roadmap) { p.roadmap.intro = next; p.roadmap.stage = next.stage; askReminders(next, justBooked); p.render() }
  }
  async function approve() {
    if (!slot || !intro?.requestId || busy) return
    setBusy(true); setNote('')
    try {
      const res = await post(p, '/api/schedule', { requestId: intro.requestId, when: slot.iso }, 12000)
      const out = await res.json().catch(() => ({}))
      if (res.ok && (out.ok || out.reason === 'already_scheduled')) await refresh(!!out.ok)
      else setNote(out.reason === 'bad_slot' ? 'That time is no longer available. Pick another.' : 'This chat is not available right now.')
    } catch { setNote('I could not book it. Try again.') } finally { setBusy(false) }
  }
  async function hadIt() {
    if (!intro?.mentorId || busy) return
    setBusy(true)
    try {
      await post(p, '/api/meeting/met', { mentorId: intro.mentorId }, 12000)
      forgetReminders(intro)
      location.reload() // the community is rebuilt with the call in it
    } catch { setBusy(false); setNote('I could not save that. Try again.') }
  }
  return (
    <div className="waThread">
      <div className="waChatHeader">
        <button type="button" className="waBackBtn" aria-label="Back to Chats" onClick={back}>‹</button>
        <span className="waChatAvatar">{name.charAt(0)}</span>
        <span className="waChatTitle"><strong>{name}</strong><small>Mentor</small></span>
      </div>
      <div className="waLog" role="log" aria-label={`Conversation with ${name}`}>
        <span className="waDatePill">{intro.stage === 'scheduled' ? 'Your call is booked' : 'Good news'}</span>
        <div className="introCard">
          {intro.stage === 'accepted' ? (
            <>
              <strong>{name} accepted to talk with you</strong>
              {slot ? (
                <>
                  <p><Clock size={15} /> {slots.length > 1 ? 'Pick the time that suits you' : slot.text} · 30 minutes, Madrid time</p>
                  {slots.length > 1 && (
                    <div className="introSlots" role="radiogroup" aria-label="Times offered">
                      {slots.map((s, i) => (
                        <button key={s.iso} type="button" role="radio" aria-checked={i === ix % slots.length} className="introSlot" disabled={busy} onClick={() => setIx(i)}>
                          <span>{day(s.text)}</span><strong>{hour(s.text)}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : <p>The times they offered have passed. They will offer new ones.</p>}
              <small>Approving shares your name and email with {name}.</small>
              {note && <small className="introNote">{note}</small>}
              {slot && (
                <div className="introActions">
                  <button type="button" className="primary" disabled={busy} onClick={() => void approve()}><Check size={16} /> {busy ? 'Booking…' : slots.length > 1 ? `Book ${hour(slot.text)}` : 'Approve'}</button>
                </div>
              )}
            </>
          ) : (
            <>
              <strong><CalendarCheck size={17} /> You’re booked with {name}</strong>
              <p>{intro.scheduledText ? `${intro.scheduledText} (Madrid time) · 30 minutes` : 'The time is confirmed.'}</p>
              {intro.callUrl
                ? <>
                    <small>The call happens here, in Routes. Routes takes notes while you talk, for you both.</small>
                    {inPhoneApp() && <small className="introRemind"><Bell size={14} /> I’ll remind you 24 hours, 12 hours and 1 hour before, and when it starts.</small>}
                    <a className="primary introJoin" href={`${intro.callUrl}?me=seeker`}><Video size={17} /> Join the call</a>
                  </>
                : intro.meetingUrl
                  ? <a className="primary" href={intro.meetingUrl} target="_blank" rel="noreferrer">Join the call</a>
                  : <small>{intro.demo ? 'Demo mode: no email is sent.' : 'You’ll each get an email with the time and the link.'}</small>}
              {note && <small className="introNote">{note}</small>}
              {intro.demo && (
                <div className="introActions">
                  <button type="button" className="secondary" disabled={busy} onClick={() => void hadIt()}>{busy ? 'One moment…' : 'I had the chat'}</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** What the journal's place shows while it is locked. */
export function JournalLocked() {
  return (
    <div className="journalLocked">
      <Lock size={20} />
      <strong>Your journal opens with your first mentor</strong>
      <p>It is where you note what you try after a call, and what you choose to share with them. Meanwhile, your route has steps you can start on your own.</p>
    </div>
  )
}
