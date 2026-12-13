import { post } from './api'
import { beforeCall } from './intro'
import { matches } from './network'
import type { Phone } from './phone'
import type { ProactiveMessage } from './WhatsAppHub'
import type { RoadmapResource } from './data'

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}

export function dayLabel(day: string) {
  return day === localDay() ? 'Today' : new Date(day + 'T12:00').toLocaleDateString('en-GB', {day:'numeric', month:'short'})
}

// Only automatic suggestions are stored. Private replies and drafts stay out of this cache.
type Feed = { count: number; unread: boolean; items: ProactiveMessage[] }
const feeds = new WeakMap<Phone, Feed>()
function key(p: Phone) {
  return 'routes.daily.v1.' + p.roadmap!.callId
}
function load(p: Phone): Feed {
  if (p.roadmap?.callId) {
    try {
      const feed = JSON.parse(localStorage.getItem(key(p)) || 'null')
      if (Array.isArray(feed?.items) && Number.isInteger(feed.count)) return feed
    } catch { /* Storage is optional. */ }
  }
  return feeds.get(p) ?? { count: 0, unread: false, items: [] }
}
function save(p: Phone, feed: Feed) {
  feeds.set(p, feed)
  if (p.roadmap?.callId) {
    try { localStorage.setItem(key(p), JSON.stringify(feed)) } catch { /* Keep in memory. */ }
  }
}
export function markRead(p: Phone) {
  p.routesUnread = false
  const feed = load(p)
  feed.unread = false
  save(p, feed)
}

// Keep only the URLs, scoped to this call. Include manual and daily recommendations.
export function readArticles(p: Phone): string[] {
  const urls = p.proactiveMessages.flatMap(m => m.resource?.kind === 'article' ? [m.resource.url] : [])
  if (p.roadmap?.callId) {
    try {
      const stored = JSON.parse(localStorage.getItem(key(p) + '.articles') || '[]')
      if (Array.isArray(stored)) urls.unshift(...stored.filter(u => typeof u === 'string'))
    } catch { /* Optional storage */ }
  }
  return [...new Set(urls)].slice(-30)
}

export function rememberArticle(p: Phone, resource?: RoadmapResource) {
  if (!p.roadmap?.callId || resource?.kind !== 'article') return
  const urls = [...new Set([...readArticles(p), resource.url])].slice(-30)
  try { localStorage.setItem(key(p) + '.articles', JSON.stringify(urls)) } catch { /* Optional storage */ }
}

type Tip = Pick<ProactiveMessage, 'text' | 'action' | 'resource'>
async function nextTip(p: Phone, feed: Feed): Promise<Tip | undefined> {
  const route = p.roadmap!
  const history = feed.items
  const view = { label: 'View route', link: 'page:Roadmap' }
  if (!feed.count) {
    const intro = route.proactiveDrops.find(d => d.skill === 'briefing')?.text.trim()
    return { text: intro && intro.length <= 145 && !/\bHey You\b/i.test(intro)
      ? intro : (beforeCall(p) ? `I mapped your first steps toward ${route.destinationLabel}. Start with whichever you like.` : `I mapped your next steps toward ${route.destinationLabel} after your call with ${p.members[p.otherId()].first}.`), action: view }
  }

  const used = new Set([...readArticles(p), ...history.map(m => m.resource?.url)])
  const fresh = (r?: RoadmapResource): r is RoadmapResource =>
    !!r?.title && /^https?:\/\//i.test(r.url) && !used.has(r.url)
  const resources = [...route.proactiveDrops, ...route.nodes].map(d => d.resource).filter(fresh)
  if (feed.count % 3 === 1) {
    let article = resources.find(r => r.kind === 'article')
    if (!article) {
      try {
        const res = await post(p, '/api/community/skill', {
          skill: 'radar', history: [], context: JSON.stringify({goal: route.destinationLabel, readArticles: [...used].filter(Boolean)}),
          prompt: `Find one recent article for a future ${route.destinationLabel}. Explain its practical value in one sentence.`,
        }, 135000)
        const candidate = res.ok && (await res.json()).resource
        if (candidate?.kind === 'article' && fresh(candidate)) article = candidate
      } catch { /* Use a practical suggestion offline. */ }
    }
    const resource = article ?? resources[0]
    if (resource) return { text: resource.why || `A ${resource.kind} for your move into ${route.destinationLabel}.`, resource: {...resource, why: ''} }
  }

  const peer = matches(p).find(({id}) => !p.state.contacts?.[id] && !p.state.skippedMatches?.includes(id)
    && !history.some(m => m.action?.link === 'match:' + id))
  const step = route.nodes.filter(n => !p.completedNodes.includes(n.id))
    .flatMap(n => n.microSteps).find(text => text && !history.some(m => m.text === text))
  if (peer && (feed.count % 3 === 2 || !step)) {
    const member = p.members[peer.id]
    return { text: `${member.first} is interested in “${member.topic}”. Want to connect?`,
      action: { label: 'Meet ' + member.first, link: 'match:' + peer.id } }
  }
  if (step) return { text: step, action: view }
  if (resources.length) return { text: resources[0].why || 'A resource for your next step.', resource: resources[0] }
}

const pending = new WeakMap<Phone, Promise<void>>()
export function checkDaily(p: Phone): Promise<void> {
  const active = pending.get(p)
  if (active) return active
  const task = deliver(p).finally(() => pending.delete(p))
  pending.set(p, task)
  return task
}

async function deliver(p: Phone) {
  if (!p.roadmap) return
  const feed = load(p)
  const day = localDay()
  if (!p.proactiveMessages.length) {
    // Do not republish old links that have not passed this session's check.
    const approved = new Set([...p.roadmap.nodes, ...p.roadmap.proactiveDrops].map(item => item.resource?.url))
    p.proactiveMessages.push(...feed.items.filter(item => !item.resource || approved.has(item.resource.url)))
    p.routesUnread = feed.unread && p.proactiveMessages.length > 0
    p.render()
  }
  if ((feed.items.at(-1)?.day ?? '') >= day) return
  const tip = await nextTip(p, feed)
  if (!tip || day !== localDay()) return
  const message: ProactiveMessage = { ...tip, id: 'daily-' + day, day, role:'guide',
    time: new Date().toTimeString().slice(0,5) }
  feed.items = [...feed.items.slice(-29), message]
  feed.count++
  feed.unread = !(p.page === 'Routes' && p.activeChat === 'routes' && !document.hidden)
  save(p, feed)
  rememberArticle(p, message.resource)
  p.proactiveMessages.push(message)
  p.routesUnread = feed.unread
  p.render()
}

export function watchDaily(p: Phone) {
  if (!p.roadmap) return
  let timer: ReturnType<typeof setTimeout>
  function check() {
    clearTimeout(timer)
    if (document.hidden) return
    void checkDaily(p)
    const midnight = new Date()
    midnight.setHours(24,0,0,0)
    timer = setTimeout(check, midnight.getTime() - Date.now() + 100)
  }
  check()
  document.addEventListener('visibilitychange', check)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', check)
  }
}
