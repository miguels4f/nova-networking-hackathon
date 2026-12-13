// Exclusive 6-seat Peers-Only Roundtable / Dinner for Mentors (never shown to Mentees).
// Visual 6-chair table diagram where 4 same-level peers are already seated and the mentor
// can tap to take their seat (or unlock via give-to-get reciprocity if helping is paused).
import { CalendarDays, Check, LockKeyhole, MapPin, Plus, Sparkles } from 'lucide-react'
import { mentorId } from './data'
import type { Phone } from './phone'
import './senior-table.css'

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?'

type Seat =
  | { kind: 'peer'; name: string; first: string; role: string }
  | { kind: 'you'; first: string; seated: boolean }
  | { kind: 'open' }

export function SeniorTable({ p }: { p: Phone }) {
  // Strictly mentors only — mentees exploring the field never see or access the senior table.
  if (!p.isPersonalizedMentor) return null

  const me = p.members[mentorId]
  const paused = !!p.mentor.paused
  const seated = !paused && !!p.state.going
  const alumPeers = p.members.filter((m) => m.alum && m.id !== mentorId && p.visibleMember(m.id))
  const usedFirsts = new Set(p.members.map((m) => m.first.trim().toLowerCase()))
  const fallbackPool = ['Mateo Rivas', 'Carmen Soler', 'Pablo Navarro', 'Elena Vidal', 'Andrés Gil', 'Clara León']
    .filter((full) => !usedFirsts.has(full.split(' ')[0].toLowerCase()))
  let fbIdx = 0
  const fourPeers = Array.from({ length: 4 }, (_, i) => {
    const m = alumPeers[i]
    if (m) return { kind: 'peer' as const, name: m.name, first: m.first, role: m.role }
    const full = fallbackPool[fbIdx++] ?? `Senior Peer ${i + 1}`
    return { kind: 'peer' as const, name: full, first: full.split(' ')[0], role: p.circle.job || 'Senior peer' }
  })

  const topSeats: Seat[] = [fourPeers[0], fourPeers[1], fourPeers[2]]
  const bottomSeats: Seat[] = [
    fourPeers[3],
    { kind: 'you', first: me.first, seated },
    { kind: 'open' },
  ]
  const takenCount = 4 + (seated ? 1 : 0)

  function toggleSeat() {
    if (paused) {
      p.openSheet('mentorNode:locked')
      return
    }
    p.state.going = !p.state.going
    if (p.state.going) {
      p.recordAction(`Reserved a seat at the 6-person ${p.circle.title} peers table`)
    }
    p.persist()
    p.notify(p.state.going ? 'Seat reserved · You’re at the table' : 'Seat released')
  }

  function renderChair(seat: Seat, side: 'top' | 'bottom', idx: number) {
    if (seat.kind === 'peer') {
      return (
        <div key={`${side}-${idx}`} className={`stChair ${side} taken`}>
          {side === 'top' && <span className="stName">{seat.first}</span>}
          <span className="stChairBack" aria-hidden="true" />
          <span className="stSeat" title={`${seat.name} · ${seat.role}`}>
            {initialsOf(seat.name)}
          </span>
          {side === 'bottom' && <span className="stName">{seat.first}</span>}
        </div>
      )
    }
    if (seat.kind === 'you') {
      return (
        <button
          key={`${side}-${idx}`}
          type="button"
          className={`stChair ${side} ${seat.seated ? 'youSeated' : 'youOpen'}`}
          data-act="toggleTableSeat"
          aria-pressed={seat.seated}
          aria-label={seat.seated ? 'Leave your seat at the table' : 'Take your seat at the table'}
          onClick={toggleSeat}
        >
          <span className="stChairBack" aria-hidden="true" />
          <span className="stSeat">
            {paused ? <LockKeyhole size={15} /> : seat.seated ? (
              <>
                {initialsOf(seat.first)}
                <span className="stCheckDot" aria-hidden="true"><Check size={10} strokeWidth={3} /></span>
              </>
            ) : (
              <Plus size={17} />
            )}
          </span>
          <span className="stName youLabel">
            {paused ? 'Locked' : seat.seated ? 'You' : 'Your seat'}
          </span>
        </button>
      )
    }
    return (
      <div key={`${side}-${idx}`} className={`stChair ${side} open`}>
        <span className="stChairBack" aria-hidden="true" />
        <span className="stSeat" aria-hidden="true" />
        <span className="stName">Open</span>
      </div>
    )
  }

  return (
    <article className={'seniorTableCard' + (paused ? ' isPaused' : '')} aria-label="Senior peers roundtable">
      <div className="stHeader">
        <span className="stEyebrow">
          <Sparkles size={13} /> Peers-only table
        </span>
        <span className="stCount">
          {takenCount} of 6 seated
        </span>
      </div>

      <h2 className="stTitle">Dinner with {p.circle.title} peers</h2>
      <p className="stMeta">
        <span><CalendarDays size={13} /> Thu, 20:30</span>
        <span><MapPin size={13} /> Small table · Same level only</span>
      </p>

      {/* Visual 6-chair dining table */}
      <div className="stScene">
        <div className="stRow top">
          {topSeats.map((s, i) => renderChair(s, 'top', i))}
        </div>

        <div className="stTableSurface" aria-hidden="true">
          <span className="stGlow" />
          <span className="stTableLabel">Table of 6</span>
        </div>

        <div className="stRow bottom">
          {bottomSeats.map((s, i) => renderChair(s, 'bottom', i))}
        </div>

        {paused && (
          <div className="stLockOverlay">
            <LockKeyhole size={16} />
            <span>Resume helping others to claim a seat</span>
          </div>
        )}
      </div>

      {paused ? (
        <button type="button" className="stCta paused" data-act="pause" onClick={() => p.act('pause')}>
          <LockKeyhole size={15} /> Resume helping &amp; unlock table
        </button>
      ) : (
        <button
          type="button"
          className={'stCta' + (seated ? ' seated' : '')}
          data-act="toggleTableSeat"
          onClick={toggleSeat}
        >
          {seated ? (
            <><Check size={16} /> You’re at the table · Leave seat</>
          ) : (
            <>Take your seat at the table</>
          )}
        </button>
      )}
    </article>
  )
}
