// Dynamic post-call community bootstrapper for feat/comunidad-demo.
// Loads the REAL person's profile from their Routes interview, call, feedback and analysis
// (never hardcoded Paquita or María). For mentors, runs the live Routes mentor interview first
// to gather context about the mentor's path and what they help with, then generates their
// personalized mentor community UI.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { PhoneApp } from './App'
import { buildCampusCircle, buildStudentRoadmap } from './campusMode'
import { RoadmapThinking } from './RoadmapView'
import { RoutesLogo } from './RoutesLogo'
import { postAuthed, postPublic, saveAuthSession, served, useLocalCall } from './api'
import type { CareerRoadmap, Circle } from './data'
import { Phone } from './phone'
import { icon } from './ui'
import './personalized.css'

type Turn = { role: 'agent' | 'seeker'; text: string }

type RecentSession = {
  id: string
  name: string
  currentRole: string
  goal: string
  mentorId?: string
  mentorName?: string
  mentorToken?: string
  hasCall: boolean
  hasAnalysis: boolean
}

type MentorInterviewState = {
  mentorToken?: string
  mentorName: string
  seeker: { startsAs: string; goal: string; question: string }
  callStatus: 'accepted' | 'scheduled' | 'met'
  interview: Turn[]
}

type ScreenState =
  | { kind: 'loading'; title: string; detail: string; isSeekerRoadmap?: boolean }
  | { kind: 'ready'; phone: Phone; role: 'seeker' | 'mentor'; source: 'claude' | 'profile'; mentorToken?: string }
  | { kind: 'mentor_interview'; data: MentorInterviewState }
  | { kind: 'entry'; recentSessions: RecentSession[]; error?: string }

function buildPhone(circle: Circle, role: 'seeker' | 'mentor', params: URLSearchParams, roadmap?: CareerRoadmap) {
  const phone = new Phone(false, 'worker', circle, role, roadmap)
  if (role === 'seeker' && roadmap) {
    // Jump directly into the animated vertical Logo-Graph Roadmap after the call (skip old reflection sheet).
    phone.state.reflection = { takeaway: '', rating: '', deferred: false }
    phone.state.inCircle = true
    phone.page = params.has('qa') ? 'Q/A' : params.has('preview') ? 'Home' : params.has('chat') ? 'Routes' : 'Roadmap'
    return phone
  }
  // Mentor lands straight on the post-call invitation ("Want to join Routes?"),
  // unless they already joined earlier on this device.
  if (role === 'mentor' && !params.has('preview')) {
    phone.state.reflection = { takeaway: '', rating: '', deferred: false }
    if (phone.hasCircle()) phone.page = params.has('qa') ? 'Q/A' : 'MentorHome'
    return phone
  }
  if (params.has('preview')) phone.act('joinAfterCall')
  if (phone.hasCircle()) phone.page = params.has('qa') ? 'Q/A' : role === 'mentor' ? 'MentorHome' : 'Home'
  return phone
}

function MentorInterviewView({
  initial,
  onReady,
  onBack,
}: {
  initial: MentorInterviewState
  onReady: (circle: Circle, source: 'claude' | 'profile', mentorToken?: string) => void
  onBack?: () => void
}) {
  const [turns, setTurns] = useState<Turn[]>(initial.interview)
  const [draft, setDraft] = useState('')
  const [mentorName, setMentorName] = useState(initial.mentorName)
  const [seekerStartsAs, setSeekerStartsAs] = useState(initial.seeker.startsAs)
  const [seekerGoal, setSeekerGoal] = useState(initial.seeker.goal)
  const [started, setStarted] = useState(!!initial.mentorToken || initial.interview.length > 0)
  const [busy, setBusy] = useState(false)
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState('')
  const logRef = useRef<HTMLDivElement>(null)
  const autoStarted = useRef(false)

  useLayoutEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [turns.length, busy])

  const sendTurn = useCallback(
    async (history: Turn[], end = false) => {
      setBusy(true)
      setError('')
      try {
        if (initial.mentorToken) {
          const res = await postPublic('/api/mentor/room/turn', {
            t: initial.mentorToken,
            kind: 'interview',
            history,
            end,
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error || 'Could not reach Routes')
          const nextTurns: Turn[] = data.room?.interview ?? [...history, { role: 'agent', text: data.reply }]
          setTurns(nextTurns)
          if (data.done || data.room?.interviewDone) {
            setBuilding(true)
            const bootRes = await postPublic('/api/mentor/community-bootstrap', {
              t: initial.mentorToken,
              refresh: true,
            })
            const boot = await bootRes.json().catch(() => ({}))
            if (!bootRes.ok || boot.status !== 'ready') throw new Error(boot.error || 'Could not build your community yet')
            onReady(boot.circle, boot.source, initial.mentorToken)
          }
        } else {
          const res = await postAuthed('/api/community/mentor-interview', {
            history,
            end,
            mentorName: mentorName.trim() || undefined,
            seekerStartsAs: seekerStartsAs.trim() || undefined,
            seekerGoal: seekerGoal.trim() || undefined,
            reset: history.length === 0,
          }, 35000)
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error || 'Could not reach Routes')
          setTurns(data.interview ?? [...history, { role: 'agent', text: data.reply }])
          if (data.done && data.bootstrap?.status === 'ready') {
            setBuilding(true)
            onReady(data.bootstrap.circle, data.bootstrap.source)
          }
        }
      } catch (e) {
        setBuilding(false)
        setError(e instanceof Error ? e.message : 'Something went wrong')
      } finally {
        setBusy(false)
      }
    },
    [initial.mentorToken, mentorName, seekerStartsAs, seekerGoal, onReady],
  )

  // Auto-open the mentor interview with Routes' first greeting when launched from a mentor link.
  useEffect(() => {
    if (started && turns.length === 0 && !autoStarted.current) {
      autoStarted.current = true
      void sendTurn([], false)
    }
  }, [started, turns.length, sendTurn])

  const mentorReplies = turns.filter((t) => t.role === 'seeker').length

  if (building) {
    return (
      <div id="app" className="career">
        <main id="screen">
          <div className="pzScreen">
            <div className="pzTop">
              <strong className="pzBrand"><RoutesLogo /> Routes</strong>
              <span className="pzPill">Mentor community</span>
            </div>
            <div className="pzLoading">
              <div className="pzPulse"><RoutesLogo /></div>
              <h1>Building your community…</h1>
              <p>Routes is turning your path and what you help with into a personalized space for you.</p>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (!started) {
    return (
      <div id="app" className="career">
        <main id="screen">
          <div className="pzScreen">
            <div className="pzTop">
              <strong className="pzBrand"><RoutesLogo /> Routes</strong>
              <span className="pzPill">Mentor setup</span>
            </div>
            <div className="pzHero">
              <h1>Tell Routes about your path</h1>
              <p>Routes will ask you 3–4 quick questions about your career move and who you like helping, then generate your personalized mentor community.</p>
            </div>
            <form
              className="pzCard pzForm"
              onSubmit={(e) => {
                e.preventDefault()
                setStarted(true)
              }}
            >
              <label>
                Your first name
                <input
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Carlos"
                  value={mentorName}
                  onChange={(e) => setMentorName(e.target.value)}
                  required
                />
              </label>
              <label>
                Who did you just speak with? (optional)
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Aeronautical engineer"
                  value={seekerStartsAs}
                  onChange={(e) => setSeekerStartsAs(e.target.value)}
                />
              </label>
              <label>
                Role they’re aiming for (optional)
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Forward Deployed Engineer"
                  value={seekerGoal}
                  onChange={(e) => setSeekerGoal(e.target.value)}
                />
              </label>
              <button className="primary" type="submit" data-act="startMentorInterview">
                Start interview with Routes {icon('arrow-right', 17)}
              </button>
              {onBack && (
                <button type="button" className="link" onClick={onBack}>
                  Back
                </button>
              )}
            </form>
          </div>
        </main>
      </div>
    )
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    const next: Turn[] = [...turns, { role: 'seeker', text }]
    setTurns(next)
    void sendTurn(next, false)
  }

  return (
    <div id="app" className="career routing">
      <main id="screen">
        <div className="pzChat">
          <div className="chatTop row rtTop">
            <RoutesLogo />
            <span className="identity">
              <strong>Routes mentor interview</strong>
              <small>{mentorName ? `Building ${mentorName}’s community` : 'Getting to know your path'}</small>
            </span>
          </div>
          {(seekerStartsAs || seekerGoal) && (
            <div className="pzChatContext">
              After your call with someone moving {seekerStartsAs ? `from ${seekerStartsAs} ` : ''}
              {seekerGoal ? `toward ${seekerGoal}` : ''}. Tell Routes about your path to personalize your community.
            </div>
          )}
          <div className="log" role="log" aria-label="Routes mentor interview" ref={logRef}>
            {turns.map((t, i) => (
              <div key={i} className={'bubble' + (t.role === 'seeker' ? ' mine' : '')}>
                {t.text}
              </div>
            ))}
            {busy && <div className="bubble" role="status">Thinking…</div>}
            {error && <p className="pzError">{error}</p>}
          </div>
          <div className="pzChatFoot">
            {mentorReplies >= 1 && (
              <button
                type="button"
                className="secondary"
                data-act="finishMentorInterview"
                disabled={busy}
                onClick={() => void sendTurn(turns, true)}
              >
                Finish &amp; generate my community {icon('sparkles', 16)}
              </button>
            )}
            <form onSubmit={handleSubmit}>
              <div className="composer">
                <textarea
                  aria-label="Your answer to Routes"
                  rows={1}
                  maxLength={1500}
                  placeholder="Tell Routes about your career path…"
                  value={draft}
                  disabled={busy}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      handleSubmit(e)
                    }
                  }}
                />
                <button aria-label="Send" disabled={busy || !draft.trim()}>
                  {icon('send', 20)}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  )
}

export function PersonalizedApp() {
  const params = new URLSearchParams(location.search)
  const mentorTokenParam = params.get('mentor') || ''
  const isStudentMode = params.has('student') || params.get('role') === 'student'
  const isAlumniMode = params.has('alumni') || params.get('role') === 'alumni'
  const isCampusMode = isStudentMode || isAlumniMode
  const roleParam: 'seeker' | 'mentor' = isAlumniMode || params.get('role') === 'mentor' ? 'mentor' : 'seeker'

  const [state, setState] = useState<ScreenState>(() => {
    if (isCampusMode) {
      const circle = buildCampusCircle(roleParam)
      const roadmap = roleParam === 'seeker' ? buildStudentRoadmap() : undefined
      return {
        kind: 'ready',
        phone: buildPhone(circle, roleParam, params, roadmap),
        role: roleParam,
        source: 'profile',
      }
    }
    return {
      kind: 'loading',
      title: mentorTokenParam || roleParam === 'mentor' ? 'Wrapping up your call…' : 'Thinking your ideal route…',
      detail: mentorTokenParam || roleParam === 'mentor' ? 'Preparing your Routes invitation.' : 'Checking your next steps and resources.',
      isSeekerRoadmap: !mentorTokenParam && roleParam !== 'mentor',
    }
  })
  // Play the full post-call sequence even when the demo cache resolves immediately.
  // The timer runs alongside bootstrap, never after it.
  const [introPlaying, setIntroPlaying] = useState(() =>
    !isCampusMode && roleParam === 'seeker' && !mentorTokenParam && !['qa', 'preview', 'chat'].some(key => params.has(key))
    && !!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches)
  useEffect(() => {
    if (!introPlaying) return
    const timer = window.setTimeout(() => setIntroPlaying(false), 3500)
    return () => window.clearTimeout(timer)
  }, [introPlaying])

  const [showEntry, setShowEntry] = useState(() => params.has('setup'))
  const [showManual, setShowManual] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualRole, setManualRole] = useState('')
  const [manualGoal, setManualGoal] = useState('')
  const [manualMentor, setManualMentor] = useState('')
  const [manualNotes, setManualNotes] = useState('')

  const openReady = useCallback(
    (circle: Circle, role: 'seeker' | 'mentor', source: 'claude' | 'profile', mentorToken?: string, roadmap?: CareerRoadmap) => {
      const p = buildPhone(circle, role, new URLSearchParams(location.search), roadmap)
      p.mentorToken = role === 'mentor' ? mentorToken : undefined
      setState({ kind: 'ready', phone: p, role, source, mentorToken: p.mentorToken })
    },
    [],
  )

  const bootstrap = useCallback(async () => {
    if (!served()) {
      setState({
        kind: 'entry',
        recentSessions: [],
        error: 'Open this demo from the Routes server (http://localhost:5187/community/) so Routes can read your interview and call.',
      })
      return
    }
    try {
      if (mentorTokenParam) {
        const res = await postPublic('/api/mentor/community-bootstrap', { t: mentorTokenParam })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not load mentor room')
        if (data.status === 'needs_mentor_interview') {
          setState({
            kind: 'mentor_interview',
            data: {
              mentorToken: data.mentorToken,
              mentorName: data.mentorName || '',
              seeker: data.seeker || { startsAs: '', goal: '', question: '' },
              callStatus: data.callStatus || 'met',
              interview: data.interview || [],
            },
          })
          return
        }
        if (data.status === 'ready') {
          openReady(data.circle, 'mentor', data.source, mentorTokenParam)
          return
        }
      }

      const res = await postAuthed('/api/community/bootstrap', { role: roleParam }, 80000)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not load your community')
      if (data.status === 'ready') {
        openReady(data.circle, data.role, data.source, data.mentorToken, data.roadmap)
        return
      }
      if (data.status === 'needs_mentor_interview') {
        setState({
          kind: 'mentor_interview',
          data: {
            mentorName: data.mentorName || '',
            seeker: data.seeker || { startsAs: '', goal: '', question: '' },
            callStatus: data.callStatus || 'met',
            interview: data.interview || [],
          },
        })
        return
      }
      const recent: RecentSession[] = data.recentSessions ?? []
      const call = recent.find(session => session.hasCall)
      if (!mentorTokenParam && call) {
        await openLocalSession(call, roleParam, true)
        return
      }
      setState({ kind: 'entry', recentSessions: recent })
    } catch (e) {
      setState({
        kind: 'entry',
        recentSessions: [],
        error: e instanceof Error ? e.message : 'Could not reach Routes server',
      })
    }
  }, [mentorTokenParam, roleParam, openReady])

  const started = useRef(false)
  useEffect(() => {
    if (started.current || isCampusMode) return
    started.current = true
    void bootstrap()
  }, [bootstrap, isCampusMode])

  async function openLocalSession(session: RecentSession, asRole: 'seeker' | 'mentor', automatic = false) {
    if (asRole === 'mentor' && session.mentorToken) {
      setState({ kind: 'loading', title: 'Opening mentor interview…', detail: 'Loading the call context for the mentor.' })
      const res = await postPublic('/api/mentor/community-bootstrap', { t: session.mentorToken })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.status === 'needs_mentor_interview') {
        setState({
          kind: 'mentor_interview',
          data: {
            mentorToken: data.mentorToken,
            mentorName: data.mentorName || session.mentorName || '',
            seeker: data.seeker || { startsAs: session.currentRole, goal: session.goal, question: '' },
            callStatus: data.callStatus || 'met',
            interview: data.interview || [],
          },
        })
        return
      }
      if (res.ok && data.status === 'ready') {
        openReady(data.circle, 'mentor', data.source, session.mentorToken)
        return
      }
    }
    setState({ kind: 'loading', title: 'Thinking your ideal route…', detail: `Checking the resources from your call with ${session.mentorName || "your mentor"}.`, isSeekerRoadmap: true })
    const useRes = await postAuthed('/api/community/use-session', { targetId: session.id })
    const used = await useRes.json().catch(() => ({}))
    if (useRes.ok && used.token) {
      if (automatic) useLocalCall(used.token)
      else saveAuthSession(used.token, used.account)
      const bootRes = await postAuthed('/api/community/bootstrap', { role: 'seeker' }, 80000)
      const boot = await bootRes.json().catch(() => ({}))
      if (bootRes.ok && boot.status === 'ready') {
        openReady(boot.circle, 'seeker', boot.source, boot.mentorToken, boot.roadmap)
        return
      }
    }
    setState({ kind: 'entry', recentSessions: [], error: 'Could not open that session.' })
  }

  async function submitManualSeeker(e: FormEvent) {
    e.preventDefault()
    if (!manualRole.trim() || !manualGoal.trim()) return
    setState({
      kind: 'loading',
      title: 'Thinking your ideal route…',
      detail: `Mapping your route from ${manualRole.trim()} to ${manualGoal.trim()} with live web research.`,
      isSeekerRoadmap: true,
    })
    try {
      const res = await postAuthed('/api/community/bootstrap', {
        role: 'seeker',
        manual: {
          name: manualName.trim() || 'You',
          currentRole: manualRole.trim(),
          targetRole: manualGoal.trim(),
          mentorName: manualMentor.trim() || 'Your mentor',
          callNotes: manualNotes.trim(),
        },
        refresh: true,
      }, 80000)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.status !== 'ready') throw new Error(data.error || 'Could not generate community')
      openReady(data.circle, 'seeker', data.source, data.mentorToken, data.roadmap)
    } catch (err) {
      setState({
        kind: 'entry',
        recentSessions: [],
        error: err instanceof Error ? err.message : 'Could not generate community',
      })
    }
  }

  if (introPlaying && ((state.kind === 'ready' && state.phone.roadmap) ||
    (state.kind === 'loading' && state.isSeekerRoadmap))) return <RoadmapThinking />

  if (state.kind === 'ready') {
    return <PhoneApp phone={state.phone} />
  }

  if (state.kind === 'mentor_interview') {
    return (
      <MentorInterviewView
        initial={state.data}
        onReady={(circle, source, token) => openReady(circle, 'mentor', source, token)}
        onBack={() => {
          setShowEntry(true)
          setState({ kind: 'entry', recentSessions: [] })
        }}
      />
    )
  }

  if (state.kind === 'loading') {
    if (state.isSeekerRoadmap) return <RoadmapThinking />
    return (
      <div id="app" className="career">
        <main id="screen">
          <div className="pzScreen">
            <div className="pzTop">
              <strong className="pzBrand"><RoutesLogo /> Routes</strong>
              <span className="pzPill">Community</span>
            </div>
            <div className="pzLoading" role="status">
              <div className="pzPulse"><RoutesLogo /></div>
              <h1>{state.title}</h1>
              <p>{state.detail}</p>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (!showEntry && (roleParam === 'mentor' || mentorTokenParam)) {
    return (
      <div id="app" className="career">
        <main id="screen" className="pzScreen">
          <strong className="wordmark"><RoutesLogo /> Routes</strong>
          <div className="pzLoading" role="status">
            <h1>{state.error ? 'Couldn’t load your post-call space' : 'No call yet'}</h1>
            <p>{state.error || 'Your post-call invitation will appear here right after a call ends.'}</p>
            <button className="primary" onClick={() => location.reload()}>Reload</button>
            <button type="button" className="link" data-act="openSetup" onClick={() => setShowEntry(true)}>
              Set up manually
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (!showEntry && roleParam === 'seeker' && !mentorTokenParam) {
    return (
      <div id="app" className="career">
        <main id="screen" className="pzScreen">
          <strong className="wordmark"><RoutesLogo /> Routes</strong>
          <div className="pzLoading" role="status">
            <h1>{state.error ? 'Couldn’t load your roadmap' : 'No call yet'}</h1>
            <p>{state.error || 'Your roadmap will appear here after your first demo call.'}</p>
            <button className="primary" onClick={() => location.reload()}>Reload roadmap</button>
            <a className="secondary" href="/comunidad/">Start Routes interview</a>
            <button type="button" className="link" data-act="openSetup" onClick={() => setShowEntry(true)}>
              Enter call details manually
            </button>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div id="app" className="career">
      <main id="screen">
        <div className="pzScreen">
          <div className="pzTop">
            <strong className="pzBrand"><RoutesLogo /> Routes</strong>
            <span className="pzPill">Personalized demo</span>
          </div>
          <div className="pzHero">
            <h1>Your community, built from your call</h1>
            <p>Routes generates this space from your actual interview, call and feedback — never generic profiles.</p>
          </div>
          {state.error && <p className="pzError">{state.error}</p>}

          {state.recentSessions.length > 0 && (
            <div className="pzCard">
              <h2>Recent calls on this server</h2>
              {state.recentSessions.map((s) => (
                <div key={s.id} className="pzCard" style={{ padding: 12 }}>
                  <strong>{s.name} · {s.currentRole} → {s.goal}</strong>
                  <p>{s.mentorName ? `Call with ${s.mentorName}` : 'Interview completed'}</p>
                  <div className="pzRowActions">
                    <button className="primary" data-act="openSeekerSession" onClick={() => void openLocalSession(s, 'seeker')}>
                      Open as {s.name}
                    </button>
                    {s.mentorToken && (
                      <button className="secondary" data-act="openMentorSession" onClick={() => void openLocalSession(s, 'mentor')}>
                        Open as {s.mentorName || 'mentor'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pzCard">
            <h2>I’m changing career (Seeker)</h2>
            <p>Finished a Routes interview and call? Your profile loads automatically when you continue from the Routes app, or enter your call details below.</p>
            {!showManual ? (
              <div className="pzRowActions">
                <a className="primary" href="/comunidad/">Start Routes interview</a>
                <button className="secondary" data-act="openManualSeeker" onClick={() => setShowManual(true)}>
                  Enter my call context
                </button>
              </div>
            ) : (
              <form className="pzForm" onSubmit={submitManualSeeker}>
                <label>
                  Your first name
                  <input type="text" maxLength={60} placeholder="e.g. Javier" value={manualName} onChange={(e) => setManualName(e.target.value)} required />
                </label>
                <label>
                  Your current role
                  <input type="text" maxLength={120} placeholder="e.g. Aeronautical engineer" value={manualRole} onChange={(e) => setManualRole(e.target.value)} required />
                </label>
                <label>
                  Where you want to move
                  <input type="text" maxLength={120} placeholder="e.g. Forward Deployed Engineer in AI" value={manualGoal} onChange={(e) => setManualGoal(e.target.value)} required />
                </label>
                <label>
                  Mentor you spoke with
                  <input type="text" maxLength={60} placeholder="e.g. Elena" value={manualMentor} onChange={(e) => setManualMentor(e.target.value)} />
                </label>
                <label>
                  What came out of your call / feedback
                  <textarea maxLength={600} placeholder="What advice or next step did they give you?" value={manualNotes} onChange={(e) => setManualNotes(e.target.value)} />
                </label>
                <button className="primary" type="submit" data-act="generateSeekerCommunity">
                  Generate my community {icon('sparkles', 17)}
                </button>
              </form>
            )}
          </div>

          <div className="pzCard">
            <h2>I’m a mentor</h2>
            <p>Routes interviews you briefly about your career move and how you help, then builds a community tailored to your experience.</p>
            <button
              className="secondary"
              data-act="enterAsMentor"
              onClick={() =>
                setState({
                  kind: 'mentor_interview',
                  data: {
                    mentorName: '',
                    seeker: { startsAs: '', goal: '', question: '' },
                    callStatus: 'met',
                    interview: [],
                  },
                })
              }
            >
              Interview with Routes as mentor {icon('arrow-right', 17)}
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}
