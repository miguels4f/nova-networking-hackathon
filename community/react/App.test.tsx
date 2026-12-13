// Run with npm test. The same rules the classic prototype is tested for (community.test.mjs),
// checked on the React phone: what is private, what joining takes and when a call counts.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PhoneApp } from './App'
import { Phone, slots } from './phone'
import { communityContext, resolveAction } from './Routes'

// jsdom has no modal dialogs yet.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}

// A paired phone models the exported file, which has no server, unless the test serves one.
function open(code: number, paired = false, live = !paired) {
  const p = new Phone(paired)
  p.live = live
  p.selected = code
  // These scenarios start at the invitation, after the optional reflection.
  for (const pair of p.worlds) for (const account of Object.values(pair))
    account.reflection = {takeaway:'',rating:'',deferred:true}
  render(<PhoneApp phone={p} />)
  const user = userEvent.setup()
  // The button a person could tap right now: in the open sheet, otherwise on the screen behind it.
  const button = (name: string) =>
    document.querySelector<HTMLElement>(`dialog[open] [data-act="${name}"]`) ??
    document.querySelector<HTMLElement>(`dialog:not([open]) ~ * [data-act="${name}"], main [data-act="${name}"], nav [data-act="${name}"]`)
  return {
    p,
    user,
    button,
    tap: (name: string) => user.click(button(name)!),
    send: () => user.click(document.querySelector<HTMLElement>('dialog[open] form .primary')!),
    does: (change: () => void) => act(change),
    phone: () => document.querySelector('#app')!.textContent!,
  }
}
const world = (p: Phone) => p.sharedWorlds()[p.scenario]

// The Routes server as a phone sees it: a demo session, then whatever the test serves.
function server(routes: Record<string, unknown>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = String(url)
    if (path === '/api/auth/demo') return new Response(JSON.stringify({ token: 'session', account: { seekerId: 'demo-test-00000000' } }))
    return path in routes ? new Response(JSON.stringify(routes[path])) : new Response('{}', { status: 404 })
  })
}
const sent = (request: ReturnType<typeof server>, path: string) =>
  request.mock.calls.filter(([url]) => url === path).map(([, options]) => JSON.parse(String(options?.body)))

beforeEach(() => {
  localStorage.clear()
  // No Routes server answers unless a test serves one.
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

for (const code of [7, 17]) {
  test(`scenario ${code}: both people opt in independently after their call`, async () => {
    const { p, button, tap, does, phone } = open(code)
    expect(phone()).toContain(p.circle.title)
    expect(button('joinAfterCall')?.textContent).toBe('Join the Community')
    await tap('joinAfterCall')
    expect(p.hasCircle()).toBe(true)
    expect(phone()).toContain(p.career ? 'Switching to Clinical Research' : 'Student')
    expect(p.visibleMember(0)).toBe(false)
    does(() => p.act('switch:' + (code - 7)))
    const peers = code === 7 ? 'Comillas FDEs' : 'clinical research professionals'
    if (p.career) {
      expect(button('joinAfterCall')?.textContent).toBe('Join the Community')
      expect(phone()).not.toMatch(/mentor/i)
    } else {
      expect(screen.getByRole('heading', { level: 1 }).textContent)
        .toBe(`Want to keep helping and connect with other ${peers}?`)
      expect(button('joinAfterCall')?.textContent).toBe('Join the Community')
    }
    await tap('laterAfterCall')
    expect(button('thread')).toBeTruthy()
    expect(world(p)[0]).not.toHaveProperty('inviteLater')
    expect(p.hasCircle()).toBe(false)
    await tap('showInvitation')
    await tap('joinAfterCall')
    expect(p.communityRole(p.me)).toBe(p.career ? 'Clinical Research' : 'Alumni')
    expect(phone()).not.toMatch(/\bmentor\b/i)
    expect(p.visibleMember(0)).toBe(true)
    expect(p.shown).toBe('Home')
    expect(p.seeker.inCircle).toBe(true)

    does(() => p.act('switch:' + code))
    does(() => p.openSheet('preview'))
    expect(button('publish')?.textContent).toBe('Share story')
    if (!p.career) expect(phone()).toContain('help others follow your path and connect with other ' + peers)
  })

  test(`scenario ${code}: a previously deferred plan remains editable after declining`, async () => {
    const { p, user, button, tap, send, phone } = open(code)
    p.seeker.deferred = {at:Date.now()}
    await tap('laterAfterCall')
    expect(button('dbStart')).toBeNull()
    expect(document.querySelector('nav')!.children).toHaveLength(0)

    expect(button('dbResume')).toBeTruthy()
    await tap('dbResume')
    await user.type(screen.getByLabelText('Your takeaway'), 'A new <idea>')
    await user.click(screen.getByLabelText('Helpful'))
    await tap('dbClearRating')
    await send()
    const task = document.querySelector<HTMLTextAreaElement>('dialog[open] [name=task]')!
    await user.clear(task)
    await user.type(task, 'My edited <step>')
    await send()
    await tap('dbSave')

    expect(p.seeker.deferred).toBeUndefined()
    expect(p.seeker.debrief).toMatchObject({ task: 'My edited <step>', takeaway: 'A new <idea>', rating: null })
    expect(phone()).toContain('My edited <step>')
    expect(phone()).toContain('Plan saved · Only you can see it')
    expect(p.hasCircle()).toBe(false)
    await tap('step')
    expect(button('person:3')).toBeNull()
    expect(world(p)[7].debrief).toBeUndefined()
  })

  test(`scenario ${code}: practice is optional and joining is a separate choice`, async () => {
    const { p, button, tap, does } = open(code)
    await tap('laterAfterCall')
    expect(button('practicePreview')).toBeNull()
    does(() => p.act('acceptPractice'))
    expect(p.hasCircle()).toBe(false)

    does(() => {
      p.dbDraft()
      p.act('dbSave')
    })
    expect(button('practicePreview')).toBeTruthy()
    await tap('practicePreview')
    // Looking at the circle is not joining it, and one button says yes.
    expect(p.hasCircle()).toBe(false)
    expect(document.querySelectorAll('dialog[open] [data-act=acceptPractice]')).toHaveLength(1)
    await tap('skipPractice')
    expect(p.hasCircle()).toBe(false)
    expect(button('practicePreview')).toBeNull()
    expect(button('thread')).toBeTruthy()
    expect(world(p)[7].skipPractice).toBeUndefined()

    does(() => p.act('switch:' + (code - 7)))
    expect(p.participants(p.homeGroup())).not.toContain(7)
    does(() => p.act('switch:' + code))
    await tap('switcher')
    await tap('profile')
    await tap('practicePreview')
    await tap('acceptPractice')
    expect(p.hasCircle()).toBe(true)
    expect(document.querySelector('nav')!.children).toHaveLength(3)
    does(() => p.act('switch:' + (code - 7)))
    expect(p.participants(p.homeGroup())).toContain(7)
  })

  test(`scenario ${code}: private notes stay on their own phone`, async () => {
    const seeker = open(code, true)
    seeker.does(() => {
      seeker.p.seeker.debrief = { task: 'My task', takeaway: 'SECRET', when: 'This week', rating: 'Helpful' }
      seeker.p.seeker.notes = { main: 'My draft' }
      seeker.p.seeker.progress = { kind: 'progress', milestone: 'Tested', note: 'Shared update', at: 1 }
      seeker.p.render()
    })
    const shared = seeker.p.sharedWorlds()
    expect(shared[seeker.p.scenario][7]).not.toHaveProperty('debrief')
    expect(shared[seeker.p.scenario][7]).not.toHaveProperty('notes')
    cleanup()

    const mentor = open(code - 7, true)
    mentor.does(() => mentor.p.receive({ snapshot: shared, code: code - 7 }))
    await mentor.tap('laterAfterCall')
    expect(mentor.phone()).toContain('Shared update')
    for (const screen of ['impact', 'thread']) {
      await mentor.tap(screen)
      expect(mentor.phone()).not.toMatch(/SECRET|My task|My draft/)
      mentor.does(() => mentor.p.go('Path'))
    }
    // What comes back from the mentor never erases the seeker's own notes.
    seeker.p.receive({ snapshot: mentor.p.sharedWorlds(), code })
    expect(seeker.p.seeker.debrief?.takeaway).toBe('SECRET')
  })
}

test('a second call is booked when both agree and done when both say they met', async () => {
  const { p, button, tap, send, does, phone } = open(7)
  await tap('laterAfterCall')
  does(() => {
    p.seeker.progress = { kind: 'stuck', milestone: 'I ran out of time', note: 'Need help', at: 1 }
    p.act('switch:0')
  })
  await tap('laterAfterCall')
  await tap('impact')
  await tap('offer')
  await send()
  expect(p.callStage()).toBe('held')
  await tap('impact')
  expect(button('attend')).toBeNull()

  does(() => p.act('switch:7'))
  await tap('step')
  await tap('confirmCall')
  expect(phone()).toContain('Second call booked · You both confirmed')
  await tap('step')
  await tap('attend')
  expect(p.callStage()).toBe('booked')

  // Asking for another time starts over: the earlier attendance no longer counts.
  await tap('step')
  await tap('suggestTime')
  await send()
  expect(p.seeker.attended).toBeUndefined()
  expect(p.seeker.proposed).toBe(slots[1])
  does(() => p.act('switch:0'))
  await tap('impact')
  await tap('acceptTime')
  await tap('impact')
  await tap('attend')
  expect(p.callStage()).toBe('booked')
  does(() => p.act('switch:7'))
  await tap('step')
  await tap('attend')
  expect(p.callStage()).toBe('completed')
  expect(p.hasCircle()).toBe(false)
  await tap('step')
  expect(phone()).toContain('You both confirmed you met.')
  expect(button('suggestTime')).toBeNull()
})

test('a paused mentor receives nothing new', async () => {
  const { p, user, tap, send, does, phone } = open(7)
  await tap('laterAfterCall')
  does(() => {
    p.dbDraft()
    p.act('dbSave')
    p.mentor.paused = true
    p.render()
  })
  await tap('step')
  await tap('progress')
  await user.type(document.querySelector<HTMLElement>('dialog[open] [name=note]')!, 'Draft while paused')
  await send()
  expect(p.seeker.progress).toBeUndefined()
  expect(phone()).toContain('paused new messages. Your draft is saved.')
  // The draft is still there when the form opens again.
  await tap('step')
  await tap('progress')
  expect(document.querySelector<HTMLTextAreaElement>('dialog[open] [name=note]')!.value).toBe('Draft while paused')
})

test('the two people can message each other without any circle', async () => {
  const { p, user, tap, does, phone } = open(7)
  await tap('laterAfterCall')
  await tap('thread')
  await user.type(screen.getByLabelText('Message'), 'Thanks for today{Enter}')
  expect(p.seeker.sent?.[0].text).toBe('Thanks for today')
  expect(p.hasCircle()).toBe(false)
  does(() => p.act('switch:0'))
  await tap('laterAfterCall')
  expect(phone()).toContain('Read Álex’s message')
})

for (const code of [10, 17]) {
  test(`job profile ${code} is visible to other members as soon as both join`, async () => {
    const { p, button, tap, phone, does } = open(code)
    expect(button('joinAfterCall')?.textContent).toBe('Join the Community')
    await tap('joinAfterCall')
    expect(p.isMentor()).toBe(false)
    await tap('page:Q/A')
    expect(phone()).toContain(p.circle.question)
    expect(button('reply')).toBeTruthy()
    expect(phone()).not.toMatch(/mentor|your impact|alumni/i)
    expect(p.visibleMember(p.otherId())).toBe(false)
    await tap('page:Home')
    await tap('page:People')
    does(() => p.act('switch:' + (code === 10 ? 17 : 10)))
    await tap('joinAfterCall')
    expect(p.visibleMember(p.otherId())).toBe(true)
    await tap('page:People')
    const other = p.members[p.otherId()]
    expect(phone()).toContain(other.name)
    expect(button('privacy')).toBeNull()
    await tap(other.id === 0 ? 'path' : 'person:7')
    expect(document.querySelector('dialog[open]')?.textContent).toContain(other.name)
    await tap('close')
    expect(phone()).toContain('In the field')
    expect(phone()).not.toMatch(/mentor|alumni/i)
    does(() => p.openSheet('profile'))
    expect(button('privacy')).toBeNull()
    expect(phone()).not.toMatch(/mentor/i)
  })
}

test('Routes stays private to the active profile and opens a member from the offline chat', async () => {
  const { p, user, tap, does, phone } = open(7, true)
  await tap('joinAfterCall')
  await tap('page:Routes')
  await user.click(screen.getByText('Who can I talk to?'))
  expect(phone()).toContain(p.members[1].story)
  await tap('person:1')
  expect(document.querySelector('dialog[open]')?.textContent).toContain(p.members[1].name)
  await tap('close')
  await tap('page:Home')
  await tap('page:Routes')
  expect(phone()).toContain(p.members[1].story)
  expect(JSON.stringify(p.sharedWorlds())).not.toContain(p.members[1].story)
  does(() => p.act('switch:0'))
  await tap('joinAfterCall')
  await tap('page:Routes')
  expect(phone()).not.toContain(p.members[1].story)
})

test('Routes submits one question to the guide without including private call notes', async () => {
  const request = server({ '/api/ask': { answer: 'Here is an example.' } })
  try {
    const { p, user, tap } = open(17)
    p.state.notes = { main: 'Private draft' }
    await tap('joinAfterCall')
    await tap('page:Routes')
    await user.type(screen.getByLabelText('Message the Routes agent'), 'What is a CRA?{Enter}')
    expect(await screen.findByText('Here is an example.')).toBeTruthy()
    const asked = sent(request, '/api/ask')
    expect(asked).toHaveLength(1)
    expect(asked[0].question).toBe('What is a CRA?')
    expect(JSON.stringify(asked)).not.toContain('Private draft')
  } finally {
    request.mockRestore()
  }
})

test('each phone of the paired demo asks the Routes agent and opens the member it proposes', async () => {
  const request = server({ '/api/ask': { mode: 'claude', answer: 'Clara is building a shift planner.', action: { type: 'member', id: 4, draft: '' } } })
  try {
    const { user, tap } = open(7, true, true)
    await tap('joinAfterCall')
    await tap('page:Routes')
    expect(screen.getByText('Career guide')).toBeTruthy()
    await user.type(screen.getByLabelText('Message the Routes agent'), 'Who can test my app?{Enter}')
    expect(await screen.findByText('Clara is building a shift planner.')).toBeTruthy()
    // The agent reads its own greeting, then the question.
    expect(sent(request, '/api/ask')[0].history).toEqual([{ role: 'guide', text: 'Hi Álex! What would help most after your call with Lucía?' }])
    await user.click(screen.getByText('Meet Clara'))
    expect(screen.getByText('Connect with Clara')).toBeTruthy()
  } finally {
    request.mockRestore()
  }
})

test('Routes drafts a message for the call partner and leaves sending to the member', async () => {
  const draft = 'Hi Lucía, I showed my demo to a courier and rebuilt it around his route.'
  const request = server({ '/api/ask': { mode: 'claude', answer: 'Here is a draft to edit.', action: { type: 'message_partner', id: -1, draft } } })
  try {
    const { p, user, tap } = open(7)
    await tap('joinAfterCall')
    await tap('page:Routes')
    await user.type(screen.getByLabelText('Message the Routes agent'), 'Help me write to Lucía{Enter}')
    await user.click(await screen.findByText('Review message to Lucía'))
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe(draft)
    expect(p.state.sent).toBeUndefined()
    expect(world(p)[7].sent).toBeUndefined()
  } finally {
    request.mockRestore()
  }
})

test('Routes words a question for the community and the member decides whether to post it', async () => {
  const draft = 'How do you practice a client demo without a client?'
  const request = server({ '/api/ask': { mode: 'claude', answer: 'Nobody has answered that yet.', action: { type: 'ask_community', id: -1, draft } } })
  try {
    const { p, user, tap } = open(7)
    await tap('joinAfterCall')
    await tap('page:Routes')
    await user.type(screen.getByLabelText('Message the Routes agent'), 'Ask the others for me{Enter}')
    await user.click(await screen.findByText('Ask the community'))
    expect((screen.getByLabelText('What would you like to know?') as HTMLTextAreaElement).value).toBe(draft)
    expect(p.state.topics).toBeUndefined()
  } finally {
    request.mockRestore()
  }
})

test('the recommendation is asked for during the call follow-up, so the community opens on it', async () => {
  const request = server({ '/api/community/recommend': { id: 3 } })
  try {
    const { tap } = open(7)
    await vi.waitFor(() => expect(sent(request, '/api/community/recommend')).toHaveLength(1))
    await act(() => new Promise<void>((done) => setTimeout(done, 0)))
    await tap('joinAfterCall')
    // Daniel is the server's pick. Without it the phone would have shown Clara first.
    expect(screen.getByText('Meet Daniel')).toBeTruthy()
    expect(sent(request, '/api/community/recommend')).toHaveLength(1)
  } finally {
    request.mockRestore()
  }
})

test('a button from the agent must point at something this member can open', () => {
  const p = new Phone()
  p.selected = 7
  p.state.inCircle = true
  expect(resolveAction(p, { type: 'member', id: 4, draft: '' })).toEqual({ link: 'match:4', label: 'Meet Clara' })
  expect(resolveAction(p, { type: 'member', id: 0, draft: '' })).toEqual({ link: 'thread', label: 'Message Lucía', draft: '' })
  expect(resolveAction(p, { type: 'answer', id: 1, draft: '' })).toEqual({ link: 'answer:1', label: 'Read Inés’s answer' })
  expect(resolveAction(p, { type: 'meetup', id: -1, draft: '' })).toEqual({ link: 'event', label: 'See the meetup' })
  // Themself, people outside the circle, answers that do not exist and anything unknown.
  for (const action of [{ type: 'member', id: 7 }, { type: 'member', id: 9 }, { type: 'member', id: 999 }, { type: 'answer', id: 9 },
    { type: 'none', id: -1 }, { type: 'resetDemo' }, 'match:4', null])
    expect(resolveAction(p, action)).toBeUndefined()
  p.mentor.paused = true
  expect(resolveAction(p, { type: 'message_partner', id: -1, draft: 'Hi' })).toBeUndefined()
})

test('the agent is told only what the community can already see', () => {
  const p = new Phone()
  p.selected = 17
  Object.assign(p.state, {
    inCircle: true,
    reflection: { takeaway: 'secret takeaway', rating: 'Helpful', deferred: false },
    debrief: { task: 'secret plan', when: 'This week', takeaway: 'secret note', rating: null },
    notes: { main: 'secret draft' },
    sent: [{ text: 'secret message', at: 1 }],
    contacts: { 3: ['secret chat'] },
    progress: { milestone: 'I rewrote my CV', note: 'secret update', kind: 'progress', at: 1 },
  })
  const context = communityContext(p)
  expect(JSON.stringify(context)).not.toContain('secret')
  // The call partner by first name and public role, and the step that came out of the call.
  expect(context.call).toEqual({ with: 'María', role: 'CRA at ICON', nextStep: p.circle.task, tip: p.circle.hint })
  expect(context.members.map(m => m.first)).not.toContain('María')
  p.mentor.inCircle = true
  expect(communityContext(p).members[0]).toMatchObject({ id: 0, first: 'María' })
})

test('one question connects the two phones, from following to an anonymous thank-you', async () => {
  const { p, user, tap, does, send, phone } = open(7)
  await tap('joinAfterCall')
  expect([...document.querySelectorAll('nav button')].map(b => b.textContent)).toEqual(['Community', 'Routes', 'Messages'])
  await tap('page:Q/A')
  await tap('join')
  does(() => p.act('switch:0'))
  await tap('joinAfterCall')
  await tap('page:Q/A')
  expect(phone()).toContain('Answer 4 people')
  await tap('reply')
  await user.click(screen.getByText('Use a demo example'))
  await send()
  does(() => p.act('switch:7'))
  await tap('page:Q/A')
  expect(phone()).toContain('I asked a friend')
  await tap('thank')
  await tap('page:Routes')
  expect(phone()).toContain('How can I put this into practice?')
  does(() => p.act('switch:0'))
  await tap('page:Q/A')
  expect(phone()).toContain('Someone found your answer helpful')
})

test('Routes recommends a peer without a second intake and keeps DMs private', async () => {
  const {p,tap,user,phone} = open(7,true)
  await tap('joinAfterCall')
  expect(phone()).toContain('Clara Sol')
  expect(phone()).not.toMatch(/Give & get|Edit interests/i)
  await tap('match:4')
  await tap('connect')
  await user.type(screen.getByLabelText('Message connection'),'Test my app?')
  await user.click(screen.getByLabelText('Send to connection'))
  expect(p.state.contacts?.[4]).toEqual(['Test my app?'])
  expect(world(p)[7].contacts).toBeUndefined()
  expect(screen.getByText('Test my app?')).toBeTruthy()
})

test('questions merge only after confirmation, and a distinct question gets its own answer',async()=>{
  const {p,tap,user,does,phone}=open(7,true)
  await tap('joinAfterCall')
  await tap('page:Q/A')
  await tap('composeQuestion')
  await user.click(screen.getByText('Try a similar question'))
  await tap('findQuestion')
  expect(p.state.joined).toBeFalsy()
  await tap('merge')
  expect(p.state.joined).toBe(true)
  expect(p.state.topics).toBeUndefined()
  await tap('composeQuestion')
  await user.type(screen.getByLabelText('What would you like to know?'),'Can I relocate to Lisbon?')
  await tap('findQuestion')
  await tap('postQuestion')
  const id=p.state.topics![0].id
  does(()=>p.act('switch:0'))
  await tap('joinAfterCall')
  await tap('page:Q/A')
  await tap('topic:'+id)
  await user.type(screen.getByLabelText('Your answer'),'Our team is hiring there.')
  await user.click(screen.getByText('Share answer'))
  does(()=>p.act('switch:7'))
  await tap('page:Q/A')
  await tap('topic:'+id)
  expect(phone()).toContain('Our team is hiring there.')
})

test('impact and congratulations cross phones only on explicit actions',async()=>{
  const {p,user,tap,does,phone}=open(10)
  await tap('joinAfterCall')
  does(()=>p.act('switch:17'))
  await tap('joinAfterCall')
  await tap('activity')
  await tap('win')
  await user.click(screen.getByText('Use a demo example'))
  await user.click(screen.getByText('Send privately'))
  does(()=>p.act('switch:10'))
  await tap('activity')
  await tap('wins')
  await tap('celebrate')
  does(()=>p.act('switch:17'))
  expect(phone()).toContain('María celebrated your news')
})

test('dictation is editable and only published on confirmation',async()=>{
  class Speech {
    onresult?: (event:unknown)=>void
    onend?: ()=>void
    start(){this.onresult?.({results:[[{transcript:'Try a mock interview.'}]]});this.onend?.()}
    abort(){}
  }
  vi.stubGlobal('SpeechRecognition', Speech)
  try {
    const {p,tap,user,send}=open(0)
    await tap('joinAfterCall')
    await tap('page:Q/A')
    await tap('groupedQuestions')
    await tap('reply')
    await user.click(screen.getByText('Dictate'))
    expect(p.state.reply).toBeFalsy()
    const field=screen.getByLabelText('Your answer')
    await user.type(field,' Then reflect.')
    await send()
    expect(p.state.reply).toBe('Try a mock interview. Then reflect.')
  } finally {vi.unstubAllGlobals()}
})

test('the iPhone demo stays with Álex from the invitation to the community', async () => {
  const other = new Phone()
  other.selected = 10
  other.persist()
  const p = new Phone(false, 'student')
  render(<PhoneApp phone={p} />)
  await userEvent.setup().click(screen.getByText('Continue'))
  expect(p.selected).toBe(7)
  expect(document.querySelector('[data-act="switcher"]')).toBeNull()
  await userEvent.setup().click(screen.getByText('Join the Community'))
  expect(screen.getByText('Q/A')).toBeTruthy()
  expect(document.querySelector('[data-act="switcher"]')).toBeNull()
  act(() => p.act('switch:10'))
  expect(p.selected).toBe(7)
  expect(new Phone().selected).toBe(10)
  expect(new Phone(false, 'student').hasCircle()).toBe(false)
})

test('Paquita can review a CV example before sending it and follow up privately',async()=>{
  const p = new Phone(false,'worker')
  const user = userEvent.setup()
  render(<PhoneApp phone={p}/>)
  await user.click(screen.getByText('Continue'))
  expect(screen.getByText('From ICU nursing to clinical research')).toBeTruthy()
  expect(document.querySelector('[data-act="switcher"]')).toBeNull()
  await user.click(screen.getByText('Join the Community'))
  await user.click(screen.getByText('Meet Hugo'))
  await user.click(screen.getByText('Connect with Hugo'))
  await user.click(screen.getByText('Try a CV example'))
  expect(p.state.contacts?.[3]).toEqual([])
  await user.click(screen.getByLabelText('Send to connection'))
  expect(screen.getByText(/What changed for the next shift/)).toBeTruthy()
  await user.click(document.querySelector<HTMLElement>('dialog [data-act="close"]')!)
  await user.click(screen.getByText('Update María privately'))
  expect(screen.getByText('Send privately')).toBeTruthy()
  expect(p.selected).toBe(17)
})

test('CV help is editable before submitting and includes only community context',async()=>{
  const request=server({'/api/ask':{mode:'claude',answer:'Start with a checklist.'}})
  try {
    const {p,tap,user}=open(17)
    p.state.notes={main:'Private call note'}
    p.state.sent=[{text:'Private inbox',at:1}]
    await tap('joinAfterCall')
    await user.click(screen.getByText('Draft my CV line with Routes'))
    expect(sent(request,'/api/ask')).toHaveLength(0)
    await user.click(screen.getByLabelText('Send'))
    expect(await screen.findByText('Start with a checklist.')).toBeTruthy()
    const [body]=sent(request,'/api/ask')
    expect(body.community).toContain('ICU nurse')
    // María has not joined: she is the call partner, not a member the agent can recommend.
    expect(JSON.parse(body.community).members.map((m:{first:string})=>m.first)).not.toContain('María')
    expect(JSON.stringify(body)).not.toMatch(/Private call note|Private inbox/)
    await user.click(screen.getByText('Review with Hugo'))
    expect(screen.getByText('Connect with Hugo')).toBeTruthy()
  } finally {request.mockRestore()}
})

test('AI outage clearly identifies the local suggestion',async()=>{
  const request=server({'/api/ask':{mode:'offline'}})
  try {
    const {tap,user}=open(17)
    await tap('joinAfterCall')
    await tap('page:Routes')
    await user.click(screen.getByText('How can I show ICU experience on my CV?'))
    expect(await screen.findByText(/Community example · Try/)).toBeTruthy()
    expect(screen.getByText('Review with Hugo')).toBeTruthy()
  } finally {request.mockRestore()}
})

test('Paquita can find a connection below María without changing her pinned chat', async()=>{
  const p = new Phone(false,'worker')
  const user = userEvent.setup()
  render(<PhoneApp phone={p}/>)
  const tap = (act:string)=>user.click(document.querySelector<HTMLElement>('[data-act="'+act+'"]')!)
  await user.click(screen.getByText('Finish later'))
  await tap('joinAfterCall')
  await tap('page:Messages')
  expect(p.unreadCount()).toBe(1)
  expect(document.querySelector('.pinnedChat')?.textContent).toContain('Helping youMaría León')
  expect(screen.queryByText('Eva Flores')).toBeNull()
  await tap('thread')
  expect(p.unreadCount()).toBe(0)
  await user.type(screen.getByLabelText('Message'),'Thanks María!{Enter}')
  await user.click(screen.getByLabelText('Back to Messages'))
  await user.click(screen.getByText('Find a connection'))
  expect(p.shown).toBe('People')
  await tap('person:3')
  await tap('match:3')
  await tap('connect')
  await tap('close')
  await tap('page:Messages')
  expect(document.querySelectorAll('.pinnedChat')).toHaveLength(1)
  expect(document.querySelector('.pinPreview')?.textContent).toBe('You · Thanks María!')
  expect(screen.queryByText('Hugo Ramos')).toBeNull()
  await user.click(screen.getByText('Find a connection'))
  await tap('person:3')
  await tap('peerChat:3')
  expect(screen.getByLabelText('Message connection')).toBeTruthy()
})

for (const code of [0,7,10,17]) test('private reflection precedes the invitation for profile '+code,async()=>{
  const p = new Phone(true)
  p.selected = code
  const user = userEvent.setup()
  render(<PhoneApp phone={p}/>)
  expect(screen.queryByText('Join the Community')).toBeNull()
  expect(screen.getByText(p.members[p.otherId()].name)).toBeTruthy()
  await user.type(screen.getByLabelText('Your takeaway'),'Personal takeaway')
  await user.click(screen.getByLabelText('Helpful'))
  await user.click(screen.getByText(p.primaryMentor()?'Finish later':'Continue'))
  expect(p.state.reflection).toEqual({takeaway:'Personal takeaway',rating:'Helpful',deferred:p.primaryMentor()})
  expect(JSON.stringify(p.sharedWorlds())).not.toContain('Personal takeaway')
  expect(p.otherAccount().reflection).toBeUndefined()
  expect(p.hasCircle()).toBe(false)
  await user.click(screen.getByText('Join the Community'))
  await user.click(document.querySelector<HTMLElement>('.switcher')!)
  await user.click(screen.getByText(p.primaryMentor()?'Finish my call notes':'My private call notes'))
  expect(screen.getByDisplayValue('Personal takeaway')).toBeTruthy()
})

test('Paquita never sees the old follow-up screen after her call',async()=>{
  const p = new Phone(false,'worker')
  const user = userEvent.setup()
  render(<PhoneApp phone={p}/>)
  const tap = (act:string)=>user.click(document.querySelector<HTMLElement>('[data-act="'+act+'"]')!)
  await user.click(screen.getByText('Continue'))
  await tap('laterAfterCall')
  expect(screen.queryByText(/Capture it|My path|How did it go/)).toBeNull()
  await tap('thread')
  await tap('page:Path')
  await tap('showInvitation')
  await tap('joinAfterCall')
  await user.click(document.querySelector<HTMLElement>('.switcher')!)
  expect(screen.queryByText('Private follow-up')).toBeNull()
  expect(screen.getByText('My private call notes')).toBeTruthy()
  await tap('close')
  await tap('page:Messages')
  await tap('thread')
  await tap('page:Messages')
  expect(screen.getByText('María León')).toBeTruthy()
  act(()=>p.go('Path'))
  expect(p.shown).toBe('Home')
})

test('a late close event from a previous scenario keeps the new reflection open',()=>{
  const p=new Phone(true)
  render(<PhoneApp phone={p}/>)
  const dialog=document.querySelector('dialog[open]')!
  act(()=>p.receive({code:17,snapshot:null}))
  act(()=>{dialog.dispatchEvent(new Event('close'))})
  expect(screen.getByText('María León')).toBeTruthy()
  expect(p.state.reflection).toBeUndefined()
  expect(screen.queryByText('Join the Community')).toBeNull()
})

test('Routes updates the suggestion from the latest public question and respects skipped people',async()=>{
  const {p,tap,does,user}=open(17)
  await tap('joinAfterCall')
  expect(screen.getByText('Meet Hugo')).toBeTruthy()
  does(()=>{p.state.topics=[{title:'How much travel should I expect on site visits?',id:'travel',owner:7}];p.render()})
  expect(screen.getByText('Meet Nora')).toBeTruthy()
  await tap('match:2')
  await user.click(screen.getByText('Show another match'))
  expect(screen.queryByText('Meet Nora')).toBeNull()
})

test('Routes uses the helper’s career experience to find a relevant conversation',async()=>{
  const {tap,phone}=open(10)
  await tap('joinAfterCall')
  expect(phone()).not.toMatch(/Give & get|Edit interests/)
  expect(screen.getByText('Meet Eva')).toBeTruthy()
})

test('Q/A opens editable suggestions and returns to the community questions after posting',async()=>{
  const {p,tap,user,phone}=open(17,true)
  await tap('joinAfterCall')
  expect(phone()).not.toMatch(/Member updates|Ask together/)
  await tap('page:Q/A')
  await user.click(screen.getByText('Ideas to ask'))
  expect(document.querySelectorAll('.qaMenu .networkRow')).toHaveLength(10)
  await tap('composeQuestion:0')
  const field=screen.getByLabelText('What would you like to know?') as HTMLTextAreaElement
  expect(field.value).toContain('nursing background')
  expect(p.state.topics).toBeUndefined()
  await user.type(field,' In Madrid?')
  await tap('findQuestion')
  await tap('postQuestion')
  expect(screen.getByText(/nursing background\? In Madrid/)).toBeTruthy()
  await user.click(screen.getByLabelText('Back to community'))
  expect(p.shown).toBe('Home')
})

test('Community previews two questions and opens each one or the full Q/A list',async()=>{
  const {p,tap,user}=open(17,true)
  await tap('joinAfterCall')
  expect(document.querySelectorAll('.qaSample')).toHaveLength(2)
  expect(screen.getAllByText(p.circle.question)).toHaveLength(1)
  await user.click(screen.getByText('Share an answer'))
  expect(screen.getByLabelText('Your answer')).toBeTruthy()
  await tap('close')
  await tap('join')
  expect(screen.getByText('Following this question')).toBeTruthy()
  await user.click(screen.getByText(p.questions[0][0]))
  expect(screen.getByText('Community answer')).toBeTruthy()
  await tap('close')
  await user.click(screen.getByText('View all 8'))
  expect(screen.getByText(p.questions[2][0])).toBeTruthy()
})

test('featured questions rotate, pause and keep independent interests',async()=>{
  vi.useFakeTimers()
  try {
    const {p,does}=open(17,true)
    does(()=>p.act('joinAfterCall'))
    const card=()=>document.querySelector<HTMLElement>('.questionCarousel')!
    const tick=()=>does(()=>{vi.advanceTimersByTime(8000)})
    const click=(selector:string)=>does(()=>card().querySelector<HTMLButtonElement>(selector)!.click())
    expect(card().textContent).toContain(p.circle.question)
    tick()
    expect(card().textContent).toContain('entry-level trial roles')
    click('.questionActions .primary')
    tick()
    expect(card().textContent).toContain('first clinical research interview')
    expect(card().textContent).not.toContain('Following this question')
    click('[aria-label="Pause questions"]')
    tick()
    expect(card().textContent).toContain('first clinical research interview')
    click('[aria-label="Previous question"]')
    expect(card().textContent).toContain('Following this question')
    expect(p.state.joined).toBeFalsy()
  } finally {vi.useRealTimers()}
})

test('a featured question keeps its answer and alerts its followers',async()=>{
  const {p,tap,user,does}=open(17,true)
  await tap('joinAfterCall')
  await user.click(screen.getByLabelText('Next question'))
  await user.click(screen.getByText('I’m curious too'))
  does(()=>p.act('switch:10'))
  await tap('joinAfterCall')
  await tap('page:Q/A')
  expect(document.querySelector('.qaMenu .questionCarousel + .compactQuestions h2')?.textContent).toBe('Answered by members')
  expect(screen.queryByText('Open question')).toBeNull()
  await user.click(screen.getByLabelText('Next question'))
  await tap('featured:0')
  await user.type(screen.getByLabelText('Your answer'),'Look for trial coordinator roles.')
  await user.click(screen.getByText('Share answer'))
  does(()=>p.act('switch:17'))
  await tap('activity')
  await tap('featured:0')
  expect(screen.getByText('Look for trial coordinator roles.')).toBeTruthy()
})

test('Q/A rotates featured questions and shares follows with the Community carousel',async()=>{
  vi.useFakeTimers()
  try {
    const {p,does}=open(17,true)
    does(()=>p.act('joinAfterCall'))
    does(()=>p.go('Q/A'))
    const card=()=>document.querySelector<HTMLElement>('.questionCarousel')!
    expect(card().textContent).toContain(p.circle.question)
    does(()=>{vi.advanceTimersByTime(8000)})
    expect(card().textContent).toContain('entry-level trial roles')
    does(()=>card().querySelector<HTMLButtonElement>('.questionActions .primary')!.click())
    does(()=>p.go('Home'))
    does(()=>card().querySelector<HTMLButtonElement>('[aria-label="Next question"]')!.click())
    expect(card().textContent).toContain('Following this question')
  } finally {vi.useRealTimers()}
})
