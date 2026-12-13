// Clean, unified Routes Chats hub (light editorial Routes palette matching Community):
// - Chats list (no filter-pill slop: just pinned Routes Agent + Mentor with ready draft / Invite + peers)
// - Routes Chat (Instinct-style proactive bubbles + '+' Skills menu powered by Claude + web_search)
// - Mentor Chat (pre-filled editable draft + WhatsApp-style Invite card if mentor hasn't joined yet)
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BadgeCheck, BookOpen, Check, CheckCheck, ChevronLeft, Compass, ExternalLink,
  Globe, Pin, Plus, Send, Sparkles, UserPlus, Users,
} from 'lucide-react'
import { RoutesLogo } from './RoutesLogo'
import { readArticles, rememberArticle, localDay, markRead, dayLabel } from './daily'
import { post } from './api'
import type { ProfileRewrite, RoadmapResource } from './data'
import type { Phone } from './phone'
import { communityContext, resolveAction } from './Routes'
import { ResourceCard, RewriteCard } from './RoadmapView'
import { seekerLabels } from './MentorSpace'
import { SharedEntries } from './Journal'
import { IntroThread, awaitingCall, introOf, noMentorYet } from './intro'
import './whatsapp.css'

export type ProactiveMessage = {
  id: string
  role: 'guide' | 'user'
  day?: string
  time?: string
  text: string
  resource?: RoadmapResource
  profileRewrite?: ProfileRewrite
  action?: { label: string; link: string; draft?: string }
}

const nowTime = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?'

type SkillItem = {
  id: 'radar' | 'course' | 'profile' | 'community' | 'chat'
  label: string
  prompt: (p: Phone) => string
  busy: string
}

const SEEKER_SKILLS: SkillItem[] = [
  {
    id: 'radar',
    label: 'Find an article',
    prompt: (p) => `Find a practical article on ${p.roadmap?.destinationLabel || p.circle.goal}. Connect it to my background in ${p.roadmap?.originLabel || p.members[p.me].role}.`,
    busy: 'Finding and checking an article…',
  },
  {
    id: 'course',
    label: 'Find a course',
    prompt: (p) => `Find one practical, reputable short course for ${p.circle.goal} that I can take at my own pace.`,
    busy: 'Finding and checking a course…',
  },
  {
    id: 'profile',
    label: 'Improve my LinkedIn headline',
    prompt: (p) => `Write a fresh Before → After LinkedIn headline and bullet targeting ${p.circle.goal}.`,
    busy: 'Reviewing your profile…',
  },
  {
    id: 'community',
    label: 'Find a connection',
    prompt: () => 'Who in my community should I say hi to next?',
    busy: 'Checking community…',
  },
]

const MENTOR_SKILLS: SkillItem[] = [
  {
    id: 'community',
    label: 'Meet a peer at my level',
    prompt: (p) => `Who is a peer at my level in ${p.circle.title} from another company that I should connect with next?`,
    busy: 'Finding a peer match…',
  },
  {
    id: 'radar',
    label: 'Industry article',
    prompt: (p) => `Find one sharp recent article relevant to senior ${p.circle.job || p.circle.title} leaders.`,
    busy: 'Finding an article…',
  },
  {
    id: 'chat',
    label: 'Draft mentee check-in',
    prompt: (p) => {
      const s = seekerLabels(p.members[p.otherId()].first)
      return `Write a brief, warm check-in message I can send to ${s.lower} after our call.`
    },
    busy: 'Drafting a check-in…',
  },
  {
    id: 'chat',
    label: 'Question to answer',
    prompt: () => 'Which open question in my community would benefit most from my experience?',
    busy: 'Checking community questions…',
  },
]

export function WhatsAppChatsList({ p }: { p: Phone }) {
  const isMentor = p.isPersonalizedMentor
  const mySide: 'seeker' | 'mentor' = isMentor ? 'mentor' : 'seeker'
  const partner = p.members[p.otherId()]
  const partnerLabel = isMentor ? seekerLabels(partner.first).title : partner.name
  const lastRoutes = p.proactiveMessages.at(-1)
  const direct = p.directMessages
  const partnerLast = direct.at(-1)
  const partnerDraft = p.mentorDraftText ?? p.roadmap?.mentorDraft ?? ''
  const partnerJoined = isMentor ? true : (!!p.roadmap?.mentorJoined || direct.some((m) => m.from === 'mentor'))
  const peers = Object.entries(p.state.contacts ?? {})

  return (
    <div className="waListWrap">
      <strong className="wordmark"><RoutesLogo /> Routes</strong>
      <h1 className="waListTitle">Chats</h1>

      <div className="waRows">
        {/* Chat 1: Pinned Routes Agent */}
        <button
          type="button"
          className="waRow"
          data-act="openChat:routes"
          onClick={() => {
            p.activeChat = 'routes'
            p.chatSlideIn = true
            p.go('Routes')
          }}
        >
          <span className="waAvatar routes"><RoutesLogo /></span>
          <span className="waRowMain">
            <span className="waRowHead">
              <span className="waRowName">
                Routes <BadgeCheck size={15} className="waVerified" />
              </span>
              <span className={'waTime' + (p.routesUnread ? ' waUnreadTime' : '')}>
                {lastRoutes?.day && lastRoutes.day !== localDay() ? dayLabel(lastRoutes.day) : lastRoutes?.time || 'Now'}
              </span>
            </span>
            <span className="waRowFoot">
              <span className="waPreview">{lastRoutes?.text || (isMentor ? 'Your network is ready' : 'Your route is ready')}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Pin size={13} color="var(--grey)" />
                {p.routesUnread && <span className="waUnreadDot">1</span>}
              </span>
            </span>
          </span>
        </button>

        {/* Before the call (intro.tsx): no row at all until a mentor says yes; then their yes and the time. */}
        {!isMentor && awaitingCall(p) && (
          <button
            type="button"
            className="waRow"
            data-act="openChat:mentor"
            onClick={() => {
              p.activeChat = 'mentor'
              p.chatSlideIn = true
              p.go('Routes')
            }}
          >
            <span className="waAvatar">{initialsOf(introOf(p)?.firstName || 'M')}</span>
            <span className="waRowMain">
              <span className="waRowHead">
                <span className="waRowName">{(introOf(p)?.firstName || 'Your mentor').replace(/^./, (c) => c.toUpperCase())}</span>
                <span className={'waTime' + (p.roadmap?.introUnread ? ' waUnreadTime' : '')}>Mentor</span>
              </span>
              <span className="waRowFoot">
                <span className="waPreview">
                  {p.roadmap?.stage === 'scheduled'
                    ? `Booked: ${introOf(p)?.scheduledText || 'your call'}`
                    : 'Accepted to talk with you. Pick a time.'}
                </span>
                {p.roadmap?.introUnread && <span className="waUnreadDot">1</span>}
              </span>
            </span>
          </button>
        )}
        {/* Chat 2: Partner from your call (Mentor for seekers, Mentee for mentors) */}
        {!(noMentorYet(p) || awaitingCall(p)) && (<button
          type="button"
          className="waRow"
          data-act="openChat:mentor"
          onClick={() => {
            p.activeChat = 'mentor'
            p.chatSlideIn = true
            p.markDirectRead()
            p.go('Routes')
          }}
        >
          <span className="waAvatar">{initialsOf(partnerLabel)}</span>
          <span className="waRowMain">
            <span className="waRowHead">
              <span className="waRowName">{partnerLabel}</span>
              <span className={'waTime' + (p.directUnread ? ' waUnreadTime' : '')}>
                {partnerLast ? new Date(partnerLast.at).toTimeString().slice(0, 5) : isMentor ? (p.circle.school ? 'Student' : 'Mentee') : (p.circle.school ? 'Alumni' : 'Mentor')}
              </span>
            </span>
            <span className="waRowFoot">
              <span className="waPreview">
                {partnerLast ? (
                  <>{partnerLast.from === mySide ? 'You: ' : ''}{partnerLast.text}</>
                ) : (
                  <><span className="waDraftTag">Draft: </span>{partnerDraft || (isMentor ? 'Let me know how that first step goes!' : `Thanks for the call, ${partner.first}!`)}</>
                )}
              </span>
              {p.directUnread > 0 ? (
                <span className="waUnreadDot">{p.directUnread}</span>
              ) : !partnerJoined ? (
                <span className="waInviteBadge">Invite</span>
              ) : null}
            </span>
          </span>
        </button>)}

        {/* Connected community peers */}
        {peers.map(([idStr, msgs]) => {
          const id = Number(idStr)
          const peer = p.members[id]
          if (!peer) return null
          return (
            <button
              key={id}
              type="button"
              className="waRow"
              data-act={`peerChat:${id}`}
              onClick={() => p.openSheet('peerChat:' + id)}
            >
              <span className="waAvatar">{initialsOf(peer.name)}</span>
              <span className="waRowMain">
                <span className="waRowHead">
                  <span className="waRowName">{peer.name}</span>
                  <span className="waTime">Community</span>
                </span>
                <span className="waRowFoot">
                  <span className="waPreview">{msgs.at(-1) || `Connected · ${peer.topic}`}</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RoutesWhatsAppThread({ p }: { p: Phone }) {
  const isMentor = p.isPersonalizedMentor
  const skills = isMentor ? MENTOR_SKILLS : SEEKER_SKILLS
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState('')
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [slide] = useState(() => {
    const v = p.chatSlideIn
    p.chatSlideIn = false
    return v
  })
  const logRef = useRef<HTMLDivElement>(null)
  const messages = p.proactiveMessages

  useEffect(() => {
    if (p.routesUnread) {
      markRead(p)
      p.render()
    }
  }, [p, messages.length])

  useLayoutEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [messages.length, busy])

  async function run(skill: 'radar' | 'course' | 'profile' | 'community' | 'chat', text: string, busyText?: string, label?: string) {
    const clean = text.trim()
    if (!clean || busy) return
    setSkillsOpen(false)
    const history = messages.slice(-8).map((m) => ({ role: m.role, text: [m.text, m.resource?.url].filter(Boolean).join(' ').slice(0, 2500) }))
    messages.push({ id: 'u-' + Date.now().toString(36), role: 'user', day: localDay(), time: nowTime(), text: label ?? skills.find(item => item.id === skill && item.prompt(p) === clean)?.label ?? clean })
    setDraft('')
    setBusy(busyText || 'Typing…')
    p.render()

    try {
      const ctx = JSON.stringify({
        ...communityContext(p),
        callId: p.callId,
        campus: !!p.circle.school,
        ...((skill === 'radar' || skill === 'chat') ? { readArticles: readArticles(p) } : {}),
        roadmap: p.roadmap
          ? {
              destination: p.roadmap.destinationLabel,
              headline: p.roadmap.headline,
              wave: p.treeWave + 1,
              completed: p.completedNodes,
              nodes: [...p.roadmap.nodes, ...p.grown.map((g) => p.extraRoadmapNodes[g.id])].filter(Boolean).map((cur) => ({ id: cur.id, title: cur.title, done: p.completedNodes.includes(cur.id) })),
            }
          : undefined,
      })
      const res = await post(p, '/api/community/skill', { skill, prompt: clean, history, context: ctx }, skill === 'radar' ? 135000 : 103000)
      const data = await res.json().catch(() => ({}))
      if (data.mode === 'unverified') {
        messages.push({ id: 'review-' + Date.now(), role: 'guide', day: localDay(), time: nowTime(),
          text: /\b(enlace|curso|artículo|abre|funciona)\b/i.test(clean)
            ? 'No he podido verificar una recomendación para tu caso. ¿Probamos con otro enfoque?'
            : 'I couldn’t verify a good match for your request. Would you like to try a different approach?' })
        return
      }
      if (!res.ok || data.mode === 'offline' || !data.reply) throw new Error('offline')
      rememberArticle(p, data.resource)
      const resolved = resolveAction(p, data.action)
      messages.push({
        id: 'g-' + Date.now().toString(36),
        role: 'guide',
        day: localDay(), time: nowTime(),
        text: data.reply,
        resource: data.resource,
        profileRewrite: data.profileRewrite,
        action: resolved,
      })
    } catch {
      messages.push({
        id: 'g-' + Date.now().toString(36),
        role: 'guide',
        day: localDay(), time: nowTime(),
        text: `I couldn’t finish checking that. Please try again in a moment.`,
        action: isMentor ? { label: 'View network', link: 'page:MentorHome' } : { label: 'View route', link: 'page:Roadmap' },
      })
    } finally {
      setBusy('')
      p.render()
    }
  }

  useEffect(() => {
    if (p.pendingAgentPrompt && !busy) {
      const q = p.pendingAgentPrompt
      p.pendingAgentPrompt = ''
      void run('chat', q, isMentor ? 'Checking your network…' : 'Checking your route…')
    }
  })

  function liveAction(action?: ProactiveMessage['action']): ProactiveMessage['action'] | undefined {
    if (!action) return undefined
    const m = /^match:(\d+)$/.exec(action.link)
    if (m) {
      const peerId = Number(m[1])
      const peer = p.members[peerId]
      if (peer && p.state.contacts?.[peerId]) {
        return { label: `Message ${peer.first}`, link: `peerChat:${peerId}` }
      }
      if (p.isPersonalizedMentor && p.mentor.paused) {
        return { label: 'Unlock peer networking', link: 'mentorNode:locked' }
      }
    }
    return action
  }

  function follow(action: NonNullable<ProactiveMessage['action']>) {
    if (action.link === 'thread') {
      if (action.draft) p.mentorDraftText = action.draft.slice(0, 800)
      p.activeChat = 'mentor'
      p.chatSlideIn = true
      p.render()
      return
    }
    if (action.link === 'composeQuestion:draft') p.askDraft = action.draft ?? ''
    p.act(action.link)
  }

  return (
    <div className={'waThread' + (slide ? ' slideIn' : '')}>
      <div className="waChatHeader">
        <button
          type="button"
          className="waBackBtn"
          aria-label={p.hasCircle() ? 'Back to Chats' : 'Back'}
          data-act="backToChats"
          onClick={() => {
            p.activeChat = 'list'
            p.go(p.hasCircle() ? 'Messages' : 'Path')
          }}
        >
          <ChevronLeft size={20} />
        </button>
        <span className="waChatAvatar routes"><RoutesLogo /></span>
        <span className="waChatTitle">
          <strong>Routes <BadgeCheck size={15} className="waVerified" /></strong>
          <small>{isMentor ? p.circle.title : p.roadmap?.destinationLabel}</small>
        </span>
        <button
          type="button"
          className="waBackBtn"
          aria-label={isMentor ? 'View Network' : 'View Roadmap'}
          data-act={isMentor ? 'page:MentorHome' : 'page:Roadmap'}
          onClick={() => p.go(isMentor ? 'MentorHome' : 'Roadmap')}
        >
          <Compass size={18} />
        </button>
      </div>

      <div className="waLog" role="log" aria-label="Conversation with Routes" ref={logRef}>
        {messages.map((m, i) => {
          const act = liveAction(m.action)
          return (
          <Fragment key={m.id}>
          {m.day && messages[i-1]?.day !== m.day && <span className="waDatePill">{dayLabel(m.day)}</span>}
          <div className={'waMsgGroup' + (m.role === 'user' ? ' mine' : '')}>
            <div className={'waBubble' + (m.role === 'user' ? ' mine' : '')}>
              <p className="waBubbleText">{m.text}</p>
              {m.resource && <ResourceCard resource={m.resource} compact />}
              {m.profileRewrite && <RewriteCard rewrite={m.profileRewrite} />}
              <span className="waBubbleFoot">
                {m.time || 'Now'}
                {m.role === 'user' && <CheckCheck size={14} className="waTicks" />}
              </span>
            </div>
            {(act || (m.resource?.kind === 'article' && m === messages.at(-1))) && (
              <div className="waQuickRow">
                {act && (
                  <button
                    type="button"
                    className="waActionPill"
                    data-act={act.link}
                    onClick={() => follow(act)}
                  >
                    {act.label} <ExternalLink size={12} style={{ opacity: 0.7 }} />
                  </button>
                )}
                {m.resource?.kind === 'article' && m === messages.at(-1) && (
                  <button className="waActionPill" data-act="anotherArticle" type="button" disabled={!!busy}
                    onClick={() => {
                      const radar = skills.find((x) => x.id === 'radar') ?? SEEKER_SKILLS[0]
                      void run('radar', radar.prompt(p), radar.busy, 'Find another article')
                    }}>
                    Find another article
                  </button>
                )}
              </div>
            )}
          </div>
          </Fragment>
          )
        })}
        {busy && (
          <div className="waBubble" role="status">
            <span className="waTypingRow">
              <span className="waTypingDots" aria-hidden="true"><span /><span /><span /></span>
              <span style={{ color: 'var(--blue)', fontSize: 13, fontWeight: 550 }}>{busy}</span>
            </span>
          </div>
        )}
      </div>

      {!skillsOpen && !busy && (
        <div className="waQuickStrip" aria-label="Quick prompts">
          {skills.slice(0, 3).map((s) => (
            <button
              key={s.label}
              type="button"
              className="waQuickChip"
              onClick={() => void run(s.id, s.prompt(p), s.busy, s.label)}
            >
              <Sparkles size={12} /> {s.label}
            </button>
          ))}
        </div>
      )}

      {skillsOpen && (
        <div className="waSkillsMenu" aria-label="Routes skills">
          {skills.map((s) => (
            <button
              key={s.label}
              type="button"
              className="waSkillItem"
              data-act={`skill:${s.id}`}
              disabled={!!busy}
              onClick={() => void run(s.id, s.prompt(p), s.busy, s.label)}
            >
              {s.id === 'radar' ? <Globe size={15} color="var(--blue)" /> : s.id === 'course' ? <BookOpen size={15} color="var(--blue)" /> : s.id === 'community' ? <Users size={15} color="var(--blue)" /> : <Sparkles size={15} color="var(--blue)" />}
              {s.label}
            </button>
          ))}
        </div>
      )}

      <form
        className="waComposer"
        onSubmit={(e) => {
          e.preventDefault()
          void run('chat', draft)
        }}
      >
        <button
          type="button"
          className={'waPlusBtn' + (skillsOpen ? ' open' : '')}
          aria-label="Routes skills"
          data-act="toggleSkills"
          onClick={() => setSkillsOpen((o) => !o)}
        >
          <Plus size={20} />
        </button>
        <textarea
          className="waInput"
          aria-label="Message Routes"
          rows={1}
          maxLength={500}
          placeholder="Write a message…"
          value={draft}
          disabled={!!busy}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void run('chat', draft)
            }
          }}
        />
        <button className="waSendBtn" aria-label="Send" disabled={!!busy || !draft.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}

function MentorWhatsAppThread({ p }: { p: Phone }) {
  const isMentor = p.isPersonalizedMentor
  const mySide: 'seeker' | 'mentor' = isMentor ? 'mentor' : 'seeker'
  const partner = p.members[p.otherId()]
  const partnerName = isMentor ? seekerLabels(partner.first).title : partner.name
  const partnerFirst = isMentor ? seekerLabels(partner.first).lower : partner.first
  const direct = p.directMessages
  const mySentCount = direct.filter((m) => m.from === mySide).length
  const defaultFirstDraft = p.roadmap?.mentorDraft ?? (isMentor
    ? `Hi ${partnerName}, really enjoyed our call — let me know how that first step goes whenever you try it!`
    : `Hi ${partner.first}, thanks again for our call!`)
  const initialDraft = p.mentorDraftText !== undefined
    ? p.mentorDraftText
    : (mySentCount ? '' : defaultFirstDraft)
  const [draft, setDraft] = useState(initialDraft)
  const [invited, setInvited] = useState(false)
  const [slide] = useState(() => {
    const v = p.chatSlideIn
    p.chatSlideIn = false
    return v
  })
  const logRef = useRef<HTMLDivElement>(null)
  const partnerJoined = isMentor ? true : (!!p.roadmap?.mentorJoined || direct.some((m) => m.from === 'mentor'))
  const inviteUrl = p.roadmap?.mentorInviteUrl
  const journalEntries = isMentor ? (p.circle.journal?.entries ?? []) : []

  useEffect(() => {
    if (p.directUnread) p.markDirectRead()
  }, [p, direct.length])

  useLayoutEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [direct.length])

  async function sendDraft() {
    const text = draft.trim()
    if (!text) return
    const id = `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const msg = { id, from: mySide, text, at: Date.now() }
    p.directMessages = [...p.directMessages, msg]
    p.state.sent = [...(p.state.sent ?? []), { text, at: msg.at }]
    p.recordAction(`Messaged ${partnerName}`)
    p.mentorDraftText = ''
    setDraft('')
    if (!partnerJoined) setInvited(true)
    p.persist()
    if (p.live && p.callId) {
      try {
        const res = await post(p, '/api/community/chat', {
          callId: p.callId,
          id,
          from: mySide,
          text,
          t: p.mentorToken,
        }, 8000)
        if (res.ok) {
          const data = await res.json().catch(() => null)
          if (data?.messages) p.syncFromServer(data.messages)
        }
      } catch { /* optimistic message stays visible */ }
    }
  }

  function inviteMentor() {
    const fullUrl = inviteUrl ? new URL(inviteUrl, location.origin).href : location.origin + '/community/?role=mentor'
    navigator.clipboard?.writeText(fullUrl).catch(() => {})
    setInvited(true)
    p.notify(`Invite link ready for ${partner.first}`)
  }

  return (
    <div className={'waThread' + (slide ? ' slideIn' : '')}>
      <div className="waChatHeader">
        <button
          type="button"
          className="waBackBtn"
          aria-label={p.hasCircle() ? 'Back to Chats' : 'Back'}
          data-act="backToChats"
          onClick={() => {
            p.activeChat = 'list'
            p.go(p.hasCircle() ? 'Messages' : 'Path')
          }}
        >
          <ChevronLeft size={20} />
        </button>
        <span className="waChatAvatar">{initialsOf(partnerName)}</span>
        <span className="waChatTitle">
          <strong>{partnerName}</strong>
          <small>{isMentor ? `${partner.role} → ${p.circle.title}` : partnerJoined ? partner.role : 'Not on Routes yet'}</small>
        </span>
      </div>

      <div className="waLog" role="log" aria-label={`Conversation with ${partnerName}`} ref={logRef}>
        <span className="waDatePill">After your call</span>

        {!partnerJoined && (
          <div className="waInviteCard">
            <span className="waAvatar" style={{ width: 46, height: 46 }}>{initialsOf(partner.name)}</span>
            <strong>{partner.first} isn’t on Routes yet</strong>
            <p>
              Send your follow-up note and invite {partner.first} to Routes — they’ll get their own mentor space and see your progress.
            </p>
            <button type="button" className="waInviteBtn" data-act="inviteMentor" onClick={inviteMentor}>
              {invited ? <><Check size={15} /> Invite link copied</> : <><UserPlus size={15} /> Invite {partner.first} to Routes</>}
            </button>
            {inviteUrl && (
              <a
                className="waInviteLink"
                href={inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                Preview {partner.first}’s invite <ExternalLink size={12} />
              </a>
            )}
          </div>
        )}

        {isMentor && journalEntries.length > 0 && (
          <div className="waBubble" style={{ width: '92%', maxWidth: '92%' }}>
            <span className="rmResourceTag"><BookOpen size={11} /> Shared from {partnerFirst}’s journal</span>
            <SharedEntries p={p} />
          </div>
        )}

        {isMentor && journalEntries.length === 0 && !direct.length && (
          <div className="waInviteCard">
            <span className="waAvatar" style={{ width: 44, height: 44 }}>{initialsOf(partnerName)}</span>
            <strong>Connected after your call</strong>
            <p>
              Private journal updates from {partnerFirst} will also show up here. Send a quick note whenever you want to check in.
            </p>
          </div>
        )}

        {direct.map((m) => {
          const mine = m.from === mySide
          const hhmm = new Date(m.at).toTimeString().slice(0, 5)
          return (
            <div key={m.id} className={'waMsgGroup' + (mine ? ' mine' : '')}>
              <div className={'waBubble' + (mine ? ' mine' : '')}>
                <p className="waBubbleText">{m.text}</p>
                <span className="waBubbleFoot">
                  {mine && !partnerJoined ? 'Sent with invite · ' : ''}{hhmm}
                  {mine && <CheckCheck size={14} className="waTicks" />}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {!mySentCount && draft.trim() && (
        <div className="waDraftBanner">
          <span>Draft prepared by Routes · edit or send</span>
        </div>
      )}

      <form
        className="waComposer"
        onSubmit={(e) => {
          e.preventDefault()
          void sendDraft()
        }}
      >
        <textarea
          className="waInput"
          aria-label={`Message ${partnerFirst}`}
          rows={2}
          maxLength={800}
          placeholder={`Message ${partnerFirst}`}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            p.mentorDraftText = e.target.value
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void sendDraft()
            }
          }}
        />
        <button className="waSendBtn" aria-label={isMentor ? 'Send to mentee' : 'Send to mentor'} disabled={!draft.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}

export function WhatsAppThreadRouter({ p }: { p: Phone }) {
  // Before the call the mentor's chat is their yes and the time (intro.tsx); the conversation starts after it.
  if (p.activeChat === 'mentor' && awaitingCall(p)) return <IntroThread p={p} back={() => { p.activeChat = 'list'; p.go(p.hasCircle() ? 'Messages' : 'Path') }} />
  if (p.activeChat === 'mentor') return <MentorWhatsAppThread p={p} />
  return <RoutesWhatsAppThread p={p} />
}
