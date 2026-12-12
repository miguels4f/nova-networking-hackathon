import { BeforeCall } from './BeforeCall'
// The paired demo: the seeker's phone and the mentor's phone side by side. Each phone is this
// same page in a frame (?paired); the stage tells them which profile to show and passes
// along what the other person shared. Private notes never leave their own phone.
// With the founders flag (?founders or <html data-founders>) it becomes the guided Routes demo:
// the founders scenario first, a cast of all four roles and a walk through each part.
import { useEffect, useRef, useState } from 'react'
import { mentorId, scenarios, seekerId, type Circle } from './data'
import { RoutesLogo } from './RoutesLogo'
import './stage.css'

const founders = new URLSearchParams(location.search).has('founders') || document.documentElement.hasAttribute('data-founders')
// ?solo (the stage demo at /comunidad/?demo=1): the same guide with only the seeker's phone, for the pitch.
const solo = new URLSearchParams(location.search).has('solo')
// Classic order for Demo.html; the founders demo opens on its own scenario.
const order = founders ? [1, 0] : [0, 1]
const first = (circle: Circle, id: number) => circle.members[id].first
const label = (circle: Circle) => circle.title

// Which phone a step is about: 0 is the member's, 1 the mentor's, 2 both.
type Step = { part: string; phone: 0 | 1 | 2; act?: string; button?: string; text: (c: Circle) => string }
const fullSteps: Step[] = [
  {
    part: 'Call follow-up', phone: 2,
    text: (c) => `${first(c, seekerId)} and ${first(c, mentorId)} just finished their call. Each writes a private note that never leaves their phone, then they can join the community.`,
  },
  {
    part: 'Joining', phone: 2,
    text: (c) => `Joining ${label(c)} is a separate choice. Each of them decides on their own phone. Neither sees the other’s answer until they join.`,
  },
  {
    part: 'People', phone: 0, act: 'page:People',
    text: (c) => `Inside the community, ${first(c, seekerId)} sees who else is on the same road and who already made it.`,
  },
  {
    part: 'Q/A', phone: 0, act: 'page:Q/A',
    text: (c) => `${first(c, seekerId)} asks the question they did not get to on the call. Members answer once, for everyone after them.`,
  },
  {
    part: 'Messages', phone: 2, act: 'page:Messages',
    text: (c) => `${first(c, seekerId)} writes to ${first(c, mentorId)}. Watch it arrive on the other phone.`,
  },
  {
    part: 'Routes', phone: 0, act: 'page:Routes',
    text: (c) => `Routes turns the call into what to try next and who to talk to, using only what ${first(c, seekerId)} chose to share.`,
  },
]

// Solo: every part is on the seeker's phone, told from their side only.
const soloText: Record<string, (c: Circle) => string> = {
  'Call follow-up': (c) => `${first(c, seekerId)} just finished the call with ${first(c, mentorId)}. A private note that never leaves this phone, then the community.`,
  'Joining': (c) => `Joining ${label(c)} is ${first(c, seekerId)}’s own choice, made on their phone.`,
  'Messages': (c) => `${first(c, seekerId)} writes to ${first(c, mentorId)}, the person who helped, to keep the conversation going.`,
}
// Solo: the first two parts get a button too, so the presenter can run the whole demo from the guide.
const soloActs: Record<string, Pick<Step, 'act' | 'button'>> = {
  'Call follow-up': { act: 'note', button: 'Write the note' },
  'Joining': { act: 'joinAfterCall', button: 'Join' },
}
const steps: Step[] = solo ? fullSteps.map((s) => ({ ...s, phone: 0, text: soloText[s.part] ?? s.text, ...soloActs[s.part] })) : fullSteps

// Same-origin frames (dev URL or srcdoc): tap the phone's own button for a part, if it is on screen.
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
  const [scenario, setScenario] = useState(order[0])
  const [role, setRole] = useState(0)
  const [run, setRun] = useState(0)
  const [sure, setSure] = useState(false)
  const [step, setStep] = useState(0)
  const [hint, setHint] = useState('')
  const phones = useRef<(HTMLIFrameElement | null)[]>([null, null])
  const shown = useRef(order[0])
  const snapshot = useRef<unknown>(null)
  const phone = source ? undefined : location.href.split(/[?#]/)[0] + (founders ? '?paired&founders' : '?paired')
  // Both frames need the flag, or their scenarios would not match the stage's.
  const doc = founders && source ? source.replace('data-paired', 'data-paired data-founders') : source

  function sync(index: number) {
    const code = shown.current * 10 + (index === 0 ? seekerId : mentorId)
    phones.current[index]?.contentWindow?.postMessage({ type: 'sync', code, snapshot: snapshot.current }, '*')
  }
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const i = phones.current.findIndex((frame) => frame?.contentWindow === e.source)
      if (i < 0) return
      if (e.data?.type === 'ready') sync(i)
      if (e.data?.type === 'activity') {
        snapshot.current = e.data.worlds
        sync(1 - i)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  useEffect(() => {
    document.body.classList.add('stage')
    document.body.classList.toggle('guided', founders)
    document.body.classList.toggle('career', !founders && scenario === 1)
    document.body.classList.toggle('founders', founders && scenario === 1)
    document.title = founders ? 'Routes · Community demo' : 'After the call · Community demo'
  }, [scenario])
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
  // Arrow keys move through the guide when the presenter is not typing in a phone.
  useEffect(() => {
    if (!founders) return
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea')) return
      if (e.key === 'ArrowRight') setStep((s) => Math.min(s + 1, steps.length - 1))
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(s - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function select(index: number, person = 0) {
    shown.current = index
    setScenario(index)
    setRole(person)
    setStep(0)
    sync(0)
    sync(1)
  }
  function restart() {
    if (!sure) return setSure(true)
    setSure(false)
    snapshot.current = null
    setRole(0)
    setStep(0)
    setRun(run + 1)
  }
  function goTo(index: number) {
    setStep(index)
    const { phone } = steps[index]
    if (phone < 2) setRole(phone)
  }
  function open() {
    const { act, phone } = steps[step]
    if (!act) return
    const targets = phone === 2 ? [0, 1] : [phone]
    const done = targets.map((i) => tap(phones.current[i], act)).some(Boolean)
    if (!done) setHint(act === 'note' ? 'The note is already written. Restart to see it again.' : act === 'joinAfterCall' ? 'Write the note first.' : 'Join the community on this phone first.')
    else if (soloActs[steps[step].part]) goTo(step + 1)
  }

  const circle = scenarios[scenario]
  const current = steps[step]
  const names = [first(circle, seekerId), first(circle, mentorId)]
  const cue = (i: number) => founders && (current.phone === 2 || current.phone === i)

  const toolbar = (
    <div className="toolbar" aria-label="Demo scenario">
      {order.map((i) => (
        <button key={i} aria-pressed={scenario === i} onClick={() => select(i)}>{label(scenarios[i])}</button>
      ))}
      <button className="restart" title="Restart all scenarios" aria-label="Restart all scenarios" style={sure ? { width: 64 } : undefined} onClick={restart}>
        {sure ? 'Sure?' : (
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" />
          </svg>
        )}
      </button>
    </div>
  )
  const roles = (
    <div className="roles">
      <button aria-pressed={role === 0} onClick={() => setRole(0)}>{names[0]}</button>
      <button aria-pressed={role === 1} onClick={() => setRole(1)}>{names[1]}{!founders && scenario === 0 && ' · Alumni'}</button>
    </div>
  )
  const frames = (
    <div className="phones" key={run}>
      {(solo ? ['Member'] : ['Member', 'Mentor']).map((title, i) => (
        <div key={title} className={'sg-phone' + (role === i ? ' active' : '') + (cue(i) ? ' cue' : '')}>
          {founders && (
            <div className="sg-tag">
              <span className="sg-dot" />
              <b>{names[i]}</b>
              <span>{circle.members[i ? mentorId : seekerId].role}</span>
            </div>
          )}
          <iframe title={names[i]} name={title} src={phone} srcDoc={doc} onLoad={() => sync(i)} className={role === i ? 'active' : ''} ref={(el) => { phones.current[i] = el }} />
        </div>
      ))}
    </div>
  )
  if (!founders) return <div className="demo">{toolbar}{roles}{frames}</div>

  return (
    <div className={'demo guided' + (solo ? ' solo' : '')}>
      <aside className="sg-guide" aria-label="Demo guide">
        <div className="sg-brand"><RoutesLogo /><span>Routes</span><BeforeCall key={scenario} circle={circle}/></div>
        {toolbar}
        <div className="sg-cast" aria-label="Roles">
          {order.map((i) => (
            <div key={i} className={'sg-pair' + (scenario === i ? ' on' : '')}>
              <span className="sg-pairTitle">{label(scenarios[i])}</span>
              {(solo ? [seekerId] : [seekerId, mentorId]).map((id, person) => (
                <button key={id} className="sg-role" aria-pressed={scenario === i && role === person} onClick={() => (scenario === i ? setRole(person) : select(i, person))}>
                  <b>{first(scenarios[i], id)}</b>
                  <span>{scenarios[i].members[id].role}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <ol className="sg-steps">
          {steps.map((s, i) => (
            <li key={s.part}>
              <button aria-current={step === i ? 'step' : undefined} className={i < step ? 'done' : undefined} onClick={() => goTo(i)}>
                <span className="sg-num">{i + 1}</span>{s.part}
              </button>
            </li>
          ))}
        </ol>
        <div className="sg-card" aria-live="polite">
          <span className="sg-who">{current.phone === 2 ? 'Both phones' : names[current.phone] + '’s phone'}</span>
          <div className="sg-text">{current.text(circle)}</div>
          <div className="sg-actions">
            <button onClick={() => goTo(Math.max(step - 1, 0))} disabled={step === 0} aria-label="Previous part">←</button>
            {current.act && <button className="sg-open" onClick={open}>{current.button ?? 'Open ' + current.part}</button>}
            <button onClick={() => goTo(Math.min(step + 1, steps.length - 1))} disabled={step === steps.length - 1} aria-label="Next part">→</button>
          </div>
          {hint && <div className="sg-hint" role="status">{hint}</div>}
        </div>
      </aside>
      <div className="sg-stage">
        {!solo && roles}
        {frames}
      </div>
    </div>
  )
}
