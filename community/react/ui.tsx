// The small pieces every screen is built from. They render the same markup and class names
// as the classic prototype, so its stylesheets (../style.css and friends) apply unchanged.
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowRight, Bell, Bookmark, BriefcaseBusiness, CalendarCheck, CalendarDays, Check, ChevronLeft,
  ChevronRight, CircleCheck, Clock, Flag, GraduationCap, House, LockKeyhole, Mail, MapPin,
  MessageCirclePlus, MessagesSquare, NotebookPen, Plus, Route, Search, Send, Sparkles, UserRound,
  Users, X, type LucideIcon,
} from 'lucide-react'
import { seekerId, type Circle, type Member } from './data'
import type { Phone } from './phone'

export type View = [title: string, body: ReactNode]

const icons: Record<string, LucideIcon> = {
  'arrow-right': ArrowRight, bell: Bell, bookmark: Bookmark, 'briefcase-business': BriefcaseBusiness,
  'calendar-check': CalendarCheck, 'calendar-days': CalendarDays, check: Check, 'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight, 'circle-check': CircleCheck, clock: Clock, flag: Flag,
  'graduation-cap': GraduationCap, house: House, 'lock-keyhole': LockKeyhole, mail: Mail, 'map-pin': MapPin,
  'message-circle-plus': MessageCirclePlus, 'messages-square': MessagesSquare, 'notebook-pen': NotebookPen,
  plus: Plus, route: Route, search: Search, send: Send, sparkles: Sparkles, 'user-round': UserRound,
  users: Users, x: X,
}
export function icon(name: string, size = 21) {
  const Icon = icons[name]
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />
}

// Every button names what it does; the phone decides what that means right now.
export const on = (p: Phone, act: string, slot?: string) => ({
  'data-act': act,
  onClick: () => p.act(act, slot),
})

// Photos come from one sprite per scenario. Personalized profiles and extra professionals use
// their real Google photo (when signed in) or clean initials.
export function avatar(p: Phone, id: number, size = 46, professional = p.career, source: Circle = p.circle) {
  const style = { '--size': size + 'px' } as CSSProperties
  const m = source.members[id]
  if (m?.picture) {
    return <img aria-hidden="true" alt="" className="avatar" src={m.picture} style={{ ...style, objectFit: 'cover' }} />
  }
  if (id >= 9 || m?.initialsAvatar || source.personalized) {
    const initials = (m?.name || '?').split(' ').filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
    return <span aria-hidden="true" className="avatar initials" style={style}>{initials}</span>
  }
  const backgroundPosition = `${(id % 3) * 50}% ${Math.floor(id / 3) * 50}%`
  return <span aria-hidden="true" className={'avatar ' + (professional ? 'professional' : '')} style={{ ...style, backgroundPosition }} />
}
export const stack = (p: Phone, ids: number[]) => (
  <span className="stack">{ids.map((id) => <Fragment key={id}>{avatar(p, id, 28)}</Fragment>)}</span>
)
export const action = (p: Phone, act: string, label: ReactNode, symbol = 'arrow-right', style = 'primary') => (
  <button className={style} {...on(p, act)}>{label}{symbol ? icon(symbol, 17) : null}</button>
)
export const round = (p: Phone, act: string, label: string, symbol: string, cls = '') => (
  <button className={'round ' + cls} {...on(p, act)} aria-label={label}>{icon(symbol)}</button>
)
export const role = (p: Phone, m: Member) =>
  m.id === seekerId && p.seeker.arrival ? p.circle.job + ' at ' + p.seeker.arrival.company : m.role
export function identity(p: Phone, id: number, subtitle: ReactNode = role(p, p.members[id]), size = 46) {
  const name = p.members[id].name
  const selfSuffix = id === p.me && name.trim().toLowerCase() !== 'you' ? ' (you)' : ''
  return <>
    {avatar(p, id, size)}
    <span className="identity">
      <strong>{name}{selfSuffix}</strong>
      <small>{subtitle}</small>
    </span>
  </>
}
export const heading = (name: ReactNode, side?: ReactNode) => (
  <div className="heading"><h2>{name}</h2>{side}</div>
)
export function saveButton(p: Phone, id: string) {
  const saved = p.state.saved.includes(id)
  return round(p, 'save:' + id, saved ? 'Remove from saved' : 'Save for later', 'bookmark', saved ? 'selected' : '')
}
// A list of choices where the first one is picked unless a draft says otherwise.
export const radios = (name: string, values: string[], draft?: string) => (
  <div className="options">
    {values.map((value, i) => (
      <label key={value}>
        <input type="radio" name={name} value={value} defaultChecked={draft ? draft === value : !i} />{value}
      </label>
    ))}
  </div>
)
