// Fictional members and dates for a self-contained week in December 2026.
const universityMembers = [
  [
    'Lucía Martín',
    'FDE at Palantir',
    'Side projects',
    'I built a tool to plan deliveries for my dad’s shop. In the interview, I showed how his drivers changed my first design. Bring a project where a real person changed your mind.',
  ],
  [
    'Pablo Vega',
    'FDE at OpenAI',
    'Technical interviews',
    'I practiced explaining a messy problem on a whiteboard before opening my laptop. My interviewer cared about which assumption I checked first.',
  ],
  [
    'Inés Vidal',
    'FDE at Stripe',
    'Getting an internship',
    'I asked the team to walk me through their last customer issue. We spent the rest of the interview sketching a fix together.',
  ],
  [
    'Daniel Cruz',
    'iMAT · Year 3',
    'Mock interviews',
    'I’m practicing client interviews on Tuesdays. Want to trade roles and give each other feedback?',
  ],
  [
    'Clara Sol',
    'iMAT · Year 4',
    'Side projects',
    'I’m building a shift planner for a local café and looking for someone to test it.',
  ],
  [
    'Jaime Roig',
    'FDE at Databricks',
    'Moving from data to FDE',
    'I started taking support calls with our data customers. It showed me how much of the job was about asking better questions.',
  ],
  [
    'Sara Rey',
    'iMAT · Year 3',
    'First internship',
    'I’m comparing summer placements. I’d love to compare notes with someone applying to smaller teams.',
  ],
  [
    'Álex Gil',
    'iMAT · Year 3',
    'Project demos',
    'I’m looking for someone to rehearse a five-minute product demo with.',
  ],
  [
    'Julia Costa',
    'iMAT · Year 2',
    'Choosing electives',
    'I’m deciding between databases and design. I’d love to hear what projects people built in both.',
  ],
]
const universityQuestions = [
  ['What should I show in a technical interview?', 1, 'Dec 9'],
  ['How did you get your first internship?', 2, 'Dec 8'],
  ['How can I move from data engineering to FDE?', 5, 'Dec 7'],
]
// Both circles use the same local roles. Only the two demo accounts can be operated.
const seekerId = 7,
  mentorId = 0
function directory(rows) {
  return rows.map(([name, role, topic, story], id) => ({
    name,
    role,
    topic,
    story,
    id,
    first: name.split(' ')[0],
    alum: [0, 1, 2, 5].includes(id),
  }))
}
const university = {
  title: 'FDEs at Comillas',
  hero: 'FDEs at<br>Comillas',
  goal: 'Forward Deployed Engineer',
  job: 'FDE',
  members: directory(universityMembers),
  questions: universityQuestions,
  storyQuote: 'The project that got me hired started as a favor for my dad.',
  timeline: [
    ['Sep 2024 · iMAT, year 3', 'Built a delivery planner'],
    ['Jun 2025 · Summer internship', 'Data engineering at Cabify'],
    ['Dec 2026 · First FDE role', 'Joined Palantir in Madrid'],
  ],
  meetup: 'FDE coffee circle',
  place: 'Comillas ICAI · Madrid · Café',
  event:
    'Bring one project you’re working on. Inés will walk six of us through a client interview, then we’ll try it in pairs.',
  peer: 'Also preparing a project demo',
  question: 'How do I practice a client interview without a real client?',
  reason:
    'You built a delivery planner for your dad’s shop. How did you turn a family favor into your first client interview?',
  task: 'Show your project to one person. What would they change?',
  context:
    'You told Lucía you had a working demo but no clients. She suggested testing it with someone who would actually use it.',
  hint: 'Give them one task. Watch without explaining. Write down where they hesitate.',
  placeholder: 'I showed my demo to…',
  outcomes: ['I tested my demo', 'I changed my project', 'I got an interview'],
  receipt:
    'I used your advice and let my first tester get stuck. That one change got me a second interview!',
  recipient: 'Project feedback · Nov 26',
  follow: 'Review your project demo',
  sample:
    'I showed my route planner to a courier. He needed to change stops mid-route, so I rebuilt the demo around that.',
  peerMatch:
    'You’re both in year three. Daniel can play the client in your demo, then you can try his interview questions.',
}
const careerCircle = {
  title: 'Clinical Research',
  hero: 'Clinical<br>Research',
  goal: 'Clinical Research Associate',
  job: 'CRA',
  members: directory([
    [
      'María León',
      'CRA at ICON',
      'From nursing to research',
      'I had spent eight years on a ward. My first research interview changed when I stopped listing duties and described how I spotted a recording error, checked it and fixed the handover.',
    ],
    [
      'Iván Soto',
      'CRA at IQVIA',
      'First interviews',
      'I took a job description and wrote down a moment from a shift that matched each requirement. For the interview I picked two I could explain in under a minute.',
    ],
    [
      'Nora Díaz',
      'Trial coordinator',
      'Working hours',
      'I asked how many nights the team spent away last month. My first office role had predictable hours, but site visits changed that in my next job.',
    ],
    [
      'Hugo Ramos',
      'Physiotherapist',
      'Evening practice',
      'I’m rewriting my CV after work. Want to trade two lines and see if we understand each other’s experience?',
    ],
    [
      'Eva Flores',
      'Ward nurse',
      'Moving into trials',
      'I’d love to compare entry-level trial roles with someone who also works shifts.',
    ],
    [
      'Jaime Luna',
      'Trial manager',
      'Training choices',
      'I asked two coordinators about entry roles before paying for another degree. Both wanted examples of accurate documentation and teamwork.',
    ],
    [
      'Alba Pérez',
      'Pharmacist',
      'Interview prep',
      'I’m practicing how to explain a difficult handover to a non-clinical interviewer.',
    ],
    [
      'Paquita Ruiz',
      'ICU nurse · 10 years',
      'Clinical research',
      'I’m exploring a first role in clinical research while working shifts.',
    ],
    [
      'Laura Gil',
      'Lab technician',
      'Site visits',
      'I’m trying to understand how much travel comes with monitoring roles.',
    ],
  ]),
  questions: [
    ['How can I explain my hospital experience?', 1, 'Dec 9'],
    ['What changed about your work schedule?', 2, 'Dec 8'],
    ['Did you need another degree?', 5, 'Dec 7'],
  ],
  storyQuote: 'I nearly paid for a master’s. My first step was a conversation on my ward.',
  timeline: [
    ['Mar 2024 · Eight years in nursing', 'Joined a hospital research team'],
    ['Jan 2025 · First role in trials', 'Clinical trial coordinator'],
    ['Dec 2026 · First CRA role', 'Joined ICON in Madrid'],
  ],
  meetup: 'From wards to trials',
  place: 'Online · Private audio room',
  event:
    'Nora will share what changed when she left the ward. Bring a career question. Join with an alias and keep your camera off.',
  peer: 'Also changing roles around shifts',
  question: 'What did you keep on your CV when you left patient care?',
  reason:
    'You went from nursing to trial coordination. Which example from the ward helped you get that first interview?',
  task: 'Turn one moment from a shift into a line for your CV.',
  context:
    'You told María you were worried about starting over. She spotted a research skill in your handovers and suggested showing it on your CV.',
  hint: 'Choose a task, the skill it shows and what changed. Leave out patient, colleague and employer details.',
  placeholder: 'I rewrote my handover experience as…',
  outcomes: ['I rewrote my CV', 'I applied for a role', 'I got an interview'],
  receipt:
    'I replaced my list of ward duties with one handover story. I’ve got my first trial coordinator interview on Friday!',
  recipient: 'CV review · Nov 26',
  follow: 'Review your new CV line',
  sample:
    'I used your advice to show how my handover checklist helped the next team spot missing records. The recruiter asked about it today!',
  peerMatch:
    'Hugo also works shifts. You could exchange a CV line after work without sharing your hospital or full CV.',
}

// Fictional employment records. Only a current role at the matching school opens a circle.
university.school = 'Comillas'
university.employer = 'Palantir'
university.route = 'iMAT → Data intern → FDE'
university.tags = 'ingenieros ingenieria forward deployed engineering iMAT'
const uc3m = {
  school: 'UC3M',
  title: 'Mechanical Engineers at UC3M',
  hero: 'Mechanical<br>Engineers<br>at UC3M',
  goal: 'Mechanical Engineer',
  job: 'Mechanical Engineer',
  employer: 'CAF',
  route: 'Mechanical engineering → CAD intern → CAF',
  tags: 'ingeniero ingenieros ingenieria mecanico mecanicos mecanica mechanical engineering',
  members: directory([
    [
      'Elena Ríos',
      'Mechanical Engineer at CAF',
      'Design reviews',
      'I took a prototype and its first failed drawing to my interview. Explaining the change was the most useful part.',
    ],
    [
      'Marco Sáez',
      'Mechanical Engineer at Airbus',
      'CAD portfolios',
      'I showed two versions of one drawing and explained why the second was easier to assemble.',
    ],
    [
      'Ana Grau',
      'Mechanical Engineer at Talgo',
      'First internships',
      'I brought a photo of a team project and walked the interviewer through the part I owned.',
    ],
    [
      'Leo Gil',
      'Mechanical engineering · Year 3',
      'Design reviews',
      'I’m preparing a design review. Could we practice explaining our choices?',
    ],
    [
      'Marta Vila',
      'Mechanical engineering · Year 4',
      'Prototyping',
      'I am comparing two enclosure designs for a student project.',
    ],
    [
      'Nico Sol',
      'Mechanical Engineer at Siemens',
      'Manufacturing',
      'A placement on the factory floor taught me to ask who assembles a design before I draw it.',
    ],
    [
      'Inés Soto',
      'Mechanical engineering · Year 3',
      'First internship',
      'I’d like to compare placements in rail and manufacturing.',
    ],
    [
      'Diego Vidal',
      'Mechanical engineering · Year 3',
      'CAD portfolios',
      'I’m preparing a portfolio for my first engineering internship.',
    ],
    [
      'Lola Rey',
      'Mechanical engineering · Year 2',
      'Design tools',
      'I’m learning how to document design decisions.',
    ],
  ]),
  questions: [
    ['Which drawings belong in my portfolio?', 1, 'Dec 9'],
    ['What helped you get an internship?', 2, 'Dec 8'],
    ['What did you learn in manufacturing?', 5, 'Dec 7'],
  ],
  storyQuote: 'My first failed drawing got us talking about the design.',
  timeline: [
    ['Sep 2024 · Year 3', 'Built a prototype at UC3M'],
    ['Jun 2025 · Summer', 'CAD internship'],
    ['Dec 2026 · First engineering role', 'Joined CAF'],
  ],
  meetup: 'Design review circle',
  place: 'UC3M · Leganés campus',
  event: 'Bring one drawing. Practice a five-minute design review with Ana.',
  peer: 'Also preparing a design review',
  question: 'How do I present a prototype that failed?',
  reason: 'Your portfolio included a failed prototype. What did you explain first?',
  task: 'Pick one drawing. Explain what you would change and why.',
  context: 'Elena suggested showing how you make decisions during a design review.',
  hint: 'Show the first sketch, the problem and one improvement.',
  placeholder: 'I compared two drawings…',
  outcomes: ['I revised my portfolio', 'I applied for a placement', 'I got an interview'],
  receipt: 'I showed both versions of my drawing and got invited to a second interview!',
  recipient: 'Portfolio review · Nov 26',
  follow: 'Review your CAD portfolio',
  sample: 'I added a sketch showing how the second design takes less time to assemble.',
  peerMatch:
    'Leo is practicing a design review too. Swap drawings and ask each other about one decision.',
}
careerCircle.employer = 'ICON'
careerCircle.route = 'Ward nurse → Coordinator → CRA'
careerCircle.tags = 'nurse nursing healthcare pharma trials cra investigacion clinica salud'
const scenariosData = [university, careerCircle, uc3m]
for (const source of [university, uc3m]) {
  for (const person of source.members) {
    person.school = source.school
    if (person.alum) person.currentRole = person.role.split(' at ')[0]
  }
}
