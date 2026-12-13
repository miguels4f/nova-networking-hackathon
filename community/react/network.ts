import type { Phone } from './phone'

export type Milestone = { id: string; title: string; note: string }
export type Topic = { id: string; title: string; owner: number }
export type Network = {
  skippedMatches?: number[]
  contacts?: Record<number, string[]>
  viewed?: string[]
  // Community posts and deliberate one-to-one updates.
  milestones?: Milestone[]
  cheers?: string[]
  topics?: Topic[]
  answers?: Record<string, string>
  follows?: string[]
}

// Offline demo profiles. The topic and public story are the member's introduction.
// Only public community questions influence the local ranking, never private notes.
export function matchContext(p:Phone) {
  const me = p.members[p.me]
  const helping = p.primaryMentor() || !!p.state.arrival
  const goal = helping ? (p.state.arrival?.story || me.story) : p.circle.task
  const question = p.state.topics?.[0]?.title || ''
  return {role:me.role, goal, question, helping, community:p.circle.title}
}

const cv = /\bcv\b|résumé|resume|curr[ií]cul/i
const themes = [
  cv,
  /pilot|pricing|price/i,
  /co-founder|equity/i,
  /interview|entrevista/i,
  /site visit|travel|viaj|visita/i,
  /degree|training|master|máster|formación/i,
  /nurs|ward|enfermer/i,
  /schedule|shift|turno|horario/i,
  /client|customer|cliente/i,
  /project|demo|proyecto/i,
  /internship|prácticas/i,
  /deploy|data|datos/i,
]

export function matches(p:Phone) {
  const {role,goal,question,helping} = matchContext(p)
  return p.members.filter(m=>p.visibleMember(m.id) && m.id!==p.me && m.id!==p.otherId() && (p.isPersonalizedMentor ? m.alum : (!helping || !m.alum)))
    .map(m=>{
      const bio = [m.role,m.topic,m.story].join(' ')
      // When someone explicitly offers help on the active subject, rank that
      // shortlist first. The model then resolves cases with multiple candidates.
      const direct = (question || !helping) && themes.some(t=>t.test(question || goal) && t.test(bio) && (question || t===cv || t.test(m.topic)))
      let score=0
      for (const theme of themes) {
        if (!theme.test(bio)) continue
        if (theme.test(question)) score+=15
        if (theme.test(goal)) score+=theme===cv ? 9 : 4
        if (theme.test(role)) score+=2
      }
      if (question && m.alum) score+=2
      if (!question && !m.alum) score++
      return {id:m.id,score, direct:!!direct}
    }).sort((a,b)=>b.score-a.score)
}

export function topics(p: Phone) {
  return [...(p.otherAccount().topics ?? []), ...(p.state.topics ?? [])]
}

export function nextId(p: Phone) {
  return p.me + '-' + Date.now().toString(36)
}

export function activity(p: Phone) {
  const other = p.otherAccount()
  const name = p.members[p.otherId()].first
  const items = (other.milestones ?? []).map(m => ({
    id:m.id,title:name + ' · ' + m.title,detail:m.note,route:'wins'
  }))
  for (const m of p.state.milestones ?? []) if (other.cheers?.includes(m.id))
    items.push({id:'cheer-'+m.id,title:name+' celebrated your news',detail:m.title,route:'wins'})
  if (other.thanked && p.state.reply)
    items.push({id:'thanks',title:'Your answer helped someone',detail:p.circle.question,route:'page:Home'})
  if (other.reply && p.state.joined)
    items.push({id:'reply',title:name+' answered your question',detail:p.circle.question,route:'page:Home'})
  for (const t of featured(p)) if (p.state.follows?.includes(t.id) && other.answers?.[t.id])
    items.push({id:'answer-'+t.id,title:name+' answered',detail:t.title,route:t.route})
  for (const t of p.state.topics ?? []) if (other.answers?.[t.id])
    items.push({id:'answer-'+t.id,title:name+' answered',detail:t.title,route:'topic:'+t.id})
  for (const t of other.topics ?? [])
    items.push({id:t.id,title:'A new community question',detail:t.title,route:'topic:'+t.id})
  return items
}

export function unreadActivity(p: Phone) {
  return activity(p).filter(item => !p.state.viewed?.includes(item.id))
}

export function save(p: Phone, message = '') {
  p.sheetOpen = false
  p.persist()
  if (message) p.notify(message)
}

import { founderIdeas } from './founders'
const clinical = [
  'Which entry-level trial roles fit someone coming from nursing?',
  'How did you prepare for your first clinical research interview?',
  'How often do you travel for site visits as a CRA?',
  'How did you negotiate pay when you switched careers?',
]
const campusQuestions = [
  'What makes a student project worth showing to a client?',
  'How did you find your first internship in engineering?',
  'What should I put in a five-minute product demo?',
  'How much of your week do you spend writing code?',
]
export function featured(p:Phone) {
  const list = p.circle.personalized && p.circle.featuredQuestions?.length
    ? p.circle.featuredQuestions
    : p.founders ? founderIdeas.slice(1,5).map(([,q])=>q) : p.career ? clinical : campusQuestions
  return list.map((title,i)=>({title,id:'featured-'+i,route:'featured:'+i}))
}
