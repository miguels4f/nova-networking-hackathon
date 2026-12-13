import type { Network } from './network'
import type { Conversation } from './Routes'
import type { ProactiveMessage } from './WhatsAppHub'
// State and rules for one phone: the profile in use, what both people have done and where
// the person is in the app. Ported from the classic prototype (app.js, path.js, debrief.js,
// followup.js, messages.js, communities.js); the views in ./views read it and call act().
import { foundersDemo, mentorId, roleCatalog, scenarios, sectors, seekerId, type CareerRoadmap, type Circle, type DirectMessage, type Group, type JournalEntry, type Member, type ProfileRewrite, type RoadmapNode, type RoadmapResource } from './data'
import { served } from './api'

export type Arrival = { company: string; story: string }
export type DbDraft = { task: string; when: string; takeaway: string; rating: string }
export type Plan = { task: string; when: string; takeaway: string; rating: string | null; mentor?: number }
export type Update = { milestone: string; note: string; kind: 'progress' | 'stuck'; at: number; reply?: string | null }
export type Message = { text: string; at: number; topic?: string }
export type Account = Network & {
  saved: string[]
  requests: Record<string, string>
  read: boolean
  going: boolean
  arrival: Arrival | null
  // Private to this profile: never sent to the other phone.
  reflection?: { takeaway:string; rating:string; deferred:boolean }
  debrief?: Plan
  deferred?: Partial<DbDraft> & { at: number }
  feedback?: { rating: string | null; note: string; at: number }
  notes?: Record<string, string>
  skipPractice?: boolean
  events?: string[]
  dismissed?: string[]
  // Shared between the two people.
  progress?: Update
  earlier?: Update[]
  encouragement?: string
  followup?: string
  directAnswer?: string
  paused?: boolean
  slot?: string
  proposed?: string
  confirmed?: boolean
  passed?: boolean
  attended?: string
  inviteLater?: boolean
  inCircle?: boolean
  joined?: boolean
  focus?: string
  thanked?: boolean
  reply?: string | null
  sent?: Message[]
  seen?: number
  memberships?: string[]
  created?: Group[]
}
export type Pair = Record<number, Account>
export type Page = 'Roadmap' | 'MentorHome' | 'Q/A' | 'Path' | 'Home' | 'People' | 'Circles' | 'Messages' | 'Meetups' | 'Saved' | 'Chat' | 'Routes'
export type Stage = 'completed' | 'booked' | 'held' | 'requested' | 'declined' | 'ended' | 'replied' | 'stuck' | 'shared'

const key = foundersDemo ? 'routes-founders-v1' : 'caminos-community-react-v2'
const privateFields = ['contacts', 'skippedMatches', 'viewed', 'inviteLater', 'reflection', 'debrief', 'deferred', 'feedback', 'notes', 'skipPractice', 'saved', 'events', 'dismissed'] as const
export const dbWhen = ['In the next 3 days', 'This week', 'Before our next call']
export const dbRatings = ['Very helpful', 'Helpful', 'Not sure yet']
export const dbSamples: Record<string, string> = {
  FDE: 'Real users matter more than polish. Lucía’s first tester changed her project more than any course did.',
  Founder: 'Ask about the last shift change before pitching a scheduling tool.',
  CRA: 'My handovers already show research skills. I should describe them as documentation and quality checks, not ward duties.',
  'Mechanical Engineer': 'A failed prototype is a strong story if I can explain what I changed and why.',
}
export const slots = ['Tue, Dec 15 · 18:30', 'Wed, Dec 16 · 13:00', 'Fri, Dec 18 · 09:30']
export const blockers = ['I’m not sure where to start', 'I tried, but it didn’t work', 'I ran out of time']
export const callRatings = ['It went well', 'It was okay', 'Not a good match']
const fuForms = ['progress', 'stuck', 'encourage', 'offer', 'suggestTime', 'mentorFeedback', 'mentorNote']
const newAccount = (): Account => ({ saved: [], requests: {}, read: false, going: false, arrival: null })
const newPair = (): Pair => ({ [seekerId]: newAccount(), [mentorId]: newAccount() })
const norm = (value: string) =>
  value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')
type Field = HTMLInputElement | HTMLTextAreaElement

export class Phone {
  worlds: Pair[] = scenarios.map(() => newPair())
  selected = seekerId
  // The Routes server is reachable: the agent, question matching and recommendations ask
  // Claude. Without it (the exported file) the same screens use local examples.
  live = served()
  agentChats: Record<number, Conversation> = {}
  // What the Routes agent drafted for the 'Ask the community' form, until the member edits it.
  askDraft = ''
  page: Page = 'Path'
  filter = 'All'
  // The bottom sheet: a stack of routes, like 'step' or 'person:3'.
  historyStack: string[] = []
  sheetOpen = false
  sheetKey = 0
  sheetEl: HTMLDialogElement | null = null
  toast = ''
  search = ''
  scrolls = 0
  chatReturn: 'Messages' | 'Home' | 'Path' = 'Messages'
  // Unsent text stays on this phone, per profile, until it is sent or the demo restarts.
  draft?: Arrival
  unsent: Record<string, string> = {}
  chatDrafts: Record<number, { text?: string; topic?: string }> = {}
  dbDrafts: Record<number, DbDraft> = {}
  fuDrafts: Record<string, Record<string, string>> = {}
  private version = 0
  private timer?: ReturnType<typeof setTimeout>
  private listeners = new Set<() => void>()
  readonly customCircle?: Circle
  readonly roadmap?: CareerRoadmap
  completedNodes: string[] = []
  proactiveMessages: ProactiveMessage[] = []
  pendingAgentPrompt = ''
  activeChat: 'list' | 'routes' | 'mentor' = 'routes'
  chatSlideIn = false
  routesUnread = true
  mentorDraftText?: string
  mentorToken?: string
  directMessages: DirectMessage[] = []
  directUnread = 0
  // Living tree evolution state (both Seeker Roadmap and Mentor Network)
  treeWave = 0
  extraRoadmapNodes: Record<string, RoadmapNode> = {}
  /** Branches grown after a step was done: the done step stays and the next one hangs from it (lineage = index of the first-level branch). */
  grown: { id: string; parentId: string; lineage: number; wave: number }[] = []
  mentorPeerOffset = 0
  mentorGrowthDone = false
  mentorGrowthCount = 0
  activityLog: string[] = []
  mentorGrowth?: {
    tag: string
    title: string
    summary: string
    resource?: RoadmapResource
    profileRewrite?: ProfileRewrite
  }

  private storageKey() {
    if (!this.customCircle?.personalized || this.paired) return undefined
    const scope = this.callId || this.circle.title || 'default'
    return `routes.community.v1.${scope}.${this.primaryMentor() ? 'mentor' : 'seeker'}`
  }
  private loadPersonalizedState() {
    const sk = this.storageKey()
    if (!sk) return
    try {
      const saved = JSON.parse(localStorage.getItem(sk) ?? 'null')
      if (!saved || typeof saved !== 'object') return
      if (saved.account && typeof saved.account === 'object') Object.assign(this.state, saved.account)
      if (typeof saved.mentorPaused === 'boolean') this.mentor.paused = saved.mentorPaused
      if (Array.isArray(saved.completedNodes)) this.completedNodes = saved.completedNodes.filter((x: unknown): x is string => typeof x === 'string')
      if (saved.extraRoadmapNodes && typeof saved.extraRoadmapNodes === 'object') this.extraRoadmapNodes = saved.extraRoadmapNodes
      if (typeof saved.treeWave === 'number') this.treeWave = saved.treeWave
      if (typeof saved.mentorPeerOffset === 'number') this.mentorPeerOffset = saved.mentorPeerOffset
      if (typeof saved.mentorGrowthDone === 'boolean') this.mentorGrowthDone = saved.mentorGrowthDone
      if (typeof saved.mentorGrowthCount === 'number') this.mentorGrowthCount = saved.mentorGrowthCount
      if (saved.mentorGrowth && typeof saved.mentorGrowth === 'object') this.mentorGrowth = saved.mentorGrowth
    } catch { /* Storage is optional. */ }
  }
  private savePersonalizedState() {
    const sk = this.storageKey()
    if (!sk) return
    try {
      localStorage.setItem(sk, JSON.stringify({
        account: {
          inCircle: this.state.inCircle,
          inviteLater: this.state.inviteLater,
          going: this.state.going,
          saved: this.state.saved,
          contacts: this.state.contacts,
          skippedMatches: this.state.skippedMatches,
          topics: this.state.topics,
          answers: this.state.answers,
          follows: this.state.follows,
          reply: this.state.reply,
          joined: this.state.joined,
          thanked: this.state.thanked,
          arrival: this.state.arrival,
          requests: this.state.requests,
        },
        mentorPaused: this.mentor.paused,
        completedNodes: this.completedNodes,
        extraRoadmapNodes: this.extraRoadmapNodes,
        treeWave: this.treeWave,
        mentorPeerOffset: this.mentorPeerOffset,
        mentorGrowthDone: this.mentorGrowthDone,
        mentorGrowthCount: this.mentorGrowthCount,
        mentorGrowth: this.mentorGrowth,
      }))
    } catch { /* Storage is optional. */ }
  }

  get fixedProfile() { return this.paired || !!this.demoRole || !!this.customCircle }

  constructor(
    readonly paired = false,
    readonly demoRole?: 'student' | 'worker',
    customCircle?: Circle,
    role: 'seeker' | 'mentor' = 'seeker',
    roadmap?: CareerRoadmap,
  ) {
    this.customCircle = customCircle
    this.roadmap = roadmap
    if (customCircle) {
      this.selected = 10 + (role === 'mentor' ? mentorId : seekerId)
      this.directMessages = [...(customCircle.directChat?.messages ?? [])]
      if (role === 'mentor' && customCircle.personalized) {
        this.accounts[seekerId].inCircle = true
        const rawFirst = customCircle.members[seekerId]?.first || ''
        const mentee = !rawFirst || ['you', 'your', 'your mentee', 'member'].includes(rawFirst.trim().toLowerCase()) ? 'your mentee' : rawFirst
        const peer = customCircle.members.find((m) => m.alum && m.id !== mentorId)
        const now = new Date()
        const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        this.proactiveMessages = [
          {
            id: 'mentor-welcome-1',
            role: 'guide',
            day: today,
            time: hhmm,
            text: `Nice call with ${mentee}. I’ll drop their private journal updates here whenever they try your advice.`,
            action: { label: mentee === 'your mentee' ? 'Open mentee journal' : `Open ${mentee}’s journal`, link: 'mentorNode:mentee' },
          },
          ...(peer
            ? [{
                id: 'mentor-welcome-2',
                role: 'guide' as const,
                day: today,
                time: hhmm,
                text: `Also spotted ${peer.first} (${peer.role}) at another company — same level as you. Want an intro?`,
                action: { label: `Meet ${peer.first}`, link: `match:${peer.id}` },
              }]
            : []),
        ]
        if (!this.directMessages.some((m) => m.from === 'mentor')) {
          this.mentorDraftText = mentee === 'your mentee'
            ? `Hi there, really enjoyed our call — let me know how that first step goes whenever you try it!`
            : `Hi ${mentee}, really enjoyed our call — let me know how that first step goes whenever you try it!`
        }
      }
      this.loadPersonalizedState()
      return
    }
    if (demoRole === 'worker') this.selected = 10 + seekerId
    if (this.fixedProfile) return
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? 'null')
      if (!stored?.worlds) return
      for (const i of this.worlds.keys())
        for (const id of [seekerId, mentorId]) {
          const {exchange: _obsolete, ...account} = stored.worlds[i]?.[id] ?? {}
          Object.assign(this.worlds[i][id], account)
        }
      if ([0, 7, 10, 17].includes(stored.selected)) this.selected = stored.selected
    } catch { /* Storage is optional. */ }
  }

  // ---- React subscription ---------------------------------------------------------------
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.version
  render() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  // ---- Who is using the phone -----------------------------------------------------------
  get scenario() { return this.customCircle ? 1 : Math.floor(this.selected / 10) }
  get me() { return this.selected % 10 }
  get founders() { return !this.customCircle && this.circle.job === 'Founder' }
  get career() { return !!this.customCircle || this.scenario === 1 }
  get circle(): Circle { return this.customCircle ?? scenarios[this.scenario] }
  get members(): Member[] { return this.circle.members }
  get questions() { return this.circle.questions }
  get accounts(): Pair { return this.worlds[this.scenario] }
  get mentor(): Account { return this.accounts[mentorId] }
  get seeker(): Account { return this.accounts[seekerId] }
  get state(): Account { return this.accounts[this.me] }
  // The call helper keeps their private follow-up actions even in a peer circle.
  primaryMentor = () => this.me === mentorId
  isMentor = () => !this.career && (this.primaryMentor() || !!this.state.arrival)
  communityRole(id: number, scenario = this.scenario) {
    const circle = this.customCircle && scenario === 1 ? this.customCircle : scenarios[scenario]
    const established = circle.members[id].alum || !!this.worlds[scenario][id]?.arrival
    if (circle.school) return established ? 'Alumni' : 'Student'
    if (circle.personalized) return established ? circle.job : 'Exploring ' + circle.job
    if (circle.job==='Founder') return established ? 'Founder' : 'Aspiring founder'
    return established ? circle.title : 'Switching to ' + circle.title
  }
  accountLabel = () => this.career ? this.members[this.me].first : this.communityRole(this.me)
  firstName = () => this.members[seekerId].first
  guideName = () => this.members[mentorId].first
  otherId = () => (this.primaryMentor() ? seekerId : mentorId)
  otherAccount = () => this.accounts[this.otherId()]
  attendees = () => [2, 4, 3, 1, ...[seekerId, mentorId].filter((id) => this.accounts[id].going)]
  seatLabel = () =>
    this.state.going
      ? 'You’re going · ' + this.attendees().length + ' of 6'
      : 6 - this.attendees().length + ' of 6 seats left'

  // ---- The private path and the optional circle -----------------------------------------
  // A call starts a one-to-one relationship. Joining the circle is a separate choice.
  hasCircle = () => this.state.inCircle === true
  canPractice = () => !this.primaryMentor() && !!(this.seeker.debrief || this.seeker.progress)
  practiceCopy = () =>
    this.circle.practiceCopy || (this.career
      ? this.founders ? 'Compare customer interviews with another aspiring founder.' : 'Exchange one CV line with someone making the same career change.'
      : 'Test a project with another student who can play the client.')
  // The page on screen: nobody outside the circle can land on its pages.
  get isPersonalizedMentor() { return !!this.circle.personalized && this.primaryMentor() }
  get callId() { return this.circle.directChat?.callId || this.circle.journal?.callId || this.roadmap?.callId }
  markDirectRead() {
    if (!this.directUnread) return
    this.directUnread = 0
    this.render()
  }
  syncFromServer(messages: DirectMessage[], journal?: JournalEntry[]) {
    const mySide: 'seeker' | 'mentor' = this.primaryMentor() ? 'mentor' : 'seeker'
    const knownIds = new Set(this.directMessages.map((m) => m.id))
    let changed = false

    // Merge server messages while preserving any in-flight optimistic message not yet confirmed.
    if (Array.isArray(messages)) {
      const serverIds = new Set(messages.map((m) => m.id))
      const incoming = messages.filter((m) => !knownIds.has(m.id))
      const localOnly = this.directMessages.filter((m) => !serverIds.has(m.id))
      const merged = [...messages, ...localOnly].sort((a, b) => a.at - b.at)
      if (
        merged.length !== this.directMessages.length ||
        merged.some((m, i) => m.id !== this.directMessages[i]?.id || m.text !== this.directMessages[i]?.text)
      ) {
        this.directMessages = merged
        changed = true
      }
      const newFromOther = incoming.filter((m) => m.from !== mySide).length
      if (newFromOther > 0 && !(this.page === 'Routes' && this.activeChat === 'mentor')) {
        this.directUnread += newFromOther
        changed = true
      }
    }

    if (Array.isArray(journal) && this.circle.journal) {
      const prev = this.circle.journal.entries
      if (
        journal.length !== prev.length ||
        journal.some((e, i) => e.id !== prev[i]?.id)
      ) {
        this.circle.journal.entries = journal
        changed = true
      }
    }

    if (changed) this.render()
  }
  get shown(): Page {
    if (this.page === 'Roadmap' && this.roadmap) return 'Roadmap'
    if (this.page === 'MentorHome' && this.isPersonalizedMentor && this.hasCircle()) return 'MentorHome'
    if (this.page === 'Routes' && this.isPersonalizedMentor && this.activeChat === 'mentor') return 'Routes'
    if (this.hasCircle() && this.page === 'Path') return this.roadmap ? 'Roadmap' : this.isPersonalizedMentor ? 'MentorHome' : 'Home'
    return !this.hasCircle() && !['Path', 'Chat'].includes(this.page) ? 'Path' : this.page
  }
  toggleNodeDone(nodeId: string) {
    const exists = this.completedNodes.includes(nodeId)
    this.completedNodes = exists ? this.completedNodes.filter((id) => id !== nodeId) : [...this.completedNodes, nodeId]
    const node = this.extraRoadmapNodes[nodeId] ?? this.roadmap?.nodes.find((n) => n.id === nodeId)
    if (!exists && node) {
      this.recordAction(`Completed roadmap step: ${node.title}`)
      if (this.proactiveMessages.length > 0) {
        const { day, time } = this.nowStamp()
        const mentorFirst = this.members[this.otherId()]?.first || 'your mentor'
        this.proactiveMessages.push({
          id: `sync-node-${nodeId}-${Date.now().toString(36)}`,
          role: 'guide',
          day,
          time,
          text: `Nice work finishing “${node.label}”! Want to share a quick note in My journal for ${mentorFirst}, or grow your next branch on Roadmap?`,
          action: { label: 'Open My journal', link: 'activity' },
        })
      }
    }
    this.sheetOpen = false
    this.notify(exists ? 'Step marked in progress' : 'Step completed')
    this.persist()
  }

  onJournalShared(title: string) {
    const label = title.trim() || 'progress update'
    const mentorFirst = this.members[this.otherId()]?.first || 'your mentor'
    this.recordAction(`Shared journal update with ${mentorFirst}: ${label}`)
    if (this.proactiveMessages.length > 0) {
      const { day, time } = this.nowStamp()
      this.proactiveMessages.push({
        id: `sync-journal-${Date.now().toString(36)}`,
        role: 'guide',
        day,
        time,
        text: `Shared your journal note with ${mentorFirst}. Keeping track like this makes every next step clearer.`,
        action: { label: 'View route', link: 'page:Roadmap' },
      })
    }
  }

  onCommunityAction(kind: 'asked' | 'answered', title: string) {
    this.recordAction(kind === 'asked' ? `Asked community: ${title}` : `Answered community question: ${title}`)
  }

  recordAction(entry: string) {
    this.activityLog = [...this.activityLog.slice(-14), entry]
  }

  private nowStamp() {
    const now = new Date()
    return {
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      day: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    }
  }

  private nextUnconnectedPeer(excludeId?: number) {
    const wantAlum = this.isPersonalizedMentor
    return this.members.find(
      (m) =>
        m.id !== this.me &&
        m.id !== this.otherId() &&
        m.id !== excludeId &&
        this.visibleMember(m.id) &&
        (!wantAlum || m.alum) &&
        !this.state.contacts?.[m.id],
    )
  }

  // Keep Routes' proactive chat 100% aware of real actions the user takes anywhere in the app.
  onPeerConnected(peerId: number) {
    const peer = this.members[peerId]
    if (!peer) return
    this.recordAction(`Connected with ${peer.name} (${peer.role})`)
    const nextPeer = this.nextUnconnectedPeer(peerId)
    const { day, time } = this.nowStamp()

    // Reconcile any older Routes message that suggested meeting this exact peer.
    let updatedWelcome = false
    this.proactiveMessages = this.proactiveMessages.map((msg) => {
      if (msg.id === 'mentor-welcome-2' && msg.action?.link === `match:${peerId}`) {
        updatedWelcome = true
        return nextPeer
          ? {
              ...msg,
              day,
              time,
              text: `Saw you already connected with ${peer.first} — nice move! Next at your level: ${nextPeer.first} (${nextPeer.role}) is also open to connecting.`,
              action: { label: `Meet ${nextPeer.first}`, link: `match:${nextPeer.id}` },
            }
          : {
              ...msg,
              day,
              time,
              text: `Saw you already connected with ${peer.first} — nice move! Tap Network anytime to grow fresh peer matches.`,
              action: { label: `Message ${peer.first}`, link: `peerChat:${peer.id}` },
            }
      }
      if (msg.action?.link === `match:${peerId}`) {
        return { ...msg, action: { label: `Message ${peer.first}`, link: `peerChat:${peer.id}` } }
      }
      return msg
    })

    // If they already had a conversation going (didn't just replace the initial welcome), drop a live acknowledgment bubble.
    if (!updatedWelcome && this.proactiveMessages.length > 0) {
      this.proactiveMessages.push({
        id: `sync-conn-${peerId}-${Date.now().toString(36)}`,
        role: 'guide',
        day,
        time,
        text: nextPeer
          ? `Nice — you connected with ${peer.first}. Next up if you want another intro: ${nextPeer.first} (${nextPeer.role}).`
          : `Nice — you connected with ${peer.first}. You can chat with them anytime from Chats.`,
        action: nextPeer
          ? { label: `Meet ${nextPeer.first}`, link: `match:${nextPeer.id}` }
          : { label: `Message ${peer.first}`, link: `peerChat:${peer.id}` },
      })
    }
  }

  onPauseToggled() {
    if (!this.isPersonalizedMentor) return
    const paused = !!this.mentor.paused
    this.recordAction(paused ? 'Paused helping others (peer networking locked)' : 'Resumed helping others (peer networking unlocked)')
    const { day, time } = this.nowStamp()
    const nextPeer = this.nextUnconnectedPeer()
    const rawFirst = this.members[seekerId]?.first || ''
    const mentee = !rawFirst || ['you', 'your', 'your mentee', 'member'].includes(rawFirst.trim().toLowerCase()) ? 'Your mentee' : rawFirst
    this.proactiveMessages = this.proactiveMessages.map((msg) => {
      if (msg.id !== 'mentor-welcome-2') return msg
      if (paused) {
        return {
          ...msg,
          day,
          time,
          text: `You paused helping others, so peer intros are on hold for now. ${mentee}’s journal and your chat with them stay open.`,
          action: { label: 'Unlock peer networking', link: 'mentorNode:locked' },
        }
      }
      return nextPeer
        ? {
            ...msg,
            day,
            time,
            text: `You’re open to helping again — peer networking is unlocked. ${nextPeer.first} (${nextPeer.role}) is at your level and open to connecting.`,
            action: { label: `Meet ${nextPeer.first}`, link: `match:${nextPeer.id}` },
          }
        : {
            ...msg,
            day,
            time,
            text: `You’re open to helping again — peer networking is unlocked! Tap Network to grow fresh matches.`,
            action: { label: 'Open Network', link: 'page:MentorHome' },
          }
    })
  }

  // ---- Second call ----------------------------------------------------------------------
  callStage(): Stage {
    const { mentor, seeker } = this
    if (mentor.slot && seeker.confirmed)
      return seeker.attended === mentor.slot && mentor.attended === mentor.slot ? 'completed' : 'booked'
    if (mentor.slot) return 'held'
    if (seeker.proposed) return 'requested'
    if (seeker.passed) return 'declined'
    if (!seeker.progress) return 'ended'
    if (mentor.encouragement) return 'replied'
    return seeker.progress.kind === 'stuck' ? 'stuck' : 'shared'
  }
  unanswered = () => !!this.seeker.progress && !this.mentor.encouragement
  callSig = () => [this.callStage(), this.mentor.slot, this.seeker.proposed].join('|')
  myTask = () => (!this.primaryMentor() && this.seeker.debrief?.task) || this.circle.task
  draftOf = (form: string) => (this.fuDrafts[this.selected + ':' + form] ||= {})
  dropDraft = (form: string) => { delete this.fuDrafts[this.selected + ':' + form] }
  // What a view shows in a form that was left half written.
  unsentOf = (form: string): Record<string, string | undefined> => this.fuDrafts[this.selected + ':' + form] ?? {}

  // ---- Debrief --------------------------------------------------------------------------
  get beforeInvitation() {
    return this.shown === 'Path' && !this.hasCircle() && !this.state.inviteLater && !this.state.reflection
  }
  get reflecting() { return this.sheetOpen && this.historyStack.at(-1) === 'callReflection' }
  reflectionStarters() {
    const name = this.members[this.otherId()].first
    return this.primaryMentor()
      ? [name+' is working on ', 'I offered to ', 'I want to follow up on ']
      : ['I didn’t know that ', name+' suggested ', 'I’ll stop worrying about ']
  }
  private finishReflection(deferred:boolean) {
    this.dbCapture()
    const {takeaway,rating} = this.dbDraft()
    this.state.reflection = {takeaway:takeaway.trim(),rating,deferred}
    delete this.dbDrafts[this.selected]
    this.sheetOpen = false
    this.persist()
  }
  dbMine = () => this.me === seekerId
  dbSeed = (): DbDraft => ({ task: this.circle.task, when: dbWhen[1], takeaway: '', rating: '' })
  dbDraft(): DbDraft {
    if (!this.dbDrafts[this.selected]) {
      const { task, when } = this.state.deferred || this.state.debrief || {}
      const plan = this.state.deferred || this.state.debrief
      const { takeaway, rating } = (this.reflecting ? this.state.reflection || plan : plan || this.state.reflection) || {}
      const seed = this.dbSeed()
      this.dbDrafts[this.selected] = {
        task: task ?? seed.task, when: when ?? seed.when, takeaway: takeaway ?? '', rating: rating || '',
      }
    }
    return this.dbDrafts[this.selected]
  }
  dbStarted() {
    const d = this.dbDrafts[this.selected]
    return !!d && !!(d.takeaway.trim() || d.rating || d.task !== this.circle.task || d.when !== dbWhen[1])
  }

  // ---- Circles --------------------------------------------------------------------------
  alumniFor = (job: string) =>
    this.members.filter((p) => p.alum && p.school === this.circle.school && p.currentRole === job)
  catalog(): Group[] {
    if (this.career) return sectors
    return roleCatalog.flatMap(([id, label, job, symbol, tags, task, meetup], i) => {
      const alumni = this.alumniFor(job)
      if (!alumni.length || job === this.circle.job) return []
      return [{
        id, title: label + ' at ' + this.circle.school, symbol, tags, task, meetup, day: 18 + i, time: '17:00',
        detail: task, people: alumni.map((p) => p.id),
        why: alumni.map((p) => p.role.split(' at ')[1]).join(' · ') + ' · ' + alumni.length + ' ' + (alumni.length === 1 ? 'alum' : 'alumni'),
      }]
    })
  }
  homeGroup = (): Group => ({
    id: 'main',
    title: this.circle.title,
    symbol: this.career ? 'briefcase-business' : 'graduation-cap',
    tags: this.circle.tags,
    why: this.circle.personalized
      ? (this.circle.route || this.circle.goal)
      : this.career
        ? this.founders ? 'Building a company from first customer to scale' : 'Clinical trials and research operations'
        : this.alumniFor(this.circle.job).length + ' alumni · ' +
          this.alumniFor(this.circle.job).map((p) => p.role.split(' at ')[1]).join(', '),
  })
  groups(): Group[] {
    if (!this.career) return [...(this.alumniFor(this.circle.job).length ? [this.homeGroup()] : []), ...this.catalog()]
    return [
      this.homeGroup(),
      ...this.catalog(),
      ...(this.state.created || []),
      ...(this.otherAccount().created || []).filter((g) => g.invited),
    ]
  }
  groupById = (id?: string) => this.groups().find((g) => g.id === id)
  joined = (g: Group) =>
    this.hasCircle() && (g.id === 'main' || g.owner === this.me || !!this.state.memberships?.includes(g.id))
  visibleMember = (id: number) => {
    if (id !== mentorId && id !== seekerId) return id < 9 || !!this.members[id]?.directory
    return !!this.accounts[id].inCircle
  }
  currentGroup(): Group {
    const g = this.groupById(this.state.focus)
    return g && this.joined(g) ? g : this.homeGroup()
  }
  inMain = () => this.currentGroup().id === 'main'
  participants(g: Group): number[] {
    if (g.id === 'main') return this.members.filter((p) => this.visibleMember(p.id)).map((p) => p.id)
    return [
      ...(g.people || []),
      ...[seekerId, mentorId].filter((id) => {
        if (!this.visibleMember(id) && g.owner == null) return false
        return g.owner === id || !!this.accounts[id].memberships?.includes(g.id)
      }),
    ]
  }
  invitations(): Group[] {
    if (!this.hasCircle()) return []
    return this.groups().filter(
      (g) => g.invited && g.owner !== this.me && !this.joined(g) && !this.state.dismissed?.includes(g.id),
    )
  }
  // The circles a search shows, grouped the way the explorer lists them.
  explore(value: string) {
    const terms = norm(value).split(/[^a-z0-9]+/)
      .filter((w) => w && !['to', 'from', 'in', 'de', 'a', 'en', 'the', 'into', 'para'].includes(w))
    const visible = this.groups().filter((g) => this.joined(g) || g.owner == null || this.invitations().includes(g))
    const includesWord = (g: Group, w: string) =>
      norm(g.title + ' ' + (g.tags || '') + ' ' + (g.sector ? this.groupById(g.sector)?.title || '' : '')).includes(w)
    const matches = visible.filter((g) => terms.every((w) => includesWord(g, w)))
    const related = !matches.length
      ? visible.filter((g) => terms.some((w) => w.length >= 3 && includesWord(g, w))).slice(0, 2)
      : []
    const suggested = matches.filter((g) => !this.joined(g) && g.owner == null)
    if (this.career) suggested.sort((a, b) => Number(b.id === 'health') - Number(a.id === 'health'))
    return {
      matches, related, suggested,
      mine: matches.filter((g) => this.joined(g)),
      invited: matches.filter((g) => g.owner != null && !this.joined(g)),
    }
  }

  // ---- Messages -------------------------------------------------------------------------
  thread = () =>
    [seekerId, mentorId]
      .flatMap((id) => (this.accounts[id].sent || []).map((m) => ({ ...m, from: id })))
      .sort((a, b) => a.at - b.at)
  unreadCount = () =>
    Math.max(0, (this.otherAccount().sent?.length || 0) - (this.state.seen || 0)) + (this.demoRole === 'worker' ? 0 : this.invitations().length)

  // ---- Saving and syncing ---------------------------------------------------------------
  notify(text: string) {
    this.toast = text
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.toast = ''
      this.render()
    }, 2600)
    this.render()
  }
  // The paired demo keeps private reflections on their own phone, including across
  // scenario switches. Only what a person chose to share travels to the other one.
  sharedWorlds(): Pair[] {
    const snapshot: Pair[] = structuredClone(this.worlds)
    for (const pair of snapshot)
      for (const account of Object.values(pair))
        for (const field of privateFields) delete account[field]
    return snapshot
  }
  receiveWorlds(snapshot: Pair[]) {
    for (const [i, pair] of snapshot.entries()) {
      if (!this.worlds[i]) continue
      for (const id of [seekerId, mentorId])
        for (const field of privateFields)
          if (field in this.worlds[i][id]) (pair[id] as Record<string, unknown>)[field] = this.worlds[i][id][field]
      this.worlds[i] = pair
    }
  }
  persist() {
    if (this.paired) parent.postMessage({ type: 'activity', worlds: this.sharedWorlds() }, '*')
    else if (this.customCircle?.personalized) this.savePersonalizedState()
    else if (!this.demoRole)
      try {
        localStorage.setItem(key, JSON.stringify({ selected: this.selected, worlds: this.worlds }))
      } catch {
        this.notify('Changes last until you close this demo.')
      }
    this.render()
  }
  // The stage of the paired demo tells each phone which profile it shows and what the other did.
  receive({ snapshot, code }: { snapshot: Pair[] | null; code: number }) {
    if (![0, 7, 10, 17].includes(code)) return
    if (snapshot) this.receiveWorlds(snapshot)
    const change = code !== this.selected
    this.selected = code
    if (change) {
      this.toast = ''
      this.go(this.hasCircle() ? 'Home' : 'Path')
      return
    }
    const { historyStack, mentor, seeker } = this
    if (this.page === 'Chat' && (this.otherAccount().sent?.length || 0) > (this.state.seen || 0)) {
      this.state.seen = this.otherAccount().sent!.length
      this.persist()
    } else this.render()
    if (this.sheetOpen && !this.sheetEl?.querySelector('form')) {
      const route = historyStack.at(-1)
      if (route === 'group' && mentor.reply) historyStack[historyStack.length - 1] = 'shared:0'
      if (route === 'shared:7' && !seeker.reply) this.closeSheet()
      else this.render()
    }
    if (this.sheetOpen && this.sheetEl?.querySelector('#direct') && !seeker.requests[mentorId]) this.closeSheet()
  }

  // ---- Navigation -----------------------------------------------------------------------
  openSheet(route: string, back = false) {
    if (!this.sheetOpen) this.historyStack = []
    if (!back) this.historyStack.push(route)
    this.sheetOpen = true
    this.sheetKey++
    this.render()
  }
  closeSheet() {
    if (this.reflecting) return this.finishReflection(true)
    this.sheetOpen = false
    this.render()
  }
  go(name: string) {
    if (name === 'Home') {
      this.state.focus = 'main'
    }
    this.sheetOpen = false
    this.filter = name === 'Alumni' ? (this.career && !this.circle.school ? 'In the field' : 'Alumni') : 'All'
    this.page = (name === 'Alumni' ? 'People' : name) as Page
    if (this.page !== 'Chat') this.toast = ''
    if (this.page !== 'Circles') this.search = ''
    this.scrolls++
    this.render()
  }
  // Opens a debrief step, reusing the sheet history when the step is already on it.
  private dbOpen(route: string, fresh = false) {
    if (fresh) this.sheetOpen = false
    const at = this.sheetOpen ? this.historyStack.lastIndexOf(route) : -1
    if (at >= 0) {
      this.historyStack.length = at + 1
      this.openSheet(route, true)
    } else this.openSheet(route)
  }
  private finishExchange(message: string, other?: Account) {
    if (other) other.read = false
    this.sheetOpen = false
    this.persist()
    this.notify(message)
  }
  // The other phone changed this moment while the sheet was open: show the new state, keep drafts.
  private staleExchange() {
    const who = this.primaryMentor() ? this.firstName() : this.guideName()
    this.sheetOpen = false
    this.openSheet(this.primaryMentor() ? 'impact' : 'step')
    this.notify(who + ' just changed this. Take another look.')
    return true
  }
  private pausedExchange() {
    this.sheetOpen = false
    this.notify(this.guideName() + ' paused new messages. Your draft is saved.')
    return true
  }
  private field = (selector: string) => this.sheetEl?.querySelector<Field>(selector) ?? null
  private complain(field: Field, message: string) {
    field.setCustomValidity(message)
    field.reportValidity()
    field.setCustomValidity('')
  }

  // ---- Every button ---------------------------------------------------------------------
  act(route: string, slot?: string) {
    const [act, id] = route.split(':')
    if (this.pathAction(act) || this.debriefAction(act, id) || this.groupAction(act, id) ||
      this.messageAction(act, id) || this.followUpAction(act, slot)) return
    const { state, mentor, seeker } = this
    switch (act) {
      case 'switch':
        if (this.demoRole) return
        if (+id === this.selected) {
          this.closeSheet()
          break
        }
        this.selected = +id
        this.draft = undefined
        this.toast = ''
        this.go(this.hasCircle() ? 'Home' : 'Path')
        this.persist()
        break
      case 'close':
        this.closeSheet()
        break
      case 'back':
        this.historyStack.pop()
        this.openSheet(this.historyStack.at(-1)!, true)
        break
      case 'page':
        this.go(id)
        break
      case 'filter':
        this.filter = id
        this.render()
        break
      case 'updates':
        state.read = true
        this.persist()
        this.openSheet(route)
        break
      case 'save': {
        const on = state.saved.includes(id)
        state.saved = on ? state.saved.filter((x) => x !== id) : [id, ...state.saved]
        this.persist()
        if (!this.sheetOpen) this.notify(on ? 'Removed from Saved' : 'Added to Saved')
        break
      }
      case 'cancel':
        if (+id === mentorId) delete mentor.directAnswer
        delete state.requests[id]
        this.sheetOpen = false
        this.persist()
        this.notify('Request removed')
        break
      case 'rsvp':
        state.going = !state.going
        this.sheetOpen = false
        this.persist()
        this.notify(state.going ? 'Seat reserved in demo' : 'Seat released')
        break
      case 'publish': {
        if (!this.draft) break
        const firstTime = !state.arrival
        seeker.joined = false
        state.arrival = this.draft
        mentor.read = false
        this.persist()
        this.go('Home')
        if (firstTime && !this.career) this.openSheet('reply')
        else this.notify('Arrival story updated')
        break
      }
      case 'remove':
        state.arrival = null
        if (!this.career) state.reply = null
        mentor.thanked = false
        this.sheetOpen = false
        this.persist()
        this.notify('Story removed')
        break
      default:
        this.openSheet(route)
    }
  }

  private pathAction(act: string) {
    if (['joinAfterCall', 'laterAfterCall', 'showInvitation'].includes(act)) {
      if (this.hasCircle()) return true
      this.state.inviteLater = act === 'laterAfterCall'
      if (act === 'joinAfterCall') {
        this.state.inCircle = true
        if (this.demoRole === 'worker' && !this.circle.personalized) {
          this.mentor.sent ??= [{text:this.founders ? 'Great talking today! Send me your first interview question when it’s ready.' : 'Great talking today! Send me your CV line when it’s ready.',at:Date.now()}]
        }
        this.state.focus = 'main'
        this.go(this.isPersonalizedMentor ? 'MentorHome' : 'Home')
      } else this.go('Path')
      this.persist()
      return true
    }
    if (act !== 'acceptPractice' && act !== 'skipPractice') return false
    if (this.hasCircle() || !this.canPractice()) return true
    const { seeker } = this
    if (act === 'skipPractice') {
      seeker.skipPractice = true
      this.go('Path')
    } else {
      seeker.inCircle = true
      delete seeker.skipPractice
      seeker.focus = 'main'
      this.go('Home')
      this.openSheet('person:3')
    }
    this.persist()
    return true
  }

  // Copies what is typed in the open debrief form into the draft.
  private dbCapture() {
    const d = this.dbDrafts[this.selected]
    const form = this.sheetOpen ? this.sheetEl?.querySelector<HTMLFormElement>('form[id^=db]') : null
    if (!d || !form) return
    const takeaway = form.querySelector<Field>('[data-name=takeaway]')
    if (takeaway) d.takeaway = takeaway.value
    for (const name of ['task', 'when', 'rating'] as const) {
      const value = new FormData(form).get(name)
      if (value != null) d[name] = String(value)
    }
  }
  private debriefAction(act: string, id?: string) {
    if (!act?.startsWith('db')) return false
    if (this.reflecting && act === 'dbDefer') {
      this.finishReflection(true)
      return true
    }
    if (!this.dbMine() && !(this.reflecting && ['dbStarter','dbExample','dbClearRating'].includes(act))) return true
    const { seeker, selected } = this
    switch (act) {
      case 'dbStart':
      case 'dbResume':
        this.dbDraft()
        this.dbOpen('dbReflect', true)
        break
      case 'dbEdit':
        delete this.dbDrafts[selected]
        this.dbDraft()
        this.dbOpen('dbReflect')
        break
      case 'dbClearRating': {
        const radio = this.field('[name=rating]:checked') as HTMLInputElement | null
        if (radio) {
          radio.checked = false
          this.dbDraft().rating = ''
          radio.focus()
        }
        break
      }
      case 'dbStarter': {
        const field = this.field('[data-name=takeaway]') as HTMLTextAreaElement | null
        const text = this.reflectionStarters()[+id!]
        if (!field || text == null) break
        const next = field.value.trim() ? field.value.trimEnd() + '\n' + text : text
        if (next.length > field.maxLength) {
          field.focus()
          break
        }
        field.value = next
        this.dbDraft().takeaway = field.value
        field.focus()
        field.setSelectionRange(field.value.length, field.value.length)
        break
      }
      case 'dbExample': {
        const field = this.field('[data-name=takeaway]')
        if (!field) break
        if (field.value.trim()) {
          this.complain(field, 'Clear your note first to use the example.')
          return true
        }
        field.value = this.circle.personalized
          ? (this.primaryMentor()
              ? `I offered to follow up with ${this.firstName()} on: ${this.circle.task}`
              : this.circle.sample)
          : this.primaryMentor()
            ? (this.founders ? 'I offered to review Paquita’s first customer interview.' : this.career ? 'I offered to review how Paquita describes a shift handover on her CV.' : 'I offered to help Álex prepare a short client demo.')
            : dbSamples[this.circle.job] || ''
        this.dbDraft().takeaway = field.value
        break
      }
      case 'dbDefer': {
        this.dbCapture()
        const d = this.dbDrafts[selected]
        if (seeker.debrief) {
          // Editing a saved plan: keep the saved plan and drop the unsaved edits.
          delete this.dbDrafts[selected]
          this.sheetOpen = false
          this.notify('Your saved plan is unchanged')
          break
        }
        seeker.deferred = { ...(d || {}), at: Date.now() }
        delete this.dbDrafts[selected]
        this.sheetOpen = false
        this.persist()
        this.notify('Saved for later · Find it on Home')
        break
      }
      case 'dbSave': {
        const d = this.dbDraft()
        if (!d.task.trim()) {
          this.dbOpen('dbTask')
          break
        }
        const edited = !!seeker.debrief
        seeker.debrief = {
          task: d.task.trim(), when: d.when, takeaway: d.takeaway.trim(), rating: d.rating || null, mentor: mentorId,
        }
        delete seeker.deferred
        delete this.dbDrafts[selected]
        this.sheetOpen = false
        this.persist()
        this.notify(edited ? 'Plan updated' : 'Plan saved · Only you can see it')
        break
      }
      default:
        return false
    }
    return true
  }

  private activate(id: string) {
    this.state.focus = id
    this.go('Home')
    this.persist()
  }
  private groupAction(act: string, id: string) {
    if (['joinCircle', 'choose', 'invite', 'decline', 'leave', 'seat'].includes(act) &&
      (!this.hasCircle() || !this.groupById(id))) return true
    const { state } = this
    switch (act) {
      case 'joinCircle':
        if (this.groupById(id)!.owner != null && !this.invitations().some((g) => g.id === id)) return true
        state.dismissed = state.dismissed?.filter((k) => k !== id)
        state.memberships = [...new Set([...(state.memberships || []), id])]
        this.activate(id)
        break
      case 'choose':
        if (!this.joined(this.groupById(id)!)) return true
        this.activate(id)
        break
      case 'invite':
        this.groupById(id)!.invited = true
        this.finishExchange('Invitation available in Messages', this.otherAccount())
        break
      case 'decline':
        state.dismissed = [...(state.dismissed || []), id]
        this.finishExchange('Invitation dismissed')
        break
      case 'leave':
        state.memberships = (state.memberships || []).filter((k) => k !== id)
        state.events = state.events?.filter((k) => k !== id)
        this.activate('main')
        break
      case 'seat':
        state.events = state.events?.includes(id) ? state.events.filter((k) => k !== id) : [...(state.events || []), id]
        this.finishExchange(state.events.includes(id) ? 'Seat reserved in demo' : 'Seat released')
        break
      default:
        return false
    }
    return true
  }

  enterChat(topic?: string) {
    this.chatReturn = this.page === 'Path' ? 'Path' : this.page === 'Messages' ? 'Messages' : 'Home'
    this.toast = ''
    if (topic) this.chatDrafts[this.selected] = { ...this.chatDrafts[this.selected], topic }
    this.state.seen = this.otherAccount().sent?.length || 0
    this.go('Chat')
    this.persist()
  }
  private messageAction(act: string, id: string) {
    switch (act) {
      case 'thread':
        this.enterChat()
        break
      case 'chatFrom':
        this.enterChat(this.groupById(id)?.title)
        break
      case 'noTopic':
        delete this.chatDrafts[this.selected]?.topic
        this.render()
        break
      case 'mainPeople':
        this.state.focus = 'main'
        this.go('People')
        this.persist()
        break
      default:
        return false
    }
    return true
  }
  typeMessage(text: string) {
    this.chatDrafts[this.selected] = { ...this.chatDrafts[this.selected], text }
    this.render()
  }
  sendMessage() {
    const { state, selected } = this
    const text = this.chatDrafts[selected]?.text?.trim()
    if (!text || (!this.primaryMentor() && this.mentor.paused)) return
    state.sent = [...(state.sent || []), { text, at: Date.now(), topic: this.chatDrafts[selected]?.topic }]
    delete this.chatDrafts[selected]
    this.persist()
  }

  private followUpAction(act: string, slot?: string) {
    const { state, mentor, seeker } = this
    switch (act) {
      case 'resetDemo':
        this.worlds = scenarios.map(() => newPair())
        this.unsent = {}
        this.agentChats = {}
        this.askDraft = ''
        this.chatDrafts = {}
        this.fuDrafts = {}
        this.dbDrafts = {}
        this.draft = undefined
        this.selected = this.demoRole === 'worker' ? 10 + seekerId : seekerId
        this.go('Path')
        this.persist()
        this.notify('Demo restarted')
        break
      case 'join':
        if (!this.hasCircle()) return true
        state.joined = !state.joined
        this.sheetOpen = false
        this.persist()
        break
      case 'thank':
        state.thanked = true
        this.sheetOpen = false
        this.persist()
        break
      case 'example': {
        const field = this.field('[name=note]')
        if (!field) break
        if (field.value.trim() && field.value !== this.circle.sample) {
          this.complain(field, 'Clear your note to use the example.')
          field.focus()
          return true
        }
        field.value = this.circle.sample
        this.draftOf(field.form!.id).note = field.value
        break
      }
      case 'pause':
        mentor.paused = !mentor.paused
        this.onPauseToggled()
        this.finishExchange(
          this.isPersonalizedMentor
            ? (mentor.paused ? 'Helping paused · Peer networking locked' : 'Helping resumed · Peer networking unlocked')
            : (mentor.paused ? 'New messages paused' : 'Open to messages again'),
        )
        break
      case 'attend':
      case 'undoAttendance':
        if (this.callStage() !== 'booked' || (slot && slot !== mentor.slot)) return this.staleExchange()
        if (act === 'attend') state.attended = mentor.slot
        else delete state.attended
        this.finishExchange(this.callStage() === 'completed' ? 'Second call completed' : 'Attendance updated', this.otherAccount())
        break
      case 'confirmCall':
        if (this.primaryMentor() || this.callStage() !== 'held') break
        if (slot && slot !== mentor.slot) return this.staleExchange()
        seeker.confirmed = true
        seeker.passed = false
        this.go(this.page === 'Path' || !this.hasCircle() ? 'Path' : 'Meetups')
        this.finishExchange('Second call booked · You both confirmed', mentor)
        break
      case 'passCall':
        if (this.primaryMentor() || this.callStage() !== 'held') break
        if (slot && slot !== mentor.slot) return this.staleExchange()
        delete mentor.slot
        delete seeker.proposed
        seeker.confirmed = false
        seeker.passed = true
        this.finishExchange('Invitation declined · You can suggest a time later', mentor)
        break
      case 'acceptTime':
        if (!this.primaryMentor() || !seeker.proposed) break
        if (slot && slot !== seeker.proposed) return this.staleExchange()
        mentor.slot = seeker.proposed
        delete seeker.proposed
        seeker.confirmed = true
        seeker.passed = false
        this.go(this.page === 'Path' || !this.hasCircle() ? 'Path' : 'Meetups')
        this.finishExchange('Second call booked · You both confirmed', seeker)
        break
      default:
        return false
    }
    return true
  }

  // ---- Every form in the sheet ----------------------------------------------------------
  // Typing never re-renders: fields are uncontrolled and their drafts are kept here.
  typed(target: EventTarget) {
    const field = target as Field
    field.setCustomValidity?.('')
    const form = field.form
    const name = field.name || field.dataset?.name
    if (!form || !name) return
    if (form.id.startsWith('db') && this.dbDrafts[this.selected] && name in this.dbDrafts[this.selected])
      this.dbDrafts[this.selected][name as keyof DbDraft] = field.value
    if (form.id === 'request') this.unsent[this.selected + ':' + form.dataset.id] = field.value
    if (fuForms.includes(form.id) && field.type !== 'hidden') this.draftOf(form.id)[name] = field.value
  }
  submit(form: HTMLFormElement) {
    const data = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)]))
    for (const name in data) {
      if (!data[name].trim()) {
        const field = form.elements.namedItem(name) as Field
        this.complain(field, 'Please add some text.')
        return
      }
    }
    if (this.debriefSubmit(form, data) || this.groupSubmit(form, data) || this.followUpSubmit(form, data)) return
    const { state, mentor, seeker, selected } = this
    if (form.id === 'direct') {
      mentor.directAnswer = data.answer
      seeker.read = false
      this.sheetOpen = false
      this.persist()
      this.notify('Answer available to ' + this.firstName())
    } else if (form.id === 'advice') {
      state.joined = false
      state.reply = data.advice.trim()
      if (this.primaryMentor()) seeker.read = false
      else mentor.read = false
      this.sheetOpen = false
      this.persist()
    } else if (form.id === 'request') {
      const to = form.dataset.id!
      if (+to === mentorId && mentor.paused) {
        this.sheetOpen = false
        this.notify('Private questions are paused. Draft kept.')
        return
      }
      delete this.unsent[selected + ':' + to]
      state.requests[to] = data.body
      if (+to === mentorId) mentor.read = false
      this.sheetOpen = false
      this.persist()
      this.notify(+to === mentorId ? 'Question available to ' + this.guideName() : 'Intro saved to My requests · Demo')
    } else if (form.id === 'arrival') {
      this.draft = { company: data.company, story: data.story }
      this.openSheet('preview')
      this.historyStack.splice(-2, 1, 'arrivalDraft')
    }
  }
  private debriefSubmit(form: HTMLFormElement, data: Record<string, string>) {
    if (this.reflecting && form.id === 'dbReflect') {
      this.finishReflection(false)
      return true
    }
    if (!form.id.startsWith('db')) return false
    if (!this.dbMine()) return true
    const d = this.dbDraft()
    if (form.id === 'dbReflect') {
      d.takeaway = form.querySelector<Field>('[data-name=takeaway]')!.value
      d.rating = data.rating || ''
      this.dbOpen('dbTask')
    } else if (form.id === 'dbTask') {
      d.task = data.task.trim()
      d.when = data.when || dbWhen[1]
      this.dbOpen('dbReview')
    } else return false
    return true
  }
  private groupSubmit(form: HTMLFormElement, data: Record<string, string>) {
    const { state } = this
    if (form.id === 'createCircle') {
      if (!this.career || ![this.homeGroup(), ...this.catalog()].some((g) => g.id === data.sector)) return true
      const existing = this.groups().find((g) => norm(g.title) === norm(data.title) && !state.dismissed?.includes(g.id))
      if (existing) {
        if (this.joined(existing)) this.activate(existing.id)
        else this.openSheet('inspect:' + existing.id)
        return true
      }
      const group: Group = {
        id: 'private-' + this.selected + '-' + Date.now(), owner: this.me, sector: data.sector,
        symbol: 'lock-keyhole', title: data.title.trim(), task: data.task.trim(),
      }
      state.created = [...(state.created || []), group]
      this.activate(group.id)
      return true
    }
    if (form.id === 'circleNote') {
      state.notes = { ...state.notes, [form.dataset.id!]: data.text }
      this.finishExchange('Private note saved')
      return true
    }
    return false
  }
  private followUpSubmit(form: HTMLFormElement, data: Record<string, string>) {
    const { mentor, seeker } = this
    const id = form.id
    switch (id) {
      case 'progress':
      case 'stuck': {
        if (this.primaryMentor()) return true
        if (mentor.paused) return this.pausedExchange()
        if (seeker.progress)
          seeker.earlier = [...(seeker.earlier || []), { ...seeker.progress, reply: mentor.encouragement || null }]
        const options = id === 'stuck' ? blockers : this.circle.outcomes
        seeker.progress = {
          milestone: options.includes(data.milestone) ? data.milestone : options[0],
          note: data.note.trim(), kind: id, at: Date.now(),
        }
        delete mentor.encouragement
        this.dropDraft(id)
        this.finishExchange((id === 'stuck' ? 'Sent to ' : 'Update shared with ') + this.guideName() + ' · Only they see it', mentor)
        break
      }
      case 'encourage':
        if (!this.primaryMentor() || !seeker.progress) return true
        if (data.about !== String(seeker.progress.at)) return this.staleExchange()
        mentor.encouragement = data.encouragement.trim()
        this.dropDraft(id)
        this.finishExchange('Reply sent to ' + this.firstName(), seeker)
        break
      case 'offer':
        if (!this.primaryMentor()) return true
        if (data.v !== this.callSig() || this.callStage() === 'completed') return this.staleExchange()
        delete seeker.attended
        delete mentor.attended
        mentor.slot = slots.includes(data.time) ? data.time : slots[0]
        delete seeker.proposed
        seeker.confirmed = false
        seeker.passed = false
        this.dropDraft(id)
        this.finishExchange('Time held · ' + this.firstName() + ' confirms to book', seeker)
        break
      case 'suggestTime':
        if (this.primaryMentor()) return true
        if (mentor.paused) return this.pausedExchange()
        if (data.v !== this.callSig() || this.callStage() === 'completed') return this.staleExchange()
        delete seeker.attended
        delete mentor.attended
        seeker.proposed = slots.includes(data.time) ? data.time : slots[0]
        delete mentor.slot
        seeker.confirmed = false
        seeker.passed = false
        this.dropDraft(id)
        this.finishExchange('Asked ' + this.guideName() + ' · Nothing is booked yet', mentor)
        break
      case 'mentorFeedback': {
        if (!this.primaryMentor()) return true
        const note = form.querySelector<Field>('[data-name=note]')?.value.trim() || ''
        mentor.feedback = { rating: data.rating || null, note, at: Date.now() }
        this.dropDraft(id)
        this.finishExchange('Saved privately · Only you see this')
        break
      }
      case 'mentorNote':
        if (!this.primaryMentor()) return true
        mentor.followup = data.note.trim()
        this.dropDraft(id)
        this.finishExchange('Follow-up sent to ' + this.firstName(), seeker)
        break
      default:
        return false
    }
    return true
  }
}
