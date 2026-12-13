// Vertical Routes Logo Neural-Graph Roadmap in the unified light Routes design system.
// Zero deadlines or time goals: calm directional branches bloom out of the Routes logo,
// and the seeker chooses when to open Routes Chat.
import { useEffect, useState } from 'react'
import { ExternalLink, Copy, Check, Sparkles, BookOpen, Compass, Users, Wrench, RefreshCw } from 'lucide-react'
import { post } from './api'
import { RoutesLogo } from './RoutesLogo'
import { communityContext } from './Routes'
import type { CareerRoadmap, ProfileRewrite, RoadmapNode, RoadmapResource } from './data'
import type { Phone } from './phone'
import { action, avatar, icon, type View } from './ui'
import './roadmap.css'

const phases = ['Connecting your interview & call…', 'Finding articles & courses for you…', 'Drawing your route…']

export function RoadmapThinking() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const second = setTimeout(() => setStep(1), 1150)
    const third = setTimeout(() => setStep(2), 2300)
    return () => { clearTimeout(second); clearTimeout(third) }
  }, [])
  return (
    <div id="app" className="career">
      <main id="screen">
        <div className="rmWrap rmThinkingWrap" role="status">
          <div className="rmHead">
            <strong className="wordmark"><RoutesLogo /> Routes</strong>
            <span className="rmChip"><span className="rmChipDot" aria-hidden="true" />Building route</span>
          </div>

          <div className="rmTitle">
            <h1>Mapping your route</h1>
            <p>Growing your personal path from your call</p>
          </div>

          <div className="rmTreeBuild" aria-hidden="true">
            {/* Stretched to the box: the route being drawn fills the screen between the title and the progress line. */}
            <svg className="rmSvg" viewBox="0 0 360 330" preserveAspectRatio="none">
              <path className="rmGreyLine rmGrowGrey g0" d="M 180 28 C 165 74, 108 90, 86 144" />
              <path className="rmGreyLine rmGrowGrey g1" d="M 180 28 C 172 74, 146 94, 134 144" />
              <path className="rmGreyLine rmGrowGrey g2" d="M 180 28 C 188 74, 214 94, 226 144" />
              <path className="rmGreyLine rmGrowGrey g3" d="M 180 28 C 195 74, 252 90, 274 144" />
              <path className="rmMainLine" d="M 180 28 C 180 66, 162 90, 174 118 C 179 128, 180 138, 180 146" />
              <line className="rmBar rmGrowBar" x1="56" y1="148" x2="304" y2="148" />
              <path className="rmSynapse rmThinkSyn" d="M 86 220 Q 180 244 274 220 M 114 294 Q 180 314 246 294" />
              <path className="rmThinkingBranch b0" d="M 180 150 C 168 182, 114 182, 86 218" />
              <path className="rmThinkingBranch b1" d="M 180 150 C 192 182, 246 182, 274 218" />
              <path className="rmThinkingBranch b2" d="M 180 150 C 172 214, 132 246, 112 292" />
              <path className="rmThinkingBranch b3" d="M 180 150 C 188 214, 228 246, 248 292" />
              <path className="rmBranchFlow" d="M 180 150 C 168 182, 114 182, 86 218" />
              <path className="rmBranchFlow d1" d="M 180 150 C 192 182, 246 182, 274 218" />
              <path className="rmBranchFlow d2" d="M 180 150 C 172 214, 132 246, 112 292" />
              <path className="rmBranchFlow d3" d="M 180 150 C 188 214, 228 246, 248 292" />
            </svg>
            {/* The starting point as an element of its own: inside the stretched drawing it would be an oval. */}
            <span className="rmThinkOrigin" />

            <div className="rmThinkHub">
              <Sparkles size={13} /> Routes
            </div>

            <div className="rmBud bud0"><Wrench size={14} /><span>Build</span></div>
            <div className="rmBud bud1"><BookOpen size={14} /><span>Learn</span></div>
            <div className="rmBud bud2"><Compass size={14} /><span>Profile</span></div>
            <div className="rmBud bud3"><Users size={14} /><span>People</span></div>
          </div>

          <div className="rmThinkFooter">
            <div className="rmThinkLine"><Sparkles size={14} /> {phases[step]}</div>
            <div className="rmThinkTrack" aria-hidden="true">
              <span className="rmThinkFill" style={{ width: `${((step + 1) / phases.length) * 100}%` }} />
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

function nodeIcon(kind: RoadmapNode['kind']) {
  switch (kind) {
    case 'build': return <Wrench size={12} />
    case 'learn': return <BookOpen size={12} />
    case 'profile': return <Compass size={12} />
    case 'community': return <Users size={12} />
  }
}

export function ResourceCard({ resource, compact = false }: { resource: RoadmapResource; compact?: boolean }) {
  return (
    <a className="rmResourceCard" href={resource.url} target="_blank" rel="noopener noreferrer">
      <span className="rmResourceTag">
        {resource.kind === 'course' ? <BookOpen size={11} /> : <Sparkles size={11} />}
        {resource.source}
        <ExternalLink size={11} style={{ marginLeft: 'auto' }} />
      </span>
      <strong>{resource.title}</strong>
      {!compact && resource.why && <p>{resource.why}</p>}
      <span className="rmRead">Open {resource.kind} {icon('arrow-right', 14)}</span>
    </a>
  )
}

export function RewriteCard({ rewrite }: { rewrite: ProfileRewrite }) {
  const [copied, setCopied] = useState(false)
  const copyText = `${rewrite.headlineAfter}\n\n• ${rewrite.bulletAfter}`
  return (
    <div className="rmRewriteCard">
      <div className="rmRewriteRow">
        <small>Before</small>
        <span>{rewrite.headlineBefore}</span>
      </div>
      <div className="rmRewriteRow after">
        <small>Suggested headline</small>
        <strong>{rewrite.headlineAfter}</strong>
      </div>
      {rewrite.bulletAfter && (
        <div className="rmRewriteRow after">
          <small>Experience bullet</small>
          <span>{rewrite.bulletAfter}</span>
        </div>
      )}
      <button
        type="button"
        className="rmCopyBtn"
        onClick={() => {
          navigator.clipboard?.writeText(copyText).catch(() => {})
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        }}
      >
        {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}
      </button>
    </div>
  )
}

export function RoadmapView({ p, roadmap }: { p: Phone; roadmap: CareerRoadmap }) {
  const [growing, setGrowing] = useState(false)
  const doneIds = p.completedNodes
  const nodes = roadmap.nodes.slice(0, 4)
  const waves = p.treeWave
  // Each first-level branch is a lineage: its first step, then the steps grown after it. Only the last step can grow.
  const chain = (lineage: number) => [nodes[lineage].id, ...p.grown.filter((g) => g.lineage === lineage).sort((a, b) => a.wave - b.wave).map((g) => g.id)]
  const leafOf = (lineage: number) => chain(lineage).at(-1)!
  const nodeById = (id: string): RoadmapNode => p.extraRoadmapNodes[id] ?? nodes.find((n) => n.id === id)!
  const growable = nodes.map((_, i) => i).filter((i) => doneIds.includes(leafOf(i)))
  const everyNode = [...nodes, ...p.grown.map((g) => nodeById(g.id))]
  const doneCount = everyNode.filter((n) => doneIds.includes(n.id)).length

  function openChatNow() {
    p.activeChat = 'routes'
    p.chatSlideIn = true
    p.go('Routes')
  }

  async function growNextBranches() {
    if (growing || !growable.length) return
    setGrowing(true)
    const waveNum = p.treeWave + 2
    const added: { id: string; parentId: string; lineage: number; wave: number }[] = []
    for (const lineage of growable) {
      const parentId = leafOf(lineage)
      const node = nodeById(parentId)
      let nextNode: RoadmapNode = {
        ...node,
        id: `${nodes[lineage].id}-w${waveNum}` as RoadmapNode['id'],
        label: node.kind === 'build'
          ? `Build demo ${waveNum}`
          : node.kind === 'learn'
            ? `Read one more article`
            : node.kind === 'profile'
              ? `Share your work`
              : `Meet a second peer`,
        title: `Next step after “${node.label}”`,
        summary: `You completed “${node.label}”. Build momentum by turning what you learned into visible proof for ${roadmap.destinationLabel} teams.`,
        microSteps: [
          `Write 3 bullet points on what changed since completing “${node.label}”.`,
          `Share your progress privately in My journal or with a peer in Community.`,
        ],
      }
      if (node.kind === 'learn' || node.kind === 'profile') {
        try {
          const skill = node.kind === 'learn' ? 'radar' : 'profile'
          const res = await post(p, '/api/community/skill', {
            skill,
            prompt: skill === 'radar'
              ? `I finished "${node.title}". Find one next-level practical article for moving into ${roadmap.destinationLabel}.`
              : `I finished "${node.title}". Suggest a sharper LinkedIn positioning update for ${roadmap.destinationLabel}.`,
            history: [],
            context: JSON.stringify({ ...communityContext(p), callId: p.callId, campus: !!p.circle.school }),
          }, 28000)
          const data = await res.json().catch(() => ({}))
          if (res.ok && data.reply && data.mode !== 'offline' && data.mode !== 'unverified') {
            nextNode = {
              ...nextNode,
              // the label stays the short plain one: an article's title cut at 32 characters ended mid-word
              title: data.resource?.title || nextNode.title,
              summary: data.reply,
              resource: data.resource ?? nextNode.resource,
              profileRewrite: data.profileRewrite ?? nextNode.profileRewrite,
            }
          }
        } catch { /* fallback nextNode ready */ }
      }
      // The finished step stays done; the new step is its own node, hanging from it.
      p.extraRoadmapNodes[nextNode.id] = nextNode
      added.push({ id: nextNode.id, parentId, lineage, wave: p.treeWave + 1 })
    }
    p.grown.push(...added)
    p.treeWave += 1
    p.recordAction(`Grew next roadmap branches (wave ${p.treeWave + 1})`)
    setGrowing(false)
    p.persist()
    p.notify('Your route grew new branches')
  }

  const destPill = <div className="rmDestPill"><Sparkles size={13} /> {roadmap.destinationLabel}</div>

  return (
    <div className="rmWrap">
      <div className="rmHead">
        <strong className="wordmark">
          <RoutesLogo /> Routes
        </strong>
        <span className="rmChip">
          <span className="rmChipDot" aria-hidden="true" />
          {doneCount > 0 ? `${doneCount} of ${everyNode.length} done` : 'Your route'}
        </span>
      </div>

      <div className="rmTitle">
        <h1>{roadmap.headline}</h1>
        <p>Choose a step to see what to do next</p>
      </div>

      <div className="rmGraphBox">
        <svg className="rmSvg" preserveAspectRatio="none" viewBox="0 0 360 426" aria-hidden="true">
          <path className="rmGreyLine" d="M180 26 C166 70 108 86 84 140" />
          <path className="rmGreyLine" d="M180 26 C172 72 144 92 132 140" />
          <path className="rmGreyLine" d="M180 26 C188 72 216 92 228 140" />
          <path className="rmGreyLine" d="M180 26 C194 70 252 86 276 140" />
          <path className="rmMainLine" d="M180 26 C180 60 162 86 173 114 C178 124 180 134 180 140" />
          <line className="rmBar" x1="46" y1="142" x2="314" y2="142" />
          {waves === 0 && <path className="rmSynapse" d="M86 226 Q180 250 274 236 M274 236 Q180 280 86 324 M86 324 Q180 352 274 334 M86 334 Q124 388 180 404 M274 344 Q236 388 180 404" />}
          {[
            'M180 146 C170 176 114 170 84 202',
            'M180 146 C190 178 246 174 276 204',
            'M180 146 C172 214 128 248 86 306',
            'M180 146 C188 218 232 254 274 306',
          ].map((d,i) => (
            <g key={d}>
              <path d={d} className={`rmBranch d${i} ${doneIds.includes(nodes[i]?.id) ? 'done' : ''}`} />
              <path d={d} className={`rmBranchFlow d${i}`} />
            </g>
          ))}
        </svg>
        <span className="rmStart" aria-hidden="true" />
        <div className="rmOriginBadge">
          <strong>{roadmap.originLabel}</strong>
          <small>{roadmap.originSub}</small>
        </div>
        {/* The call joins the route when it has happened: before that the route goes from where they are to its steps. */}
        {roadmap.callLabel && (
          <div className="rmCallPill">
            {icon('circle-check', 13)} {roadmap.callLabel}
          </div>
        )}

        {nodes.map((node, i) => {
          const isDone = doneIds.includes(node.id)
          return (
            <button
              key={node.id}
              type="button"
              className={`rmNodeBtn n${i} ${isDone ? 'done' : ''}`}
              data-act={`roadmap:${node.id}`}
              onClick={() => p.openSheet('roadmap:' + node.id)}
            >
              <span className="rmNodeTop">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {nodeIcon(node.kind)} {node.kind === 'community' ? 'Connect' : node.kind}
                </span>
                {isDone && <Check size={13} />}
              </span>
              <strong>{node.label}</strong>
            </button>
          )
        })}
        {waves === 0 && destPill}
      </div>

      {Array.from({ length: waves }, (_, w) => w + 1).map((wave) => {
        const items = p.grown.filter((g) => g.wave === wave).sort((a, b) => a.lineage - b.lineage)
        const cols = new Set(items.map((g) => g.lineage % 2))
        return (
          <div key={wave} className="rmWave" data-wave={wave}>
            {/* The same trunk and curves as the first tree: the call's branches keep growing from where they ended. */}
            <svg className="rmWaveSvg" preserveAspectRatio="none" viewBox="0 0 360 44" aria-hidden="true">
              <path className="rmMainLine" d="M180 0 L180 14" />
              <line className="rmBar" x1="86" y1="14" x2="274" y2="14" />
              {cols.has(0) && <path className={`rmBranch ${wave === waves ? 'fresh' : 'done'}`} d="M180 14 C170 24 100 22 86 44" />}
              {cols.has(1) && <path className={`rmBranch ${wave === waves ? 'fresh' : 'done'}`} d="M180 14 C190 24 260 22 274 44" />}
            </svg>
            <div className="rmWaveGrid">
              {items.map((g) => {
                const node = nodeById(g.id)
                const parent = nodeById(g.parentId)
                const isDone = doneIds.includes(node.id)
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`rmNodeBtn rmGrown ${isDone ? 'done' : ''} ${wave === waves ? 'fresh' : ''}`}
                    style={{ gridColumn: (g.lineage % 2) + 1 }}
                    data-act={`roadmap:${node.id}`}
                    onClick={() => p.openSheet('roadmap:' + node.id)}
                  >
                    <span className="rmNodeTop">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {nodeIcon(node.kind)} {node.kind === 'community' ? 'Connect' : node.kind}
                      </span>
                      {isDone && <Check size={13} />}
                    </span>
                    <strong>{node.label}</strong>
                    <small className="rmAfter">↳ after “{parent.label}”</small>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      {waves > 0 && <div className="rmWave rmWaveEnd">{destPill}</div>}

      {growable.length > 0 && (
        <button
          type="button"
          className="rmGrowBtn"
          data-act="growSeekerTree"
          disabled={growing}
          onClick={() => void growNextBranches()}
        >
          <RefreshCw size={14} /> {growing ? 'Growing next branches…' : 'Grow next branches'}
        </button>
      )}

      <div className="rmAutoHint">
        <button type="button" className="rmOpenChatBtn" data-act="openRoutesChat" onClick={openChatNow}>
          Open Routes Chat {icon('arrow-right', 17)}
        </button>
      </div>
    </div>
  )
}

export function roadmapNodeView(p: Phone, nodeId: string): View | undefined {
  const base = p.roadmap?.nodes.find((n) => n.id === nodeId)
  const node = base ?? (p.grown.some((g) => g.id === nodeId) ? p.extraRoadmapNodes[nodeId] : undefined)
  if (!node) return undefined
  const isDone = p.completedNodes.includes(node.id)
  return [
    node.label,
    <>
      <h2 style={{ marginTop: 0 }}>{node.title}</h2>
      <p>{node.summary}</p>
      <div className="rmSheetWhy">
        <small>From your call</small>
        {node.whyFromCall}
      </div>
      {node.microSteps.length > 0 && (
        <ul className="rmChecklist">
          {node.microSteps.map((s) => <li key={s}>{s}</li>)}
        </ul>
      )}
      {node.resource && <ResourceCard resource={node.resource} />}
      {node.profileRewrite && <RewriteCard rewrite={node.profileRewrite} />}
      {node.kind === 'community' && (() => {
        const peerId = node.communityPeerId ?? 3
        const peer = p.members[peerId]
        if (!peer) return null
        return (
          <div className="row rmMember">
            {avatar(p, peerId, 40)}
            <span className="identity">
              <strong>{peer.name}</strong>
              <small>{peer.role}</small>
            </span>
            {p.state.contacts?.[peerId]
              ? action(p, `peerChat:${peerId}`, 'Message', 'send', 'secondary')
              : action(p, `match:${peerId}`, 'Meet', 'arrow-right', 'secondary')}
          </div>
        )
      })()}
      <button
        type="button"
        className={isDone ? 'secondary' : 'primary'}
        data-act={`toggleNode:${node.id}`}
        onClick={() => p.toggleNodeDone(node.id)}
      >
        {isDone ? 'Undo completion' : 'Mark as done'} {!isDone && icon('check', 17)}
      </button>
      <button
        type="button"
        className="secondary"
        data-act={`askAboutNode:${node.id}`}
        onClick={() => {
          p.pendingAgentPrompt = `Help me with "${node.title}" from my route.`
          p.activeChat = 'routes'
          p.chatSlideIn = true
          p.go('Routes')
        }}
      >
        Talk with Routes about this {icon('sparkles', 16)}
      </button>
    </>,
  ]
}
