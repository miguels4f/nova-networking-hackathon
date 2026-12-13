// The demo branch builds the single-phone community dynamically from the real person's
// Routes interview, call, feedback and (for mentors) the live Routes mentor interview.
// Never falls back to hardcoded María or Paquita profiles.
import { afterEach, expect, test, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CareerRoadmap, Circle } from './data'

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}

const seekerCircle: Circle = {
  title: 'AI & FDE Careers',
  goal: 'Forward Deployed Engineer',
  job: 'Forward Deployed Engineer',
  employer: 'AI',
  route: 'Aeronautical Engineer → AI Workflows → FDE',
  tags: 'ai fde engineering clients',
  personalized: true,
  roleMode: 'seeker',
  headline: 'From Aeronautical Engineer to AI',
  inviteReason: 'Meet engineers who moved into client-facing AI roles and compare notes after your call with Elena.',
  callSummary: 'Elena suggested building two small AI workflows for real engineering problems.',
  members: [
    { id: 0, name: 'Elena Vargas', first: 'Elena', role: 'Forward Deployed Engineer · AI', topic: 'Engineering to AI', story: 'I moved from aerospace systems into client-facing AI by shipping two small prototypes.', alum: true, initialsAvatar: true },
    { id: 1, name: 'Diego Serrano', first: 'Diego', role: 'AI Solutions Engineer', topic: 'First AI projects', story: 'Showing a working workflow beat any certificate.', alum: true, initialsAvatar: true },
    { id: 2, name: 'Carmen Morales', first: 'Carmen', role: 'Senior FDE', topic: 'Client discovery', story: 'Lead with the operational bottleneck, not the model.', alum: true, initialsAvatar: true },
    { id: 3, name: 'Sofía Delgado', first: 'Sofía', role: 'Industrial Engineer', topic: 'AI workflow demos', story: 'Building two LLM workflows after work and looking for feedback.', alum: false, initialsAvatar: true },
    { id: 4, name: 'Adrián Prieto', first: 'Adrián', role: 'Systems Engineer', topic: 'Portfolio prep', story: 'Comparing how to explain aerospace work to AI teams.', alum: false, initialsAvatar: true },
    { id: 5, name: 'Tomás Navarro', first: 'Tomás', role: 'FDE Lead', topic: 'Interviews', story: 'We test how you scope messy customer problems.', alum: true, initialsAvatar: true },
    { id: 6, name: 'Elena Bravo', first: 'Elena', role: 'Mechanical Engineer', topic: 'Python & APIs', story: 'Learning LLM tool-calling while keeping my day job.', alum: false, initialsAvatar: true },
    { id: 7, name: 'Javier Milagro', first: 'Javier', role: 'Aeronautical Engineer', topic: 'Moving into AI', story: 'Moving from aerospace analysis into a client-facing AI role.', alum: false, initialsAvatar: true },
    { id: 8, name: 'Marcos Ferrer', first: 'Marcos', role: 'Data Analyst', topic: 'Transitioning to FDE', story: 'Exploring technical customer roles in Madrid.', alum: false, initialsAvatar: true },
  ],
  questions: [
    ['How did you frame aerospace work for AI teams?', 1, 'This week'],
    ['What mattered in your first FDE interview?', 2, 'This week'],
    ['Which small AI project convinced hiring managers?', 5, 'Last week'],
  ],
  storyQuote: 'My engineering background was my biggest advantage with clients.',
  timeline: [
    ['Earlier', 'Systems Engineer'],
    ['Transition', 'Built first LLM workflows'],
    ['Today', 'Forward Deployed Engineer'],
  ],
  meetup: 'Breaking into Forward Deployed Engineering',
  place: 'Online · Private audio room',
  event: 'Walk through one real AI workflow with peers.',
  peer: 'Also building AI workflows',
  peerMatch: 'Sofía is also building AI workflows after work.',
  question: 'How did you land your first client-facing AI job coming from engineering?',
  reason: 'Elena made a similar move from traditional engineering into AI.',
  task: 'Build one small Python + LLM workflow for a real problem this week.',
  receipt: 'I built my first workflow demo and got an FDE interview!',
  context: 'Elena suggested starting with two small AI workflows for real problems.',
  hint: 'Keep the first demo under five minutes and grounded in one real bottleneck.',
  placeholder: 'What I built after our call…',
  outcomes: ['I built my first AI workflow', 'I got feedback on my positioning', 'I booked an AI interview'],
  follow: 'Review your AI workflow demo',
  sample: 'Elena helped me see my aerospace background is a selling point with clients.',
  featuredQuestions: ['How do you bridge from aerospace into AI?', 'What small AI project stands out most?'],
  questionIdeas: [['Positioning', 'How do I frame aerospace analysis for AI teams?']],
  routesSuggestions: [{ question: 'How do I start my workflow?', text: 'Start small and share it with Sofía.', link: 'match:3', label: 'Practice with Sofía' }],
  practiceCopy: 'Trade five-minute AI workflow demos with a peer.',
  landedLabel: 'I landed a Forward Deployed Engineer role',
}

const seekerRoadmap: CareerRoadmap = {
  originLabel: 'Aeronautical Engineer',
  originSub: 'Madrid',
  callLabel: 'Call with Elena',
  destinationLabel: 'Forward Deployed Engineer',
  headline: 'Your route toward Forward Deployed Engineer',
  mentorDraft: 'Hi Elena, thank you again for the call! Starting with a small Python + LLM workflow and will share it soon.',
  mentorJoined: false,
  mentorInviteUrl: '/community/?mentor=tok123',
  source: 'claude_web',
  nodes: [
    {
      id: 'build', kind: 'build', label: 'First AI Workflow', phase: 'Build',
      title: 'Build one Python + LLM workflow for a real engineering problem',
      summary: 'Turn Elena’s advice into a 5-minute working demo.',
      whyFromCall: 'Elena said building beats taking a course.',
      microSteps: ['Pick one repetitive task', 'Build a Python script with Claude API'],
    },
    {
      id: 'learn', kind: 'learn', label: 'LLM API Course', phase: 'Learn',
      title: 'Short practical course on LLM workflows',
      summary: 'Focused study at your own pace.',
      whyFromCall: 'Builds naturally on your engineering background.',
      microSteps: ['Complete module 1'],
      resource: { title: 'Building with Claude API', url: 'https://example.com/course', source: 'Anthropic', why: 'Hands-on and concise.', kind: 'course' },
    },
    {
      id: 'profile', kind: 'profile', label: 'Profile & Radar', phase: 'Position',
      title: 'Reframe aerospace work for client-facing AI',
      summary: 'Lead with high-stakes engineering delivery.',
      whyFromCall: 'Elena said aerospace is your selling point.',
      microSteps: ['Update LinkedIn headline'],
      resource: { title: 'Forward-deployed engineers in AI', url: 'https://example.com/fde', source: 'CNBC', why: 'Shows current FDE market demand.', kind: 'article' },
      profileRewrite: {
        headlineBefore: 'Aeronautical Engineer',
        headlineAfter: 'Aeronautical Engineer → Client-Facing AI Workflows',
        bulletBefore: 'Structural analysis.',
        bulletAfter: 'Delivered high-reliability aerospace analyses; now building Python + LLM tools.',
        why: 'Positions engineering rigor as a client asset.',
      },
    },
    {
      id: 'community', kind: 'community', label: 'Peer & Mentor', phase: 'Connect',
      title: 'Practice demo with Sofía and update Elena',
      summary: 'Get quick peer feedback before a second chat.',
      whyFromCall: 'Elena invited you to share your first workflow.',
      microSteps: ['Message Sofía', 'Send Elena a 3-line update'],
      communityPeerId: 3,
    },
  ],
  proactiveDrops: [
    { id: 'drop-1', skill: 'briefing', skillLabel: 'Routes', time: 'Just now', text: 'I mapped your route after your call with Elena.', action: { label: 'View route', link: 'page:Roadmap' } },
    { id: 'drop-2', skill: 'radar', skillLabel: 'Article', time: 'Just now', text: 'Fresh article on FDE demand:', resource: { title: 'Forward-deployed engineers in AI', url: 'https://example.com/fde', source: 'CNBC', why: 'Matches your target role.', kind: 'article' } },
  ],
}

const mentorCircle: Circle = {
  ...seekerCircle,
  roleMode: 'mentor',
  headline: 'Keep helping engineers reach AI roles',
  inviteReason: 'Connect with other FDEs and help engineers working on their first AI demos.',
  callSummary: 'You spoke with Javier about moving from aeronautical engineering into AI.',
  mentorHighlights: {
    path: 'Systems engineering to Forward Deployed Engineer in AI',
    turningPoints: ['Built two real customer prototypes'],
    helpsWith: ['Framing engineering experience for AI teams'],
    adviceStyle: 'Direct and practical',
    aboutTheChat: 'Great energy and clear motivation.',
    seekerReady: 'Build one concrete LLM workflow this week.',
  },
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  document.body.innerHTML = ''
  history.replaceState(null, '', '/')
})

async function visit(search: string) {
  vi.resetModules()
  history.replaceState(null, '', '/' + search)
  document.body.innerHTML = '<div id="root"></div>'
  await act(async () => { await import('./main') })
  return document.querySelector('#root')!
}

test('seeker mode opens deadline-free vertical Logo-Graph, opens Routes Chat on request, and offers Mentor chat with ready draft & invite', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-seeker', account: { seekerId: 'demo-1' } }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/api/community/bootstrap')) {
      return new Response(JSON.stringify({ status: 'ready', role: 'seeker', circle: seekerCircle, roadmap: seekerRoadmap, source: 'claude' }), { status: 200 })
    }
    if (url.endsWith('/api/community/skill')) {
      return new Response(JSON.stringify({
        mode: 'claude',
        reply: 'Found a great hands-on guide for building LLM workflows at your own pace.',
        skillUsed: 'course',
        resource: { title: 'LLM Agents Practical Guide', url: 'https://example.com/llm', source: 'DeepLearning.AI', why: 'Self-paced and practical.', kind: 'course' },
        action: { type: 'none', id: -1, draft: '' },
      }), { status: 200 })
    }
    return new Response(JSON.stringify({ id: null }), { status: 200 })
  }))

  const user = userEvent.setup()
  const page = await visit('')
  // Opens directly on the clean vertical Logo-Graph with zero deadlines
  await waitFor(() => expect(page.querySelector('.rmTitle h1')?.textContent).toBe(seekerRoadmap.headline))
  expect(page.querySelectorAll('.rmBranch')).toHaveLength(4)
  expect(page.querySelector('.rmOriginBadge')?.textContent).toContain(seekerRoadmap.originLabel)
  expect(page.querySelector('.rmDestPill')?.textContent).toContain(seekerRoadmap.destinationLabel)
  expect(page.querySelector('dialog[open]')).toBeNull()
  expect(page.textContent).toContain('Call with Elena')
  expect(page.textContent).not.toMatch(/Week \d/i)
  expect(page.textContent).not.toContain('María')
  expect(page.textContent).not.toContain('Paquita')

  // Open WhatsApp-style Routes Chat
  await user.click(page.querySelector('[data-act="openRoutesChat"]')!)
  expect(page.querySelector('.waChatTitle')?.textContent).toContain('Forward Deployed Engineer')
  expect(page.textContent).toContain('I mapped your route after your call with Elena.')
  expect(page.textContent).not.toContain('Forward-deployed engineers in AI')
  expect(page.querySelectorAll('.waBubble')).toHaveLength(1)

  // Open '+' skills popover and run Course Finder live
  await user.click(page.querySelector('[data-act="toggleSkills"]')!)
  await user.click(page.querySelector('[data-act="skill:course"]')!)
  await waitFor(() => expect(page.textContent).toContain('LLM Agents Practical Guide'))

  // Tap back (<) to WhatsApp-style Chats list showing Routes (pinned) + Mentor with Draft & Invite
  await user.click(page.querySelector('[data-act="backToChats"]')!)
  expect(page.textContent).toContain('Chats')
  expect(page.querySelector('.waListWrap button:not(.waRow)')).toBeNull()
  expect(page.textContent).toContain('Elena Vargas')
  expect(page.textContent).toContain('Draft:')
  expect(page.textContent).toContain('Invite')

  // Open Mentor chat: ready draft pre-filled + WhatsApp-style Invite card
  await user.click(page.querySelector('[data-act="openChat:mentor"]')!)
  expect(page.textContent).toContain('Elena isn’t on Routes yet')
  expect(page.textContent).toContain('Invite Elena to Routes')
  const mentorInput = page.querySelector('textarea') as HTMLTextAreaElement
  expect(mentorInput.value).toContain('Hi Elena, thank you again for the call!')
  await user.click(screen.getByLabelText('Send to mentor'))
  expect(page.textContent).toContain('Sent with invite')
  await user.click(page.querySelector('[data-act="backToChats"]')!)
  // Completing a Roadmap step is immediately acknowledged in Routes Chat
  await user.click(page.querySelector('nav [data-act="page:Roadmap"]')!)
  await user.click(page.querySelector('[data-act="roadmap:build"]')!)
  await user.click(page.querySelector('[data-act="toggleNode:build"]')!)
  expect(page.querySelector('[data-act="growSeekerTree"]')).toBeTruthy()
  // Growing keeps the finished step and hangs the next one from it (it does not replace it)
  await user.click(page.querySelector('[data-act="growSeekerTree"]')!)
  await waitFor(() => expect(page.querySelector('.rmWave[data-wave="1"] [data-act="roadmap:build-w2"]')).toBeTruthy())
  expect(page.querySelector('.rmNodeBtn.n0.done [data-act], [data-act="roadmap:build"].done')).toBeTruthy()
  expect(page.querySelector('[data-act="growSeekerTree"]')).toBeNull() // the new step is not done yet
  await user.click(page.querySelector('[data-act="openRoutesChat"]')!)
  expect(page.textContent).toContain('Nice work finishing')
  await user.click(page.querySelector('[data-act="backToChats"]')!)
  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  expect(page.querySelector('header .bar button')).toBeNull()
  expect(page.querySelector('nav [data-act="profile"]')).toBeTruthy()
  // Mentees never see the exclusive 6-seat senior peers table
  expect(page.textContent).not.toContain('Peers-only table')
})

test('mentor mode opens post-call invitation and joins into Mentor Space with mentee journal updates and same-level peers', async () => {
  const mentorWithJournal: Circle = {
    ...mentorCircle,
    journal: {
      callId: 'call-1',
      entries: [{ id: 'e1', title: 'First workflow working', note: 'Built the Python script you suggested and tried it on a real dataset.', at: Date.now() }],
    },
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/api/mentor/community-bootstrap')) {
      return new Response(JSON.stringify({ status: 'ready', role: 'mentor', circle: mentorWithJournal, source: 'claude' }), { status: 200 })
    }
    return new Response(JSON.stringify({ id: null }), { status: 200 })
  }))

  const user = userEvent.setup()
  const page = await visit('?mentor=mtok')

  // Post-call mentor invitation explains both value props cleanly
  await waitFor(() => expect(page.textContent).toContain('Want to join Routes?'))
  expect(page.textContent).toContain('Call with Javier ended')
  expect(page.textContent).toContain('See Javier’s next steps')
  expect(page.textContent).toContain('Network with peers at your level')
  expect(page.textContent).not.toContain('María')
  expect(page.textContent).not.toContain('Paquita')

  // Joining opens the Mentor Network neural tree with mentee node + senior peers
  await user.click(screen.getByText('Join Routes'))
  expect(page.querySelector('.rmTitle h1')?.textContent).toBe('Your network')
  expect(page.querySelectorAll('.rmBranch')).toHaveLength(4)
  expect(page.textContent).toContain('Call with Javier')
  expect(page.textContent).toContain('Javier’s progress')
  expect(page.textContent).toContain('Diego Serrano')
  expect(page.textContent).toContain('Carmen Morales')

  // Tapping the mentee node shows Javier's real shared journal entry
  await user.click(page.querySelector('[data-act="mentorNode:mentee"]')!)
  expect(page.textContent).toContain('First workflow working')
  await user.click(page.querySelector('dialog [data-act="close"]')!)

  // Pausing helping locks peer networking on the tree & Community (give-to-get reciprocity)
  await user.click(page.querySelector('[data-act="pause"]')!)
  expect(page.textContent).toContain('Helping · Paused')
  expect(page.textContent).toContain('Resume helping to connect')
  await user.click(page.querySelector('[data-act="mentorNode:locked"]')!)
  expect(page.querySelector('#sheetTitle')?.textContent).toBe('Peer networking is paused')
  await user.click(page.querySelector('dialog [data-act="pause"]')!)
  expect(page.textContent).toContain('Helping · On')

  // Tapping the senior growth node opens Level up & allows marking as read + growing next branches
  await user.click(page.querySelector('[data-act="mentorNode:growth"]')!)
  expect(page.querySelector('#sheetTitle')?.textContent).toBe('Level up')
  await user.click(page.querySelector('[data-act="toggleMentorGrowth"]')!)
  expect(page.querySelector('[data-act="growMentorTree"]')).toBeTruthy()

  // Connect with Diego on the Network tree with a custom edited intro -> Routes chat immediately knows and suggests Carmen instead
  await user.click(page.querySelector('[data-act="match:1"]')!)
  const introBox = screen.getByLabelText('Intro message to Diego') as HTMLTextAreaElement
  await user.clear(introBox)
  await user.type(introBox, 'Hey Diego, coffee in Madrid next week?')
  await user.click(page.querySelector('dialog [data-act="connect"]')!)
  expect(page.textContent).toContain('Hey Diego, coffee in Madrid next week?')
  await user.click(page.querySelector('dialog [data-act="close"]')!)

  // Chats tab uses the same WhatsApp-style hub with Routes + Mentee + newly connected peer
  await user.click(page.querySelector('nav [data-act="page:Messages"]')!)
  expect(page.textContent).toContain('Chats')
  expect(page.textContent).toContain('Routes')
  expect(page.textContent).toContain('Javier')
  expect(page.textContent).toContain('Mentee')
  expect(page.textContent).toContain('Draft:')
  expect(page.textContent).toContain('Diego Serrano')

  // Open Routes Chat: acknowledges Diego connection and suggests Carmen instead (never "Meet Diego")
  await user.click(page.querySelector('[data-act="openChat:routes"]')!)
  expect(page.textContent).toContain('Saw you already connected with Diego')
  expect(page.textContent).toContain('Meet Carmen')
  expect(page.textContent).not.toContain('Meet Diego')
  await user.click(page.querySelector('[data-act="backToChats"]')!)

  // Community tab puts the mentor in answering role (never "I'm curious too") and shows the 6-seat Senior Table
  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  expect(page.textContent).toContain('Answer 3 people')
  expect(page.textContent).not.toContain('I’m curious too')
  expect(page.textContent).toContain('Peers-only table')
  expect(page.textContent).toContain('4 of 6 seated')
  await user.click(page.querySelector('[data-act="toggleTableSeat"]')!)
  expect(page.textContent).toContain('5 of 6 seated')

  // You tab opens My profile without private call notes and with "People I've helped" (no milestone flags)
  await user.click(page.querySelector('nav [data-act="profile"]')!)
  expect(page.querySelector('#sheetTitle')?.textContent).toBe('My profile')
  expect(page.textContent).not.toContain('My private call notes')
  expect(page.textContent).toContain('People I’ve helped')
  await user.click(page.querySelector('[data-act="activity"]')!)
  expect(page.querySelector('#sheetTitle')?.textContent).toBe('People I’ve helped')
  expect(page.textContent).not.toContain('Share a milestone')
})

test('standalone entry without prior interview never falls back to María or Paquita', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-empty', account: { seekerId: 'demo-empty' } }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/community/bootstrap')) {
      return new Response(JSON.stringify({ status: 'needs_context', recentSessions: [] }), { status: 200 })
    }
    return new Response('{}', { status: 200 })
  }))

  const page = await visit('')
  await waitFor(() => expect(page.textContent).toContain('No call yet'))
  expect(page.textContent).not.toContain('I’m changing career (Seeker)')
  expect(page.textContent).not.toContain('I’m a mentor')
  expect(page.textContent).not.toContain('María')
  expect(page.textContent).not.toContain('Paquita')
})

test('opens the latest local call without a chooser or replacing the signed-in account', async () => {
  const account = JSON.stringify({ token: 'original' })
  localStorage.setItem('caminos.auth', account)
  const selected: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/use-session')) {
      selected.push(JSON.parse(String(init?.body)).targetId)
      return Response.json({ token: 'local-call' })
    }
    if (new Headers(init?.headers).get('Authorization') === 'Bearer local-call') {
      return Response.json({ status: 'ready', circle: seekerCircle, roadmap: seekerRoadmap, source: 'claude' })
    }
    return Response.json({ status: 'needs_context', recentSessions: [
      { id: 'interview', hasCall: false }, { id: 'latest', hasCall: true }, { id: 'older', hasCall: true },
    ] })
  }))
  const page = await visit('')
  await waitFor(() => expect(page.textContent).toContain('Call with Elena'))
  expect(selected).toEqual(['latest'])
  expect(page.textContent).not.toContain('Opening Routes chat')
  expect(localStorage.getItem('caminos.auth')).toBe(account)
})

test('Routes delivers one suggestion per local day without catching up missed days', async () => {
  const { Phone } = await import('./phone')
  const { checkDaily, markRead } = await import('./daily')
  const phone = (callId = 'elena') => new Phone(false, 'worker', seekerCircle, 'seeker', { ...seekerRoadmap, callId })
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date(2026, 11, 13, 10))
    const first = phone()
    await Promise.all([checkDaily(first), checkDaily(first)])
    expect(first.proactiveMessages).toHaveLength(1)
    expect(first.proactiveMessages[0].resource).toBeUndefined()
    markRead(first)
    const p = phone()
    await checkDaily(p)
    expect(p.routesUnread).toBe(false)
    expect(p.proactiveMessages).toHaveLength(1)
    vi.setSystemTime(new Date(2026, 11, 19, 9))
    await checkDaily(p)
    expect(p.proactiveMessages).toHaveLength(2)
    expect(p.proactiveMessages[1].resource?.kind).toBe('article')
    expect(p.routesUnread).toBe(true)
    vi.setSystemTime(new Date(2026, 11, 20, 9))
    p.state.contacts = { 1: [] }
    p.state.skippedMatches = [2]
    await checkDaily(p)
    expect(p.proactiveMessages[2].action?.link).toMatch(/^match:[34568]$/)
    vi.setSystemTime(new Date(2026, 11, 21, 9))
    await checkDaily(p)
    expect(p.proactiveMessages[3].text).toBe('Pick one repetitive task')
    const other = phone('another-call')
    await checkDaily(other)
    expect(other.proactiveMessages).toHaveLength(1)
  } finally {
    vi.useRealTimers()
  }
})

test('asking for another article excludes the first link even after reopening Routes', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok' }))
  const seen: string[][] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/skill')) {
      const body = JSON.parse(String(init?.body))
      seen.push(JSON.parse(body.context).readArticles)
      const n = seen.length
      return Response.json({mode:'claude', reply:'Define one acceptance test.', resource:{
        kind:'article', title:'Reading '+n, url:'https://example.com/'+n, source:'example.com', why:'Test',
      }})
    }
    return Response.json({status:'ready', role:'seeker', circle:seekerCircle, roadmap:{...seekerRoadmap,callId:'fde'}})
  }))
  const user = userEvent.setup()
  const page = await visit('?chat')
  await waitFor(() => expect(page.querySelector('[data-act="toggleSkills"]')).toBeTruthy())
  const tap = (act:string) => user.click(page.querySelector('[data-act="'+act+'"]')!)
  await tap('toggleSkills')
  await tap('skill:radar')
  await screen.findByText('Reading 1')
  await tap('anotherArticle')
  await screen.findByText('Reading 2')
  expect(seen).toEqual([[], ['https://example.com/1']])
  expect(JSON.parse(localStorage.getItem('routes.daily.v1.fde.articles')!)).toEqual(['https://example.com/1','https://example.com/2'])
})

test('the seeker writes a free-form journal entry, retries safely and sees the history', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({token:'test'}))
  const requests: {id:string; title:string; note:string; callId:string}[] = []
  vi.stubGlobal('fetch', vi.fn(async (input:RequestInfo | URL, init?:RequestInit) => {
    if (String(input).endsWith('/journal')) {
      const body = JSON.parse(String(init?.body))
      requests.push(body)
      if (requests.length === 1) return new Response(null, {status:503})
      return Response.json({entry:{...body,at:Date.now()}})
    }
    return Response.json({status:'ready',role:'seeker',roadmap:seekerRoadmap,
      circle:{...seekerCircle,journal:{callId:'demo-call',entries:[]}}})
  }))
  const user = userEvent.setup()
  const page = await visit('')
  await waitFor(()=>expect(page.querySelector('nav [data-act="profile"]')).toBeTruthy())
  const tap = (act:string)=>user.click(page.querySelector('[data-act="'+act+'"]')!)
  await tap('profile')
  expect(page.textContent).not.toMatch(/private call notes|My impact/i)
  await user.click(screen.getByText('My journal'))
  const send = screen.getByText('Send to Elena') as HTMLButtonElement
  expect(send.disabled).toBe(true)
  expect(page.querySelector('select')).toBeNull()
  await user.type(screen.getByLabelText('Your update'),'I tested the idea. Thank you!')
  expect(requests).toHaveLength(0)
  await user.click(send)
  expect(await screen.findByRole('alert')).toBeTruthy()
  await user.click(send)
  await screen.findByText('Shared with Elena')
  expect(requests[0]).toMatchObject({title:'',note:'I tested the idea. Thank you!',callId:'demo-call'})
  expect(requests[1]).toEqual(requests[0])
  await tap('back')
  await user.click(screen.getByText('My journal'))
  expect(screen.getByText('I tested the idea. Thank you!')).toBeTruthy()
})

test('renders Student and Alumni campus modes on the same Routes UI', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString()
    if (url.includes('/api/community/sync')) return Response.json({ entries: [], messages: [] })
    return Response.json({ status: 'ready' })
  }))
  const user = userEvent.setup()

  // Student mode (?student): Roadmap -> Chats (Lucía) -> Community (no 6-seat alumni table)
  const studentPage = await visit('?student')
  await waitFor(() => expect(studentPage.querySelector('nav [data-act="page:Messages"]')).toBeTruthy())
  expect(studentPage.textContent).toMatch(/Lucía/i)
  await user.click(studentPage.querySelector('nav [data-act="page:Messages"]')!)
  await waitFor(() => expect(studentPage.textContent).toMatch(/Lucía Martín/))
  await user.click(studentPage.querySelector('nav [data-act="page:Home"]')!)
  await waitFor(() => expect(studentPage.textContent).toMatch(/Comillas/i))
  expect(studentPage.querySelector('.seniorTableCard')).toBeNull()

  // Alumni mode (?alumni): Post-call invite -> Network tree -> Chats (Álex) -> Community with 6-seat table
  const alumniPage = await visit('?alumni')
  await waitFor(() => expect(alumniPage.querySelector('[data-act="joinAfterCall"]')).toBeTruthy())
  expect(alumniPage.textContent).toMatch(/See Álex’s next steps/i)
  await user.click(alumniPage.querySelector('[data-act="joinAfterCall"]')!)
  await waitFor(() => expect(alumniPage.querySelector('nav [data-act="page:Messages"]')).toBeTruthy())
  await user.click(alumniPage.querySelector('nav [data-act="page:Messages"]')!)
  await waitFor(() => expect(alumniPage.textContent).toMatch(/Álex/))
  expect(alumniPage.textContent).toMatch(/Student/)
  await user.click(alumniPage.querySelector('nav [data-act="page:Home"]')!)
  await waitFor(() => expect(alumniPage.querySelector('.seniorTableCard')).toBeTruthy())
  expect(alumniPage.textContent).not.toMatch(/I’m curious too/i)
})

test('manual setup screen is reachable from No call yet and ?setup', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-empty', account: { seekerId: 'demo-empty' } }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/community/bootstrap')) {
      return Response.json({ status: 'needs_context', recentSessions: [] })
    }
    return Response.json({})
  }))

  const user = userEvent.setup()
  const page = await visit('')
  await waitFor(() => expect(page.textContent).toContain('No call yet'))
  await user.click(page.querySelector('[data-act="openSetup"]')!)
  expect(page.textContent).toContain('Your community, built from your call')
  expect(page.querySelector('[data-act="openManualSeeker"]')).toBeTruthy()
  expect(page.querySelector('[data-act="enterAsMentor"]')).toBeTruthy()
})

test('opening an alum member profile never crashes when their question slot is missing', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-seeker', account: { seekerId: 'demo-1' } }))
  const partialCircle: Circle = {
    ...seekerCircle,
    // Member 5 (Tomás, alum=true) has no entry in questions
    questions: [['How did you frame aerospace work for AI teams?', 1, 'This week']],
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/community/bootstrap')) {
      return Response.json({ status: 'ready', role: 'seeker', circle: partialCircle, roadmap: seekerRoadmap, source: 'claude' })
    }
    return Response.json({ id: null })
  }))

  const user = userEvent.setup()
  const page = await visit('')
  await waitFor(() => expect(page.querySelector('nav [data-act="page:Home"]')).toBeTruthy())
  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  await user.click(page.querySelector('[data-act="page:People"]')!)
  await user.click(page.querySelector('[data-act="person:5"]')!)
  expect(page.querySelector('#sheetTitle')?.textContent).toBe('Meet a member')
  expect(page.textContent).toContain('Tomás Navarro')
})

test('external mentor with ?mentor token authenticates chat and skills without demo sign-in', async () => {
  const mentorWithChat: Circle = {
    ...mentorCircle,
    directChat: { callId: 'call-99', messages: [] },
  }
  const seenCalls: { url: string; auth: string | null; body: Record<string, unknown> }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    seenCalls.push({ url, auth: new Headers(init?.headers).get('Authorization'), body })
    if (url.endsWith('/api/auth/demo')) return new Response(null, { status: 401 })
    if (url.endsWith('/api/mentor/community-bootstrap')) {
      return Response.json({ status: 'ready', role: 'mentor', circle: mentorWithChat, source: 'claude', mentorToken: 'signed-mentor-tok' })
    }
    if (url.endsWith('/api/community/chat')) {
      return Response.json({ message: { id: body.id, from: 'mentor', text: body.text, at: Date.now() }, messages: [{ id: body.id, from: 'mentor', text: body.text, at: Date.now() }] })
    }
    if (url.endsWith('/api/community/skill')) {
      return Response.json({ mode: 'claude', reply: 'Here is a quick check-in draft.', skillUsed: 'chat' })
    }
    return Response.json({ id: null })
  }))

  const user = userEvent.setup()
  const page = await visit('?mentor=signed-mentor-tok')
  await waitFor(() => expect(page.querySelector('[data-act="joinAfterCall"]')).toBeTruthy())
  await user.click(page.querySelector('[data-act="joinAfterCall"]')!)
  await user.click(page.querySelector('nav [data-act="page:Messages"]')!)
  await user.click(page.querySelector('[data-act="openChat:mentor"]')!)
  await user.click(screen.getByLabelText('Send to mentee'))
  await waitFor(() => expect(seenCalls.some((c) => c.url.endsWith('/api/community/chat'))).toBe(true))
  const chatCall = seenCalls.find((c) => c.url.endsWith('/api/community/chat'))!
  expect(chatCall.body.t).toBe('signed-mentor-tok')
  expect(chatCall.auth).toBeNull()
  expect(seenCalls.some((c) => c.url.endsWith('/api/auth/demo'))).toBe(false)
})

test('student and alumni campus modes use university ideas/filters and never show nursing badges', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ messages: [], journal: [] })))
  const user = userEvent.setup()

  const studentPage = await visit('?student')
  await waitFor(() => expect(studentPage.querySelector('nav [data-act="page:Home"]')).toBeTruthy())
  await user.click(studentPage.querySelector('nav [data-act="page:Home"]')!)
  await user.click(studentPage.querySelector('[data-act="page:People"]')!)
  expect(studentPage.textContent).toContain('Alumni')
  expect(studentPage.textContent).toContain('Students')
  expect(studentPage.textContent).not.toContain('In the field')

  await user.click(studentPage.querySelector('nav [data-act="page:Home"]')!)
  await user.click(studentPage.querySelector('[data-act="page:Q/A"]')!)
  await user.click(screen.getByText('Ideas to ask'))
  expect(studentPage.textContent).toContain('FDE')
  expect(studentPage.textContent).not.toMatch(/nursing|clinical research|shift handover|trial coordinator/i)

  const alumniPage = await visit('?alumni')
  await waitFor(() => expect(alumniPage.querySelector('[data-act="joinAfterCall"]')).toBeTruthy())
  await user.click(alumniPage.querySelector('[data-act="joinAfterCall"]')!)
  await user.click(alumniPage.querySelector('nav [data-act="profile"]')!)
  await user.click(alumniPage.querySelector('dialog [data-act="path"]')!)
  expect(alumniPage.textContent).not.toContain('Also from nursing')
  await user.click(alumniPage.querySelector('dialog [data-act="close"]')!)

  await user.click(alumniPage.querySelector('nav [data-act="profile"]')!)
  await user.click(alumniPage.querySelector('dialog [data-act="activity"]')!)
  expect(alumniPage.textContent).toContain('Student')
  expect(alumniPage.textContent).not.toContain('Mentee')
})

test('mentor Not now keeps real synced chat/journal, pause blocks answer contact, and Routes drafts survive after first message', async () => {
  const mentorWithHistory: Circle = {
    ...mentorCircle,
    journal: { callId: 'call-77', entries: [{ id: 'j1', title: 'Tried workflow', note: 'Worked cleanly!', at: Date.now() }] },
    directChat: { callId: 'call-77', messages: [{ id: 'm1', from: 'mentor', text: 'Earlier message', at: Date.now() - 60000 }] },
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/api/mentor/community-bootstrap')) {
      return Response.json({ status: 'ready', role: 'mentor', circle: mentorWithHistory, source: 'claude', mentorToken: 'mtok-77' })
    }
    if (url.endsWith('/api/community/skill')) {
      return Response.json({
        mode: 'claude',
        reply: 'Here is a warm check-in draft.',
        skillUsed: 'chat',
        action: { type: 'message_partner', id: 7, draft: 'Hey Javier, how did the workflow test go?' },
      })
    }
    return Response.json({ messages: mentorWithHistory.directChat!.messages, journal: mentorWithHistory.journal!.entries })
  }))

  const user = userEvent.setup()
  const page = await visit('?mentor=mtok-77')
  await waitFor(() => expect(page.querySelector('[data-act="laterAfterCall"]')).toBeTruthy())

  // Not now opens modern MentorPrivateSpace (not legacy debrief/follow-up) and real synced chat
  await user.click(page.querySelector('[data-act="laterAfterCall"]')!)
  expect(page.textContent).toContain('Tried workflow')
  expect(page.textContent).not.toContain('How did it go?')
  await user.click(page.querySelector('[data-act="openMenteeChatPrivate"]')!)
  expect(page.textContent).toContain('Earlier message')
  await user.click(page.querySelector('[data-act="backToChats"]')!)
  await user.click(page.querySelector('[data-act="showInvitation"]')!)
  await user.click(page.querySelector('[data-act="joinAfterCall"]')!)

  // Pause blocks contacting peers even from Q/A -> Answered by members
  await user.click(page.querySelector('.msGuardrail [data-act="pause"]')!)
  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  await user.click(page.querySelector('[data-act="answer:0"]')!)
  expect(page.querySelector('dialog [data-act="ask:1"]')).toBeNull()
  expect(page.querySelector('dialog [data-act="mentorNode:locked"]')).toBeTruthy()
  await user.click(page.querySelector('dialog [data-act="close"]')!)

  // Routes Chat action draft survives even though mentor already sent an earlier message
  await user.click(page.querySelector('nav [data-act="page:Messages"]')!)
  await user.click(page.querySelector('[data-act="openChat:routes"]')!)
  await user.click(screen.getByText('Draft mentee check-in'))
  await waitFor(() => expect(page.querySelector('[data-act="thread"]')).toBeTruthy())
  await user.click(page.querySelector('[data-act="thread"]')!)
  const composer = page.querySelector('textarea') as HTMLTextAreaElement
  expect(composer.value).toBe('Hey Javier, how did the workflow test go?')
})

test('persists community state across reload, supports PeerChat Enter, Saved back link, custom communityPeerId, and clean groupedQuestions', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-p', account: { seekerId: 'demo-p' } }))
  const customRoadmap: CareerRoadmap = {
    ...seekerRoadmap,
    callId: 'persist-call-1',
    nodes: seekerRoadmap.nodes.map((n) => n.kind === 'community' ? { ...n, communityPeerId: 4 } : n),
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/community/bootstrap')) {
      return Response.json({ status: 'ready', role: 'seeker', circle: seekerCircle, roadmap: customRoadmap, source: 'claude' })
    }
    return Response.json({ id: null })
  }))

  const user = userEvent.setup()
  const page = await visit('')
  await waitFor(() => expect(page.querySelector('[data-act="roadmap:community"]')).toBeTruthy())

  // Roadmap Connect node respects custom communityPeerId (4 = Adrián, not hardcoded 3 = Sofía)
  await user.click(page.querySelector('[data-act="roadmap:community"]')!)
  expect(page.textContent).toContain('Adrián Prieto')
  await user.click(page.querySelector('dialog [data-act="match:4"]')!)
  await user.click(page.querySelector('dialog [data-act="connect"]')!)

  // PeerChat sends when pressing Enter
  const peerInput = screen.getByLabelText('Message connection') as HTMLTextAreaElement
  await user.type(peerInput, 'Sending with Enter{enter}')
  expect(page.textContent).toContain('Sending with Enter')
  await user.click(page.querySelector('dialog [data-act="close"]')!)

  // Mark a roadmap node done and save an answer
  await user.click(page.querySelector('[data-act="roadmap:build"]')!)
  await user.click(page.querySelector('[data-act="toggleNode:build"]')!)
  expect(page.querySelector('.rmChip')?.textContent).toContain('1 of 4 done')

  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  // groupedQuestions shows members asking the shared question (not unrelated featuredQuestions)
  await user.click(page.querySelector('[data-act="groupedQuestions"]')!)
  expect(page.textContent).toContain('Sofía Delgado')
  expect(page.textContent).not.toContain('How do you bridge from aerospace into AI?')
  await user.click(page.querySelector('dialog [data-act="close"]')!)

  // Save an answer -> You -> Saved has a back link and highlights Community tab
  await user.click(page.querySelector('[data-act="answer:0"]')!)
  await user.click(page.querySelector('[data-act="save:0"]')!)
  await user.click(page.querySelector('dialog [data-act="close"]')!)
  await user.click(page.querySelector('nav [data-act="profile"]')!)
  await user.click(page.querySelector('[data-act="page:Saved"]')!)
  expect(page.querySelector('header [data-act="page:Home"]')).toBeTruthy()
  expect(page.querySelector('nav [data-act="page:Home"]')?.getAttribute('aria-current')).toBe('page')

  // Reloading preserves completed roadmap steps and connected peer chat!
  const reloaded = await visit('')
  await waitFor(() => expect(reloaded.querySelector('.rmChip')?.textContent).toContain('1 of 4 done'))
  await user.click(reloaded.querySelector('nav [data-act="page:Messages"]')!)
  expect(reloaded.textContent).toContain('Adrián Prieto')
  expect(reloaded.textContent).toContain('Sending with Enter')
})

test('mentor People sheet links to mentee journal and generic names never fall back to Javier', async () => {
  const { seekerLabels } = await import('./MentorSpace')
  expect(seekerLabels('You')).toEqual({ lower: 'your mentee', title: 'Your mentee' })
  expect(seekerLabels('')).toEqual({ lower: 'your mentee', title: 'Your mentee' })
  expect(seekerLabels('Lucía')).toEqual({ lower: 'Lucía', title: 'Lucía' })

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/mentor/community-bootstrap')) {
      return Response.json({ status: 'ready', role: 'mentor', circle: mentorCircle, source: 'claude', mentorToken: 'mtok-88' })
    }
    return Response.json({ id: null })
  }))
  const user = userEvent.setup()
  const page = await visit('?mentor=mtok-88')
  await waitFor(() => expect(page.querySelector('[data-act="joinAfterCall"]')).toBeTruthy())
  await user.click(page.querySelector('[data-act="joinAfterCall"]')!)
  await user.click(page.querySelector('nav [data-act="page:Home"]')!)
  // SeniorTable never uses single-initial "L" fallback
  const seatInitials = [...page.querySelectorAll('.stChair.taken .stSeat')].map((el) => el.textContent?.trim())
  expect(seatInitials.every((init) => (init?.length ?? 0) === 2)).toBe(true)

  // Mentor opening mentee in People gets a direct journal/chat button
  await user.click(page.querySelector('[data-act="page:People"]')!)
  await user.click(page.querySelector('[data-act="person:7"]')!)
  expect(page.querySelector('dialog [data-act="mentorNode:mentee"]')).toBeTruthy()
})
