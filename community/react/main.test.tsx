// The demo branch builds the single-phone community dynamically from the real person's
// Routes interview, call, feedback and (for mentors) the live Routes mentor interview.
// Never falls back to hardcoded María or Paquita profiles.
import { afterEach, expect, test, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Circle } from './data'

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

test('seeker mode loads personalized profile from interview & call without María or Paquita', async () => {
  localStorage.setItem('caminos.auth', JSON.stringify({ token: 'tok-seeker', account: { seekerId: 'demo-1' } }))
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/api/community/bootstrap')) {
      return new Response(JSON.stringify({ status: 'ready', role: 'seeker', circle: seekerCircle, source: 'claude' }), { status: 200 })
    }
    return new Response(JSON.stringify({ id: null }), { status: 200 })
  }))

  const user = userEvent.setup()
  const page = await visit('')
  await waitFor(() => expect(page.querySelector('dialog[open]')).not.toBeNull())

  const sheet = page.querySelector('dialog[open]')!
  expect(sheet.textContent).toContain('After your call')
  expect(sheet.textContent).toContain('Elena Vargas')
  expect(sheet.textContent).not.toContain('María')
  expect(sheet.textContent).not.toContain('Paquita')

  await user.click(screen.getByText('Continue'))
  expect(page.textContent).toContain('Call with Elena ended')
  expect(page.textContent).toContain('From Aeronautical Engineer to AI')

  await user.click(screen.getByText('Join the Community'))
  expect(page.querySelector('h1')!.textContent).toBe('AI & FDE Careers')
  expect(page.textContent).toContain('Javier · Moving to AI & FDE Careers')
  expect(page.textContent).not.toContain('Paquita')
  expect(page.querySelector('[data-act="switcher"]')).toBeNull()
})

test('mentor mode runs the Routes mentor interview first, then builds the personalized mentor community', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    if (url.endsWith('/api/mentor/community-bootstrap')) {
      if (body.refresh) {
        return new Response(JSON.stringify({ status: 'ready', role: 'mentor', circle: mentorCircle, source: 'claude' }), { status: 200 })
      }
      return new Response(JSON.stringify({
        status: 'needs_mentor_interview',
        role: 'mentor',
        mentorToken: 'mtok',
        mentorName: 'Elena',
        seeker: { startsAs: 'Aeronautical Engineer', goal: 'Forward Deployed Engineer', question: 'How did you switch?' },
        callStatus: 'met',
        interview: [],
        interviewDone: false,
        feedback: [],
        feedbackDone: false,
      }), { status: 200 })
    }
    if (url.endsWith('/api/mentor/room/turn')) {
      if (!body.history?.length) {
        return new Response(JSON.stringify({
          reply: 'Tell me about your own move: where did you start, and where are you now?',
          done: false,
          room: { interview: [{ role: 'agent', text: 'Tell me about your own move: where did you start, and where are you now?' }], interviewDone: false },
        }), { status: 200 })
      }
      return new Response(JSON.stringify({
        reply: 'Thank you, building your profile now.',
        done: true,
        room: { interview: [...body.history, { role: 'agent', text: 'Thank you, building your profile now.' }], interviewDone: true },
      }), { status: 200 })
    }
    return new Response(JSON.stringify({ id: null }), { status: 200 })
  }))

  const user = userEvent.setup()
  const page = await visit('?mentor=mtok')

  await waitFor(() => expect(page.textContent).toContain('Tell me about your own move'))
  expect(page.textContent).toContain('Routes mentor interview')

  await user.type(screen.getByLabelText('Your answer to Routes'), 'I moved from systems engineering into Forward Deployed Engineering in AI.')
  await user.click(screen.getByLabelText('Send'))

  await waitFor(() => expect(page.textContent).toContain('Keep helping engineers reach AI roles'))
  expect(page.textContent).toContain('Call with Javier ended')
  expect(page.textContent).not.toContain('María')
  expect(page.textContent).not.toContain('Paquita')

  await user.click(screen.getByText('Join the Community'))
  expect(page.querySelector('h1')!.textContent).toBe('AI & FDE Careers')
  expect(page.textContent).toContain('Elena · Forward Deployed Engineer')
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
  await waitFor(() => expect(page.textContent).toContain('Your community, built from your call'))
  expect(page.textContent).toContain('I’m changing career (Seeker)')
  expect(page.textContent).toContain('I’m a mentor')
  expect(page.textContent).not.toContain('María')
  expect(page.textContent).not.toContain('Paquita')
})
