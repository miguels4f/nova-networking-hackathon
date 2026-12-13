import type { Circle } from './data'

// Fictional people. Backgrounds reflect transitions in Nova’s synthetic work histories.
const founders = [
  ['Founder at Turno','From operations to founder','Before quitting my operations job I ran a scheduling service by hand. The first customer paid for a second month before we wrote any software.'],
  ['Co-founder at Nido','First customers','I asked five shop owners to show me their last stock order. Two agreed to try a weekly reorder service. I charged for the second week.'],
  ['Founder at Brisa','A paid pilot','I offered one team a two-week pilot with a fixed fee and a clear target. We measured how many hours they saved closing the books.'],
  ['Revenue manager','Practice your customer interview','I’m testing a booking tool after work. Let’s trade customer interview scripts and spot the questions that give away the answer.'],
  ['Marketing lead','Finding a co-founder','I’m looking for someone to build a landing page with me over a weekend before we commit to a partnership.'],
  ['Co-founder at Lumbre','Co-founder fit','We ran a small launch together. When it went wrong, we talked about time, money and how we make decisions. That conversation settled it.'],
  ['Product designer','A first prototype','I’m comparing a clickable prototype with a concierge service for independent retailers.'],
  ['Operations manager','Becoming a founder','I’m exploring a shift planning service for small restaurants while keeping my job. I want evidence someone will pay.'],
  ['Software engineer','Finding a niche','I’ve built three prototypes. This time I want to find someone with a budget before I start coding.'],
]

export function configureFounders(c:Circle) {
  const details: Omit<Circle,'members'> = {
    title:'Founders', job:'Founder', goal:'Startup founder', employer:'Turno',
    route:'Operations → First pilot → Founder', tags:'founder startup entrepreneurship customers product',
    questions:[['How did you find your first customers?',1,'Dec 9'],['What did you charge for a pilot?',2,'Dec 8'],['How did you choose a co-founder?',5,'Dec 7']],
    storyQuote:'Our first product was a spreadsheet and a phone call.',
    timeline:[['Mar 2024 · Operations lead','Tested a scheduling service on weekends'],['Jan 2025 · First pilot','Signed three restaurants'],['Dec 2026 · Founder','Built Turno full time']],
    meetup:'Your first paying customer',place:'Online · Private audio room',event:'Nora will walk through her first paid pilot. Bring one question about pricing.',
    peer:'Also building after work',peerMatch:'Hugo is also testing an idea after work. Compare your first customer interview scripts.',
    question:'What convinced you it was time to leave your job and go full time?',
    reason:'You left operations to build Turno. What evidence did you need before leaving?',
    task:'Run a customer interview with a restaurant owner about their last shift change.',
    context:'María suggested asking a restaurant owner to walk you through the last time someone missed a shift.',
    hint:'Ask what happened last time, how they fixed it and what it cost.',
    placeholder:'The restaurant owner told me…',outcomes:['I interviewed a customer','I launched a pilot','I closed my first sale'],
    receipt:'I spoke to three owners and one wants to pay for a two-week pilot!',
    follow:'Review your pilot offer', sample:'I asked about last Friday’s rota. The owner spent two hours finding cover and wants to try my service next week.',
  }
  Object.assign(c,details)
  founders.forEach(([role,topic,story],i)=>Object.assign(c.members[i],{role,topic,story}))
}

export const founderIdeas = [
  ['Validation','How did you find your first customers?'],
  ['Pricing','When did you start charging for your pilot?'],
  ['Co-founders','How do you test working together before splitting equity?'],
  ['Runway','How much did you save before going full time?'],
  ['Sales','How did you turn a warm introduction into a sale?'],
  ['Product','What did you do manually before writing code?'],
  ['Funding','When did you decide to raise money?'],
  ['Hiring','Which task did you delegate first?'],
]

const names = 'Inés Bruno Clara Mateo Irene Nico Sara Luis Olivia Marcos Aitana Eric Elena Mario Julia Diego Marta Lucas Vera Óscar Alba Juan Emma Dani'.split(' ')
const surnames = 'Arias Blasco Cano Durán Espinosa Franco Guerra Herrero Lara Molina Navarro Ortiz Prieto Rey Soler Torres Vidal Zamora Bravo Casas Delgado Ferrer Gil León'.split(' ')
// Nova search 4353, approximate mix among the first 50 results. These are
// fictional businesses, unrelated to individual search results.
const markets = ['software teams','AI labs','design studios','local shops','consultancies','event venues','independent cafés','hotels']
const backgrounds = ['Operations lead','Revenue manager','Designer','Store manager','Software engineer','Event coordinator','Marketing lead','Recruiter']
const projects = ['a dispatch dashboard','an inventory tracker','a document search tool','a booking assistant','a maintenance planner','a reporting pipeline','a support inbox','a forecasting model']
const founderTopics = [
  ['Customer discovery','I sat with two teams at WORK and watched them handle cancellations. I can share my interview notes.'],
  ['Pilot pricing','I sold a four-week pilot to three WORK. Happy to share the one-page proposal.'],
  ['First sales','My first customers came through suppliers to WORK. I can walk you through the introduction.'],
  ['Bootstrapping','I financed our launch by running weekend workshops for WORK. Ask me about the costs.'],
  ['Testing demand','I want to interview buyers at WORK before I build a demo. Who wants to practice?'],
  ['Building after work','I’m trying to sell a manual scheduling service to WORK while keeping my day job.'],
]
const campusTopics = [
  ['Client demos','I deployed WORK and learned to start demos with the decision the client needs to make.'],
  ['Data quality','I’m using messy data for WORK. How would you test it before a client demo?'],
  ['Technical interviews','I’m preparing a walkthrough of WORK. I’d like feedback on how I explain the trade-offs.'],
  ['Project feedback','I’m building WORK at ICAI and looking for someone to test it before our project review.'],
]
export function expandDirectory(c:Circle) {
  const campus=!!c.school
  const topics=campus?campusTopics:founderTopics
  const start=c.members.length
  for(let i=0;i<(campus?28:48);i++) {
    const first=names[i%24], name=first+' '+surnames[(i*5+Math.floor(i/24)+Number(campus)*3)%24]
    const row=Math.floor(i/8), col=i%8
    const [topic,example]=topics[campus && i>=3 && i<8 ? 3 : row]
    // Search 4354 found only six clearly identified ICAI engineering paths.
    // Keep this a student cohort with six fictional alumni in the base roster.
    const alum=campus?i<3:row<4
    const role=campus?(alum?'FDE at '+['Atlas','Senda','Vela','Norte','Arco','Prisma','Lago','Marea'][col]:['iMAT','Industrial Engineering','Telecommunications','Applied AI'][col%4]+' · ICAI · Year '+(2+i%3))
      :alum?'Founder · '+markets[col]:backgrounds[col]
    c.members.push({id:start+i,name,first,role,alum,school:c.school,currentRole:alum?c.job:undefined,
      topic,story:example.replace('WORK',(campus?projects:markets)[col]),directory:true})
  }
}
