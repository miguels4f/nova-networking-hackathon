// The demo of what happens after the call, for one person changing career: a guide for the
// presenter next to that person's phone. The phone is this same page in a frame (?phone, or
// <html data-worker> in the exported file). The guide taps the phone's own buttons, so every
// step shows the real screen. Nobody else has a phone here and nothing before the call is shown.
import { useEffect, useRef, useState } from 'react'
import { careerCircle, foundersDemo, mentorId, seekerId, type Circle } from './data'
import { RoutesLogo } from './RoutesLogo'
import './stage.css'

const first = (circle: Circle, id: number) => circle.members[id].first

// `act` is what the guide's button does on the phone: one of the phone's own actions, or
// 'note' for the private call note.
type Step = { part: string; act: string; button?: string; text: (c: Circle) => string }
const steps: Step[] = [
  {
    part: 'Call follow-up', act: 'note', button: 'Write the note',
    text: (c) => `${first(c, seekerId)} just finished the call with ${first(c, mentorId)}. First, a private note on what to remember. It never leaves this phone and ${first(c, mentorId)} is never told.`,
  },
  {
    part: 'Joining', act: 'joinAfterCall', button: 'Join',
    text: (c) => `Joining ${c.title} is ${first(c, seekerId)}’s own choice. The community opens on one member Routes recommends meeting first.`,
  },
  {
    part: 'People', act: 'page:People',
    text: (c) => `Inside the community, ${first(c, seekerId)} sees who else is on the same road and who already made it.`,
  },
  {
    part: 'Q/A', act: 'page:Q/A',
    text: (c) => `${first(c, seekerId)} asks the question that did not come up on the call. Routes looks for a similar one first, so members answer once for everyone after them.`,
  },
  {
    part: 'Messages', act: 'page:Messages',
    text: (c) => `${first(c, mentorId)} stays pinned at the top. ${first(c, seekerId)} writes back to keep the conversation going after the call.`,
  },
  {
    part: 'Routes', act: 'page:Routes',
    text: (c) => `The Routes agent turns the call into what to try next and who to talk to. It drafts, ${first(c, seekerId)} reviews and sends. It knows only what the community can already see.`,
  },
]
// These two steps happen once, so the guide moves on when its button has done them.
const once = ['note', 'joinAfterCall']

// The frame has the guide's origin (dev URL or srcdoc): tap the phone's own button, if it is on screen.
function tap(frame: HTMLIFrameElement | null, act: string) {
  try {
    const doc = frame?.contentDocument
    if (!doc) return false
    const find = (a: string) => doc.querySelector<HTMLElement>(`[data-act="${a}"]`)
    // The call note: fill in the demo example, then send the form.
    if (act === 'note') {
      const example = find('dbExample')
      if (!example) return false
      example.click()
      setTimeout(() => doc.querySelector<HTMLElement>('#dbReflect button.primary')?.click(), 60)
      return true
    }
    const target = find(act)
    if (target) return target.click(), true
    // People and Q/A live inside the community tab.
    const home = find('page:Home')
    if (!home) return false
    home.click()
    setTimeout(() => find(act)?.click(), 60)
    return true
  } catch {
    return false
  }
}

export function Stage({ source }: { source?: string }) {
  const [run, setRun] = useState(0)
  const [sure, setSure] = useState(false)
  const [step, setStep] = useState(0)
  const [hint, setHint] = useState('')
  const frame = useRef<HTMLIFrameElement>(null)
  const circle = careerCircle
  const [seeker, guide] = [circle.members[seekerId], circle.members[mentorId]]
  // Vite dev serves separate modules, so the frame loads this page again as the phone.
  const phone = source ? undefined : location.href.split(/[?#]/)[0] + '?phone' + (foundersDemo ? '' : '&clinical')

  useEffect(() => {
    // The green theme of the career scenarios; the class keeps its first name.
    document.body.classList.add('stage', 'guided', 'founders')
    document.title = 'Routes · After the call'
  }, [])
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 3000)
    return () => clearTimeout(timer)
  }, [sure])
  useEffect(() => {
    if (!hint) return
    const timer = setTimeout(() => setHint(''), 3200)
    return () => clearTimeout(timer)
  }, [hint])
  // Arrow keys move through the guide. Typing happens inside the phone's frame, which keeps its own keys.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return
      if (e.key === 'ArrowRight') setStep((s) => Math.min(s + 1, steps.length - 1))
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(s - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A new frame is a new phone: its state lives in memory only.
  function restart() {
    if (!sure) return setSure(true)
    setSure(false)
    setStep(0)
    setHint('')
    setRun(run + 1)
  }
  function open() {
    const { act } = steps[step]
    if (tap(frame.current, act)) {
      if (once.includes(act)) setStep(step + 1)
    } else setHint(act === 'note' ? 'The note is already written. Restart to see it again.' : act === 'joinAfterCall' ? 'Write the note first.' : 'Join the community on the phone first.')
  }

  const current = steps[step]
  return (
    <div className="demo guided solo">
      <aside className="sg-guide" aria-label="Demo guide">
        <div className="sg-brand">
          <RoutesLogo /><span>Routes</span>
          <button className="sg-before" onClick={restart}>{sure ? 'Sure?' : 'Restart'}</button>
        </div>
        <div className="sg-cast">
          <div className="sg-pair on sg-person">
            <span className="sg-pairTitle">After the call · Career change</span>
            <b>{seeker.name}</b>
            <span>{seeker.role} → {circle.goal}</span>
            <span>Just talked to {guide.name}, {guide.role}</span>
          </div>
        </div>
        <ol className="sg-steps">
          {steps.map((s, i) => (
            <li key={s.part}>
              <button aria-current={step === i ? 'step' : undefined} className={i < step ? 'done' : undefined} onClick={() => setStep(i)}>
                <span className="sg-num">{i + 1}</span>{s.part}
              </button>
            </li>
          ))}
        </ol>
        <div className="sg-card" aria-live="polite">
          <span className="sg-who">{seeker.first}’s phone</span>
          <div className="sg-text">{current.text(circle)}</div>
          <div className="sg-actions">
            <button onClick={() => setStep(Math.max(step - 1, 0))} disabled={step === 0} aria-label="Previous part">←</button>
            <button className="sg-open" onClick={open}>{current.button ?? 'Open ' + current.part}</button>
            <button onClick={() => setStep(Math.min(step + 1, steps.length - 1))} disabled={step === steps.length - 1} aria-label="Next part">→</button>
          </div>
          {hint && <div className="sg-hint" role="status">{hint}</div>}
        </div>
      </aside>
      <div className="sg-stage">
        <div className="phones" key={run}>
          <div className="sg-phone active">
            <div className="sg-tag"><span className="sg-dot" /><b>{seeker.first}</b><span>{seeker.role}</span></div>
            <iframe title={seeker.first} name="Member" src={phone} srcDoc={source} className="active" ref={frame} />
          </div>
        </div>
      </div>
    </div>
  )
}
