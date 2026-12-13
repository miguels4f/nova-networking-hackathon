// Post-call Mentor Invitation and Living Vertical Neural-Graph Network Space
// Combines mentee journal impact, same-level peer networking, and senior growth reading/profile tips.
// Evolves dynamically as the mentor connects with peers or completes growth reads.
import { useState } from 'react'
import { BookOpen, Building2, Check, CheckCircle2, Clock, Globe, LockKeyhole, MessageSquare, RefreshCw, Sparkles, Users } from 'lucide-react'
import { post } from './api'
import { mentorId, seekerId } from './data'
import { SharedEntries } from './Journal'
import type { Phone } from './phone'
import { ResourceCard, RewriteCard } from './RoadmapView'
import { communityContext } from './Routes'
import { RoutesLogo } from './RoutesLogo'
import { action, icon, identity, on, type View } from './ui'
import './roadmap.css'
import './mentor-space.css'

export function seekerLabels(first: string) {
  const norm = first.trim().toLowerCase()
  const generic = !norm || norm === 'you' || norm === 'your' || norm === 'your mentee' || norm === 'member'
  if (generic) return { lower: 'your mentee', title: 'Your mentee' }
  const name = first.trim()
  return {
    lower: name,
    title: name,
  }
}

function defaultGrowth(p: Phone): NonNullable<Phone['mentorGrowth']> {
  const field = p.circle.job || p.circle.title
  const wave = p.mentorGrowthCount
  const presets = [
    {
      tag: 'Read · Level up',
      title: `Trends in ${field}`,
      summary: `Stay sharp at your level with a curated industry read and positioning angle tailored to senior ${field} leaders.`,
    },
    {
      tag: 'Profile · Level up',
      title: `Sharpen your executive story`,
      summary: `Turn the mentoring and domain leadership you already do in ${field} into a sharper public headline and bio.`,
    },
    {
      tag: 'Read · Level up',
      title: `Leading teams in ${field}`,
      summary: `Explore how senior practitioners across peer companies are scaling impact and mentoring career switchers.`,
    },
  ]
  return p.mentorGrowth ?? presets[wave % presets.length]
}

async function fetchLiveMentorGrowth(p: Phone, kind: 'radar' | 'profile') {
  const field = p.circle.job || p.circle.title
  const prompt = kind === 'radar'
    ? `Find one sharp, recent industry article useful for an experienced senior ${field} leader looking to stay ahead. Keep the summary concise.`
    : `Write a crisp Before → After LinkedIn headline and bullet that elevates an experienced ${field} mentor and practitioner.`
  try {
    const res = await post(p, '/api/community/skill', {
      skill: kind,
      prompt,
      history: [],
      context: JSON.stringify({ ...communityContext(p), callId: p.callId, campus: !!p.circle.school }),
    }, 35000)
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.reply && data.mode !== 'offline' && data.mode !== 'unverified') {
      p.mentorGrowth = {
        tag: kind === 'radar' ? 'Live read' : 'Profile tip',
        title: data.resource?.title?.slice(0, 48) || (kind === 'radar' ? `Fresh ${field} read` : 'Senior headline upgrade'),
        summary: data.reply,
        resource: data.resource,
        profileRewrite: data.profileRewrite,
      }
      p.mentorGrowthDone = false
      p.mentorGrowthCount += 1
      p.treeWave += 1
      p.persist()
      return true
    }
  } catch { /* fall back gracefully */ }
  p.mentorGrowth = undefined
  p.mentorGrowthDone = false
  p.mentorGrowthCount += 1
  p.treeWave += 1
  p.persist()
  return false
}

export function MentorInvite({ p }: { p: Phone }) {
  const seeker = p.members[seekerId]
  const me = p.members[mentorId]
  const s = seekerLabels(seeker.first)
  return (
    <section className="msWrap msInviteBg">
      <svg className="msBranchBg" viewBox="0 0 360 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="msBranchGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.65" />
            <stop offset="50%" stopColor="#10b981" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0.28" />
          </linearGradient>
        </defs>
        <g className="msBranchSoft">
          <path d="M180 -10 C176 95, 160 155, 178 245 C192 315, 182 370, 180 430" />
          <path d="M178 245 C154 315, 92 365, 58 495" />
          <path d="M178 245 C166 340, 128 430, 118 610" />
          <path d="M178 245 C204 315, 268 365, 304 495" />
          <path d="M178 245 C196 345, 236 445, 246 620" />
          <path d="M180 430 C180 540, 176 640, 180 770" />
          <circle cx="180" cy="78" r="24" />
          <circle cx="178" cy="245" r="20" />
          <circle cx="88" cy="430" r="16" />
          <circle cx="274" cy="435" r="16" />
        </g>
        <g className="msBranchCore">
          <path d="M180 -10 C176 95, 160 155, 178 245 C192 315, 182 370, 180 430" />
          <path d="M178 245 C154 315, 92 365, 58 495" />
          <path d="M178 245 C166 340, 128 430, 118 610" />
          <path d="M178 245 C204 315, 268 365, 304 495" />
          <path d="M178 245 C196 345, 236 445, 246 620" />
        </g>
      </svg>

      <div className="msBar">
        <strong className="msBrand"><RoutesLogo /> Routes</strong>
        <button className="msRolePill" {...on(p, 'profile')}>
          {me.first}
        </button>
      </div>

      <div className="msCallPill">
        <CheckCircle2 size={15} /> Call with {s.lower} ended
      </div>

      <div className="msHero">
        <h1>Want to join Routes?</h1>
        <p>Thanks for helping {s.lower}.</p>
      </div>

      <div className="msBenefitList">
        <article className="msBenefit">
          <span className="msBenefitIcon"><BookOpen size={20} /></span>
          <div>
            <h2>See {s.title}’s next steps</h2>
            <p>Private updates whenever {s.lower} acts on your advice.</p>
          </div>
        </article>

        <article className="msBenefit">
          <span className="msBenefitIcon"><Building2 size={20} /></span>
          <div>
            <h2>Network with peers at your level</h2>
            <p>Meet peers across other companies and your own.</p>
          </div>
        </article>
      </div>

      <p className="msPrivacy">
        <LockKeyhole size={15} />
        <span>Pause helping anytime.</span>
      </p>

      {action(p, 'joinAfterCall', 'Join Routes', 'arrow-right')}
      {action(p, 'laterAfterCall', 'Not now', '', 'link')}
    </section>
  )
}

export function MentorPrivateSpace({ p }: { p: Phone }) {
  const seeker = p.members[seekerId]
  const me = p.members[mentorId]
  const s = seekerLabels(seeker.first)
  const journalEntries = p.circle.journal?.entries ?? []
  return (
    <section className="msWrap">
      <div className="msBar">
        <strong className="msBrand"><RoutesLogo /> Routes</strong>
        <button className="msRolePill" {...on(p, 'profile')}>
          {me.first}
        </button>
      </div>

      <div className="msHero">
        <h1>Your call with {s.title}</h1>
        <p>You stayed out of the community for now. Your private space with {s.lower} is still here anytime.</p>
      </div>

      <div className="msHelpedCard">
        <div className="row">
          {identity(p, seekerId, `${seeker.role} → ${p.circle.goal}`, 46)}
        </div>
        {journalEntries.length > 0 ? (
          <SharedEntries p={p} />
        ) : (
          <p className="msHelpedEmpty">
            Private journal updates from {s.lower} will appear right here whenever they share what they tried after your call.
          </p>
        )}
        <button
          type="button"
          className="primary"
          data-act="openMenteeChatPrivate"
          onClick={() => {
            p.activeChat = 'mentor'
            p.chatSlideIn = true
            p.markDirectRead()
            p.go('Routes')
          }}
        >
          <MessageSquare size={17} /> Message {s.lower}
        </button>
      </div>

      {action(p, 'showInvitation', 'Join Routes community', 'arrow-right', 'secondary')}
    </section>
  )
}

export function MentorNetworkHome({ p }: { p: Phone }) {
  const [growing, setGrowing] = useState(false)
  const me = p.members[mentorId]
  const seeker = p.members[seekerId]
  const s = seekerLabels(seeker.first)
  const journalEntries = p.circle.journal?.entries ?? []
  const allPeers = p.members.filter((m) => m.alum && m.id !== mentorId && p.visibleMember(m.id))
  const rotatedPeers = allPeers.length > 0
    ? [
        allPeers[p.mentorPeerOffset % allPeers.length],
        allPeers[(p.mentorPeerOffset + 1) % allPeers.length],
      ].filter((peer, idx, arr) => peer && arr.findIndex((x) => x.id === peer.id) === idx)
    : []
  const growth = defaultGrowth(p)

  const menteeActive = journalEntries.length > 0 || (p.state.sent?.length ?? 0) > 0
  const paused = !!p.mentor.paused

  const branchNodes: Array<{
    key: string
    tag: string
    title: string
    sub: string
    connected: boolean
    locked?: boolean
    act: string
    kind: 'mentee' | 'peer' | 'growth'
    onClick: () => void
  }> = [
    {
      key: 'mentee',
      tag: journalEntries.length > 0 ? `${journalEntries.length} journal ${journalEntries.length === 1 ? 'note' : 'notes'}` : p.circle.school ? 'Student' : 'Mentee',
      title: `${s.title}’s progress`,
      sub: 'Shared journal & chat',
      connected: menteeActive,
      act: 'mentorNode:mentee',
      kind: 'mentee',
      onClick: () => p.openSheet('mentorNode:mentee'),
    },
    ...rotatedPeers.map((peer, i) => {
      const labels = ['Other company', 'Peer company']
      const connected = !!p.state.contacts?.[peer.id]
      const act = paused ? 'mentorNode:locked' : (connected ? `peerChat:${peer.id}` : `match:${peer.id}`)
      return {
        key: `peer-${peer.id}-${p.treeWave}`,
        tag: paused ? 'Locked' : connected ? 'Connected' : labels[i % labels.length],
        title: peer.name,
        sub: paused ? 'Resume helping to connect' : peer.role,
        connected: !paused && connected,
        locked: paused,
        act,
        kind: 'peer' as const,
        onClick: () => p.openSheet(act),
      }
    }),
    {
      key: `growth-${p.mentorGrowthCount}-${p.treeWave}`,
      tag: p.mentorGrowthDone ? 'Completed' : growth.tag,
      title: growth.title,
      sub: growth.resource?.source ? `${growth.resource.source} · Tap to read` : 'Senior read & profile sharp-up',
      connected: p.mentorGrowthDone,
      act: 'mentorNode:growth',
      kind: 'growth',
      onClick: () => p.openSheet('mentorNode:growth'),
    },
  ]

  const activeCount = branchNodes.filter((n) => n.connected).length

  async function growNextWave() {
    if (growing || paused) return
    setGrowing(true)
    // Rotate to fresh same-level peers and fetch a fresh senior read/profile tip
    p.mentorPeerOffset += 1
    const nextKind = p.mentorGrowthCount % 2 === 0 ? 'radar' : 'profile'
    const liveOk = await fetchLiveMentorGrowth(p, nextKind)
    setGrowing(false)
    p.notify(liveOk ? 'Your network grew new branches' : 'Refreshed with next peer matches')
  }

  function openRoutesChat() {
    p.activeChat = 'routes'
    p.chatSlideIn = true
    p.go('Routes')
  }

  return (
    <div className="rmWrap">
      <div className="rmHead">
        <strong className="wordmark">
          <RoutesLogo /> Routes
        </strong>
        <button
          type="button"
          className={'rmChip rmChipBtn' + (paused ? ' paused' : '')}
          data-act="availability"
          onClick={() => p.openSheet('availability')}
        >
          {paused ? <LockKeyhole size={12} /> : <span className="rmChipDot" aria-hidden="true" />}
          {paused ? 'Helping · Paused' : 'Helping · On'}
        </button>
      </div>

      <div className="rmTitle">
        <h1>Your network</h1>
        <p>{paused ? 'Peer networking is locked while helping others is paused' : `Follow ${s.lower}, meet peers at your level, and level up your own profile`}</p>
      </div>

      <div key={p.treeWave} className="rmGraphBox">
        <svg className="rmSvg" preserveAspectRatio="none" viewBox="0 0 360 426" aria-hidden="true">
          <path className="rmGreyLine" d="M180 26 C166 70 108 86 84 140" />
          <path className="rmGreyLine" d="M180 26 C172 72 144 92 132 140" />
          <path className="rmGreyLine" d="M180 26 C188 72 216 92 228 140" />
          <path className="rmGreyLine" d="M180 26 C194 70 252 86 276 140" />
          <path className="rmMainLine" d="M180 26 C180 60 162 86 173 114 C178 124 180 134 180 140" />
          <line className="rmBar" x1="46" y1="142" x2="314" y2="142" />
          <path className="rmSynapse" d="M86 226 Q180 250 274 236 M274 236 Q180 280 86 324 M86 324 Q180 352 274 334 M86 334 Q124 388 180 404 M274 344 Q236 388 180 404" />
          {[
            'M180 146 C170 176 114 170 84 202',
            'M180 146 C190 178 246 174 276 204',
            'M180 146 C172 214 128 248 86 306',
            'M180 146 C188 218 232 254 274 306',
          ].map((d, i) => (
            <g key={d}>
              <path d={d} className={`rmBranch d${i} ${branchNodes[i]?.connected ? 'done' : ''} ${branchNodes[i]?.locked ? 'locked' : ''}`} />
              {!branchNodes[i]?.locked && <path d={d} className={`rmBranchFlow d${i}`} />}
            </g>
          ))}
        </svg>

        <span className="rmStart" aria-hidden="true" />
        <div className="rmOriginBadge">
          <strong>{me.first}</strong>
          <small>{p.circle.school ? 'Alumni' : 'Mentor'}</small>
        </div>

        <div className="rmCallPill">
          {icon('circle-check', 13)} Call with {s.lower}
        </div>

        {branchNodes.slice(0, 4).map((node, i) => (
          <button
            key={node.key}
            type="button"
            className={`rmNodeBtn msTreeNode n${i} ${node.connected ? 'done' : ''} ${node.locked ? 'msNodeLocked' : ''}`}
            data-act={node.act}
            onClick={node.onClick}
          >
            <span className="rmNodeTop">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {node.locked ? <LockKeyhole size={12} /> : node.kind === 'mentee' ? <BookOpen size={12} /> : node.kind === 'growth' ? <Sparkles size={12} /> : <Building2 size={12} />} {node.tag}
              </span>
              {node.connected && <Check size={13} />}
            </span>
            <strong>{node.title}</strong>
            <small className="msNodeSub">{node.sub}</small>
          </button>
        ))}

        {paused ? (
          <button
            type="button"
            className="rmGrowBtn msUnlockBtn"
            data-act="mentorNode:locked"
            onClick={() => p.openSheet('mentorNode:locked')}
          >
            <LockKeyhole size={14} /> Peer networking locked · Unlock
          </button>
        ) : activeCount > 0 ? (
          <button
            type="button"
            className="rmGrowBtn"
            data-act="growMentorTree"
            disabled={growing}
            onClick={() => void growNextWave()}
          >
            <RefreshCw size={14} /> {growing ? 'Growing next branches…' : 'Grow next branches'}
          </button>
        ) : (
          <div className="rmDestPill">
            <Sparkles size={13} /> {p.circle.title}
          </div>
        )}
      </div>

      <div className="rmAutoHint">
        <button type="button" className="rmOpenChatBtn" data-act="openRoutesChat" onClick={openRoutesChat}>
          Open Routes Chat {icon('arrow-right', 17)}
        </button>
      </div>

      <div className={'msGuardrail' + (paused ? ' isPaused' : '')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {paused ? <LockKeyhole size={17} color="#7c5b22" /> : <Clock size={17} color="var(--blue)" />}
          <div>
            <strong>{paused ? 'Helping others · Paused' : 'Helping others · On'}</strong>
            <small>{paused ? 'Peer networking locked until you resume' : 'Peer networking unlocked · Pause anytime'}</small>
          </div>
        </div>
        <button type="button" className="msConnectBtn" data-act="pause" onClick={() => p.act('pause')}>
          {paused ? 'Resume' : 'Pause'}
        </button>
      </div>
    </div>
  )
}

function MentorGrowthSheet({ p }: { p: Phone }) {
  const [busy, setBusy] = useState<'radar' | 'profile' | ''>('')
  const growth = defaultGrowth(p)

  async function refresh(kind: 'radar' | 'profile') {
    setBusy(kind)
    await fetchLiveMentorGrowth(p, kind)
    setBusy('')
  }

  return (
    <>
      <h2 style={{ marginTop: 0 }}>{growth.title}</h2>
      <p>{growth.summary}</p>
      {growth.resource && <ResourceCard resource={growth.resource} />}
      {growth.profileRewrite && <RewriteCard rewrite={growth.profileRewrite} />}

      <button
        type="button"
        className={p.mentorGrowthDone ? 'secondary' : 'primary'}
        data-act="toggleMentorGrowth"
        onClick={() => {
          p.mentorGrowthDone = !p.mentorGrowthDone
          if (p.mentorGrowthDone) p.recordAction(`Completed senior growth read: ${growth.title}`)
          p.closeSheet()
          p.persist()
          p.notify(p.mentorGrowthDone ? 'Marked done · Tap Grow next branches' : 'Marked in progress')
        }}
      >
        {p.mentorGrowthDone ? 'Undo completion' : 'Mark as read & done'} {!p.mentorGrowthDone && icon('check', 17)}
      </button>

      <button
        type="button"
        className="secondary"
        data-act="fetchSeniorArticle"
        disabled={!!busy}
        onClick={() => void refresh('radar')}
      >
        <Globe size={16} /> {busy === 'radar' ? 'Searching live articles…' : 'Find a fresh senior article'}
      </button>

      <button
        type="button"
        className="secondary"
        data-act="fetchSeniorProfile"
        disabled={!!busy}
        onClick={() => void refresh('profile')}
      >
        <Sparkles size={16} /> {busy === 'profile' ? 'Drafting profile upgrade…' : 'Sharpen my LinkedIn headline'}
      </button>
    </>
  )
}

export function mentorNodeView(p: Phone, id: string): View | undefined {
  if (id === 'locked') {
    const s = seekerLabels(p.members[seekerId].first)
    return [
      'Peer networking is paused',
      <>
        <div className="rmSheetWhy" style={{ marginBottom: 14 }}>
          <small>Give-to-get community</small>
          Routes works on reciprocity. When you pause helping others, introductions with peers at your level stay locked until you’re open again.
        </div>
        <p style={{ marginTop: 0 }}>
          You can still follow {s.lower}’s private journal and keep chatting with them anytime.
        </p>
        <button
          type="button"
          className="primary"
          data-act="pause"
          onClick={() => p.act('pause')}
        >
          Resume helping &amp; unlock networking {icon('arrow-right', 17)}
        </button>
      </>,
    ]
  }
  if (id === 'growth') {
    return ['Level up', <MentorGrowthSheet p={p} />]
  }
  if (id !== 'mentee') return undefined
  const seeker = p.members[seekerId]
  const s = seekerLabels(seeker.first)
  const journalEntries = p.circle.journal?.entries ?? []
  return [
    `${s.title}’s progress`,
    <>
      <div className="row" style={{ marginBottom: 14 }}>
        {identity(p, seekerId, `${seeker.role} → ${p.circle.goal}`, 48)}
      </div>

      {journalEntries.length > 0 ? (
        <SharedEntries p={p} />
      ) : (
        <div className="rmSheetWhy" style={{ marginBottom: 14 }}>
          <small>Private journal</small>
          No journal updates yet. Whenever {s.lower} shares what they tried after your call, it will appear right here — privately for you.
        </div>
      )}

      <button
        type="button"
        className="primary"
        data-act="openMenteeChat"
        onClick={() => {
          p.closeSheet()
          p.activeChat = 'mentor'
          p.chatSlideIn = true
          p.go('Routes')
        }}
      >
        <MessageSquare size={17} /> Message {s.lower}
      </button>

      <button
        type="button"
        className="secondary"
        data-act="askRoutesAboutMentee"
        onClick={() => {
          p.closeSheet()
          p.pendingAgentPrompt = `Suggest a brief, warm check-in message I can send to ${s.lower} after our call.`
          p.activeChat = 'routes'
          p.chatSlideIn = true
          p.go('Routes')
        }}
      >
        <Users size={16} /> Draft a check-in with Routes
      </button>
    </>,
  ]
}
