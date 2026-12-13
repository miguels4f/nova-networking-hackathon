import { watchDaily } from './daily'
import { post } from './api'
import { RoutesLogo } from './RoutesLogo'
// The phone: one profile's view of the app. It renders the same structure as the classic
// prototype (#app > main, nav, dialog, #toast) so the original stylesheets apply unchanged.
import { Fragment, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { QuestionsMenu } from './Community'
import { Routes } from './Routes'
import { StageWatch } from './intro'
import { WhatsAppChatsList, WhatsAppThreadRouter } from './WhatsAppHub'
import { RoadmapView } from './RoadmapView'
import { MentorInvite, MentorNetworkHome, MentorPrivateSpace } from './MentorSpace'
import { Invitation } from './Invitation'
import '../style.css'
import '../debrief.css'
import '../mentor.css'
import type { Page, Phone } from './phone'
import { icon, on, round } from './ui'
import { pathHeader, privatePath } from './path'
import { question, header, home, peoplePage, saved, view } from './circle'
import { allMeetups, explorer, groupHome, groupPeople } from './groups'
import { Chat, messageList } from './chat'
import { useEarlyRecommendation } from './Exchange'

const tabs = { Home: 'users', Routes: 'route', Messages: 'messages-square' }

// The bottom sheet. Its content is a route on the phone's stack, such as 'step' or 'person:3'.
function Sheet({ p }: { p: Phone }) {
  const dialog = useRef<HTMLDialogElement | null>(null)
  const route = p.historyStack.at(-1)
  const open = p.sheetOpen && !!route
  useEffect(() => {
    const el = dialog.current!
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  useEffect(() => {
    if (!open) return
    dialog.current!.scrollTop = 0
    dialog.current!.querySelector<HTMLElement>('[data-act=close]')?.focus({ preventScroll: true })
  }, [open, p.sheetKey])

  // A tap on the dimmed area around the sheet closes it.
  function outside(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== dialog.current) return
    const box = dialog.current.getBoundingClientRect()
    if (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right) p.closeSheet()
  }
  const [title, body] = open ? view(p, route) : ['', null]
  return (
    <dialog
      ref={(el) => {
        dialog.current = el
        p.sheetEl = el
      }}
      aria-labelledby="sheetTitle"
      onClick={outside}
      onClose={e => !e.currentTarget.open && p.sheetOpen && p.closeSheet()}
      onInput={(e) => p.typed(e.target)}
      onChange={(e) => p.typed(e.target)}
      onSubmit={(e) => {
        e.preventDefault()
        p.submit(e.target as HTMLFormElement)
      }}
    >
      {open && (
        // A new key each time a sheet opens, so its form starts from the saved draft.
        <Fragment key={p.sheetKey}>
          <div className="sheetHead">
            {p.historyStack.length > 1 && round(p, 'back', 'Back', 'chevron-left')}
            <h2 id="sheetTitle">{title}</h2>
            {round(p, 'close', 'Close', 'x')}
          </div>
          <div className="sheetBody">{body}</div>
        </Fragment>
      )}
    </dialog>
  )
}

export function PhoneApp({ phone: p }: { phone: Phone }) {
  useSyncExternalStore(p.subscribe, p.snapshot)
  useEffect(() => watchDaily(p), [p])
  useEffect(() => {
    const syncCallId = p.circle.directChat?.callId || p.circle.journal?.callId
    if (!p.live || !p.circle.personalized || !syncCallId) return
    let stopped = false
    let inFlight = false
    async function poll() {
      if (stopped || inFlight || document.hidden || !syncCallId) return
      inFlight = true
      try {
        const res = await post(p, '/api/community/sync', { callId: syncCallId, t: p.mentorToken }, 5000)
        if (res.ok) {
          const data = await res.json().catch(() => null)
          if (data && !stopped) p.syncFromServer(data.messages, data.journal)
        }
      } catch { /* ignore transient poll errors */ } finally {
        inFlight = false
      }
    }
    const timer = window.setInterval(() => void poll(), 2200)
    const onVis = () => { if (!document.hidden) void poll() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [p])
  useEarlyRecommendation(p)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0
  }, [p.scrolls])

  useLayoutEffect(() => {
    if (p.beforeInvitation && !p.sheetOpen) p.openSheet('callReflection')
  }, [p, p.selected, p.beforeInvitation, p.sheetOpen])
  const page = p.shown
  const pages: Record<Exclude<Page, 'Roadmap' | 'MentorHome' | 'Chat' | 'Routes' | 'Q/A'>, () => ReactNode> = {
    Path: () => privatePath(p),
    Home: () => (p.inMain() ? home(p) : groupHome(p, p.currentGroup())),
    People: () => (p.inMain() ? peoplePage(p) : groupPeople(p, p.currentGroup())),
    Circles: () => explorer(p),
    Messages: () => messageList(p),
    Meetups: () => allMeetups(p),
    Saved: () => saved(p),
  }
  const hasWa = !!p.roadmap || p.isPersonalizedMentor
  const isMentorApp = p.isPersonalizedMentor
  const inWaThread = hasWa && page === 'Routes'
  const classes = [
    p.hasCircle() && 'joined',
    p.career && 'career',
    (hasWa || isMentorApp) && 'unifiedNav',
    page === 'Path' && 'onPath',
    page === 'Chat' && 'chatting',
    page === 'Routes' && 'routing',
  ]
  const unread = p.unreadCount()
  const waChatsBadge = (p.routesUnread ? 1 : 0) + p.directUnread + (p.roadmap?.introUnread ? 1 : 0)
  const active =
    page === 'Roadmap' ? 'Roadmap'
    : page === 'MentorHome' ? 'MentorHome'
    : page === 'Chat' || page === 'Messages' ? 'Messages'
    : page === 'Routes' ? 'Routes'
    : 'Home'
  return (
    <div id="app" className={classes.filter(Boolean).join(' ')}>
      <StageWatch p={p} />
      <main id="screen" ref={main}>
        {p.beforeInvitation ? <div className="reflectionBackdrop"/> : page === 'Path' && !p.hasCircle() && !p.state.inviteLater
          ? (isMentorApp ? <MentorInvite p={p} /> : <Invitation p={p} />)
          : page === 'Path' && !p.hasCircle() && p.state.inviteLater && isMentorApp
          ? <MentorPrivateSpace p={p} />
          : page === 'Roadmap' ? (p.roadmap ? <RoadmapView p={p} roadmap={p.roadmap} /> : null)
          : page === 'MentorHome' ? <MentorNetworkHome p={p} />
          : page === 'Q/A' ? <QuestionsMenu key={p.scrolls} p={p}>{p.questions.map((_,i)=><Fragment key={i}>{question(p,i)}</Fragment>)}</QuestionsMenu>
          : page === 'Routes' ? (hasWa ? <WhatsAppThreadRouter key={`${p.selected}:${p.activeChat}`} p={p} /> : <Routes key={p.selected} p={p} />)
          : page === 'Messages' && hasWa ? <WhatsAppChatsList p={p} />
          : page === 'Chat'
          ? <Chat p={p} />
          : <>{page === 'Path' ? pathHeader(p) : header(p)}<section>{pages[page]()}</section></>}
      </main>
      {hasWa && !isMentorApp ? (
        !inWaThread && page !== 'Path' && p.hasCircle() && (
          <nav aria-label="Routes navigation">
            <button {...on(p, 'page:Roadmap')} aria-current={page === 'Roadmap' ? 'page' : undefined}>
              {icon('route', 22)}Roadmap
            </button>
            <button {...on(p, 'page:Messages')} aria-current={page === 'Messages' ? 'page' : undefined}>
              {icon('messages-square', 22)}Chats
              {waChatsBadge > 0 && <span className="counter">{waChatsBadge}</span>}
            </button>
            <button {...on(p, 'page:Home')} aria-current={page === 'Home' || page === 'People' || page === 'Q/A' || page === 'Saved' ? 'page' : undefined}>
              {icon('users', 22)}Community
            </button>
            <button {...on(p, 'profile')}>
              {icon('user-round', 22)}You
            </button>
          </nav>
        )
      ) : isMentorApp ? (
        !inWaThread && page !== 'Path' && p.hasCircle() && (
          <nav aria-label="Mentor navigation">
            <button {...on(p, 'page:MentorHome')} aria-current={page === 'MentorHome' ? 'page' : undefined}>
              {icon('route', 22)}Network
            </button>
            <button {...on(p, 'page:Messages')} aria-current={page === 'Messages' ? 'page' : undefined}>
              {icon('messages-square', 22)}Chats
              {waChatsBadge > 0 && <span className="counter">{waChatsBadge}</span>}
            </button>
            <button {...on(p, 'page:Home')} aria-current={page === 'Home' || page === 'People' || page === 'Q/A' || page === 'Saved' ? 'page' : undefined}>
              {icon('users', 22)}Community
            </button>
            <button {...on(p, 'profile')}>
              {icon('user-round', 22)}You
            </button>
          </nav>
        )
      ) : (
        <nav aria-label="Community">
          {page !== 'Path' && p.hasCircle() && Object.entries(tabs).map(([name, symbol]) => (
            <button key={name} className={name === 'Routes' ? 'routesTab' : undefined} {...on(p, 'page:' + name)} aria-current={name === active ? 'page' : undefined}>
              {name === 'Routes' ? <><RoutesLogo/><span className="routesLabel">Routes</span></> : <>{icon(symbol,22)}{name === 'Home' ? 'Community' : name}</>}
              {name === 'Messages' && unread > 0 && <span className="counter">{unread}</span>}
            </button>
          ))}
        </nav>
      )}
      <Sheet key={p.selected} p={p} />
      <div role="status" id="toast">{p.toast}</div>
    </div>
  )
}
