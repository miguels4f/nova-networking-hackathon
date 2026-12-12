import { RoutesLogo } from './RoutesLogo'
// The phone: one profile's view of the app. It renders the same structure as the classic
// prototype (#app > main, nav, dialog, #toast) so the original stylesheets apply unchanged.
import { Fragment, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { QuestionsMenu } from './Community'
import { Routes } from './Routes'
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
  useEarlyRecommendation(p)
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0
  }, [p.scrolls])

  useLayoutEffect(() => {
    if (p.beforeInvitation && !p.sheetOpen) p.openSheet('callReflection')
  }, [p, p.selected, p.beforeInvitation, p.sheetOpen])
  const page = p.shown
  const pages: Record<Exclude<Page, 'Chat' | 'Routes' | 'Q/A'>, () => ReactNode> = {
    Path: () => privatePath(p),
    Home: () => (p.inMain() ? home(p) : groupHome(p, p.currentGroup())),
    People: () => (p.inMain() ? peoplePage(p) : groupPeople(p, p.currentGroup())),
    Circles: () => explorer(p),
    Messages: () => messageList(p),
    Meetups: () => allMeetups(p),
    Saved: () => saved(p),
  }
  const classes = [p.hasCircle() && 'joined', p.career && 'career', page === 'Path' && 'onPath', page === 'Chat' && 'chatting', page === 'Routes' && 'routing']
  const unread = p.unreadCount()
  const active = page === 'Chat' || page === 'Messages' ? 'Messages' : page === 'Routes' ? 'Routes' : 'Home'
  return (
    <div id="app" className={classes.filter(Boolean).join(' ')}>
      <main id="screen" ref={main}>
        {p.beforeInvitation ? <div className="reflectionBackdrop"/> : page === 'Path' && !p.hasCircle() && !p.state.inviteLater
          ? <Invitation p={p} />
          : page === 'Q/A' ? <QuestionsMenu key={p.scrolls} p={p}>{p.questions.map((_,i)=><Fragment key={i}>{question(p,i)}</Fragment>)}</QuestionsMenu>
          : page === 'Routes' ? <Routes key={p.selected} p={p} />
          : page === 'Chat'
          ? <Chat p={p} />
          : <>{page === 'Path' ? pathHeader(p) : header(p)}<section>{pages[page]()}</section></>}
      </main>
      <nav aria-label="Community">
        {page !== 'Path' && p.hasCircle() && Object.entries(tabs).map(([name, symbol]) => (
          <button key={name} className={name === 'Routes' ? 'routesTab' : undefined} {...on(p, 'page:' + name)} aria-current={name === active ? 'page' : undefined}>
            {name === 'Routes' ? <><RoutesLogo/><span className="routesLabel">Routes</span></> : <>{icon(symbol,22)}{name === 'Home' ? 'Community' : name}</>}
            {name === 'Messages' && unread > 0 && <span className="counter">{unread}</span>}
          </button>
        ))}
      </nav>
      <Sheet key={p.selected} p={p} />
      <div role="status" id="toast">{p.toast}</div>
    </div>
  )
}
