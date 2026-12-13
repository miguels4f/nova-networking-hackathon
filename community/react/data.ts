// Fictional data for the two scenarios. The people and circles come from ../circles.js,
// shared with the classic prototype; the role and sector catalog below is ported from communities.js.
import original from '../circles'
import { configureFounders, expandDirectory } from './founders'

// The person changing career wants to found a company (<html data-founders>, the default build).
// ?clinical swaps in the other career change this app has: an ICU nurse moving into clinical research.
const flags = typeof document === 'undefined' ? undefined : new URLSearchParams(location.search)
export const foundersDemo = !flags || flags.has('founders') || (document.documentElement.hasAttribute('data-founders') && !flags.has('clinical'))
const scenarios = structuredClone(original)

export type Member = {
  id: number
  name: string
  first: string
  role: string
  topic: string
  story: string
  alum: boolean
  school?: string
  currentRole?: string
  directory?: boolean
  initialsAvatar?: boolean
  picture?: string
}
export type RoadmapResource = {
  title: string
  url: string
  source: string
  why: string
  kind: 'article' | 'course'
}

export type ProfileRewrite = {
  headlineBefore: string
  headlineAfter: string
  bulletBefore: string
  bulletAfter: string
  why: string
}

export type RoadmapNode = {
  id: 'build' | 'learn' | 'profile' | 'community'
  kind: 'build' | 'learn' | 'profile' | 'community'
  label: string
  phase: string
  title: string
  summary: string
  whyFromCall: string
  microSteps: string[]
  resource?: RoadmapResource
  profileRewrite?: ProfileRewrite
  communityPeerId?: number
}

export type ProactiveDrop = {
  id: string
  skill: 'briefing' | 'radar' | 'course' | 'profile' | 'community'
  skillLabel: string
  time: string
  text: string
  resource?: RoadmapResource
  profileRewrite?: ProfileRewrite
  action?: { label: string; link: string }
}

export type CareerRoadmap = {
  callId?: string
  originLabel: string
  originSub: string
  callLabel: string
  destinationLabel: string
  headline: string
  mentorDraft?: string
  mentorJoined?: boolean
  mentorInviteUrl?: string
  /** Where the person's introduction stands (intro.tsx): missing in older data means the call already happened. */
  stage?: 'none' | 'pending' | 'accepted' | 'scheduled' | 'met'
  intro?: import('./intro').IntroStage
  introUnread?: boolean
  nodes: RoadmapNode[]
  proactiveDrops: ProactiveDrop[]
  source: 'claude_web' | 'claude' | 'profile'
}

export type JournalEntry = { id: string; title: string; note: string; at: number }
export type DirectMessage = { id: string; from: 'seeker' | 'mentor'; text: string; at: number }

export type Circle = {
  journal?: { callId: string; entries: JournalEntry[] }
  directChat?: { callId: string; messages: DirectMessage[] }
  title: string
  goal: string
  job: string
  school?: string
  employer: string
  route: string
  tags: string
  members: Member[]
  questions: [string, number, string][]
  storyQuote: string
  timeline: [string, string][]
  meetup: string
  place: string
  event: string
  peer: string
  peerMatch: string
  question: string
  reason: string
  task: string
  receipt: string
  context: string
  hint: string
  placeholder: string
  outcomes: string[]
  follow: string
  sample: string
  // Populated when dynamically generated from a real Routes interview, call, feedback or mentor interview.
  personalized?: boolean
  roleMode?: 'seeker' | 'mentor'
  headline?: string
  inviteReason?: string
  callSummary?: string
  featuredQuestions?: string[]
  questionIdeas?: [string, string][]
  routesSuggestions?: { question: string; text: string; link: string; label: string }[]
  practiceCopy?: string
  landedLabel?: string
  mentorHighlights?: {
    path: string
    turningPoints: string[]
    helpsWith: string[]
    adviceStyle: string
    aboutTheChat: string
    seekerReady: string
  }
}
export type Group = {
  id: string
  title: string
  symbol: string
  tags?: string
  why?: string
  task?: string
  meetup?: string
  people?: number[]
  day?: number
  time?: string
  detail?: string
  owner?: number
  sector?: string
  invited?: boolean
}

export const seekerId = 7
export const mentorId = 0
export const [university, careerCircle] = scenarios
export { scenarios }

export function mentorPeers(circle: Circle) {
  if (circle === university) return 'other Comillas FDEs'
  if (circle.job==='Founder') return 'other founders'
  return 'other ' + circle.title.toLowerCase() + ' professionals'
}

const sectorCatalog = [
  ['health', 'Digital Health', 'sparkles', 'healthtech healthcare nursing product hospital software digital salud enfermeria', 'Map a hospital workflow that could work better with software.', 'From care to health tech', 'Clinical product specialist', 'Vera Paz', 'Care platform'],
  ['banking', 'Retail Banking', 'briefcase-business', 'banca finanzas finance bancos banking', 'Compare customer-facing and risk roles in a retail bank.', 'Careers in banking', 'Credit analyst', 'Luis Mar', 'Retail bank'],
  ['energy', 'Renewable Energy', 'flag', 'solar wind energy renewable climate sostenibilidad renovables energia', 'Find one skill from your current job that transfers to a solar project.', 'Working in solar energy', 'Solar project manager', 'Elisa Rojo', 'Solar developer'],
  ['biotech', 'Biotechnology', 'route', 'biotech pharma biologics biotecnologia', 'Compare a lab role with a quality role in biotechnology.', 'From lab to industry', 'Quality specialist', 'Eric Cano', 'Biotech company'],
]
export const roleCatalog = [
  ['mechanical', 'Mechanical Engineers', 'Mechanical Engineer', 'route', 'ingeniero ingenieros mecanico mecanicos ingenieria mecanica mechanical engineering', 'Show how one design change made a part easier to assemble.', 'CAD portfolio reviews'],
  ['ai', 'AI Engineers', 'AI Engineer', 'sparkles', 'ingeniero ingenieros ingenieria de ia inteligencia artificial machine learning', 'Compare a model with a simple baseline. What improved for the user?', 'First AI projects'],
  ['law', 'Lawyers', 'Lawyer', 'briefcase-business', 'abogado abogados derecho legal law abogacia', 'Prepare a two-minute explanation of a case for a non-lawyer.', 'First legal internships'],
]

function addProfessional(source: Circle, name: string, job: string, company: string, topic: string, story: string) {
  const id = source.members.length
  source.members.push({
    id, name, first: name.split(' ')[0], role: job + ' at ' + company, currentRole: job,
    school: source.school, alum: true, topic, story,
  })
  return id
}
// The scenario objects are shared module state, so extend them only once (dev reloads this module).
const extended = university.members.length > 9
if (!extended) {
  addProfessional(university, 'Mónica Leal', 'Mechanical Engineer', 'Talgo', 'Design reviews', 'I showed how I redesigned a bracket after a workshop visit.')
  addProfessional(university, 'Andrés Ramos', 'AI Engineer', 'Cabify', 'Model evaluation', 'I included a failed experiment and the baseline in my portfolio.')
  addProfessional(university, 'Alba Ruiz', 'Lawyer', 'Garrigues', 'Legal internships', 'A short case summary helped me explain my reasoning in the interview.')
}
export const sectors: Group[] = sectorCatalog.map(([id, title, symbol, tags, task, meetup, job, name, company], index) => {
  const expert = extended
    ? careerCircle.members.findIndex((m) => m.name === name)
    : addProfessional(careerCircle, name, job, company, meetup, task)
  return { id, title, symbol, tags, task, meetup, people: [expert, 3, 4], day: 18 + index, time: '17:00', why: job + ' · ' + name, detail: task }
})

if (foundersDemo) {
  configureFounders(careerCircle)
  expandDirectory(careerCircle)
  expandDirectory(university)
}
