// Builds the unified post-call Routes experience (Living Tree, Chats, Diffused Branch UI,
// Senior/Alumni 6-Seat Table, Reciprocity Lock) for University Student & Alumni modes
// (?student / ?role=student and ?alumni / ?role=alumni).
import { university, type CareerRoadmap, type Circle } from './data'

export function buildCampusCircle(role: 'seeker' | 'mentor'): Circle {
  const base = structuredClone(university)
  return {
    ...base,
    personalized: true,
    roleMode: role,
    callSummary:
      role === 'mentor'
        ? 'You spoke with Álex about building a real user-tested project for FDE interviews.'
        : 'Lucía advised bringing a small working project where a real user changed your first design.',
    headline:
      role === 'mentor'
        ? 'Keep helping Comillas students reach FDE roles'
        : 'From Comillas ICAI to Forward Deployed Engineer',
    inviteReason:
      role === 'mentor'
        ? 'Follow Álex’s next steps and meet fellow Comillas alumni working as FDEs across companies.'
        : 'Meet Comillas alumni already working as FDEs and classmates rehearsing client demos.',
    featuredQuestions: [
      'What makes a student project worth showing in an FDE interview?',
      'How did you land your first internship in technical client work?',
      'What should I put in a five-minute live product demo?',
      'How much of a typical week as an FDE is coding versus meeting clients?',
    ],
    journal: {
      callId: 'campus-comillas-demo',
      entries: [],
    },
    directChat: {
      callId: 'campus-comillas-demo',
      messages: [],
    },
  }
}

export function buildStudentRoadmap(): CareerRoadmap {
  return {
    callId: 'campus-comillas-demo',
    originLabel: 'iMAT · Year 3',
    originSub: 'Comillas ICAI',
    callLabel: 'Call with Lucía',
    destinationLabel: 'Forward Deployed Engineer',
    headline: 'Your route toward Forward Deployed Engineer',
    mentorDraft: 'Hi Lucía! Thanks again for the call — I’m going to test my project with a real user this week and will share what changes.',
    mentorJoined: false,
    mentorInviteUrl: '/community/?alumni',
    source: 'profile',
    nodes: [
      {
        id: 'build',
        kind: 'build',
        label: '5-min user demo',
        phase: 'Build',
        title: 'Test your project with one real user and record what changes',
        summary: 'Lucía’s biggest differentiator in interviews was showing how real user feedback reshaped her first version.',
        whyFromCall: 'Lucía said: “Bring a project where a real person changed your mind.”',
        microSteps: [
          'Ask one friend or local business owner to try your tool without explaining it.',
          'Write down the first mistake they hit and fix it in a 5-minute walkthrough.',
        ],
      },
      {
        id: 'learn',
        kind: 'learn',
        label: 'Whiteboard scoping',
        phase: 'Learn',
        title: 'Practice scoping a messy client problem before coding',
        summary: 'FDE interviewers look for which assumption you verify first rather than jumping straight into code.',
        whyFromCall: 'Comillas alumni at OpenAI and Palantir highlighted structured discovery as the #1 skill.',
        microSteps: [
          'Pick one messy real-world workflow and map inputs, failure modes, and constraints in 10 minutes.',
          'Practice explaining your first clarifying question out loud.',
        ],
      },
      {
        id: 'profile',
        kind: 'profile',
        label: 'Student portfolio',
        phase: 'Position',
        title: 'Reframe your uni project as a deployed client case study',
        summary: 'Lead with the problem solved and what changed after user testing — not just the tech stack.',
        whyFromCall: 'Helps your CV stand out immediately for summer internships and graduate FDE roles.',
        microSteps: [
          'Add a 2-line “Before → After user feedback” bullet to your CV and GitHub README.',
        ],
        profileRewrite: {
          headlineBefore: '3rd-year iMAT Student at Comillas ICAI',
          headlineAfter: 'iMAT Engineering Student · Building user-tested AI & software demos',
          bulletBefore: 'Built a web app for a university course project.',
          bulletAfter: 'Built and user-tested a scheduling tool; redesigned the core flow after observing real user bottlenecks.',
          why: 'Shows client-facing product instinct even before your first full-time role.',
        },
      },
      {
        id: 'community',
        kind: 'community',
        label: 'Rehearse with Daniel',
        phase: 'Connect',
        title: 'Run a 10-minute mock client interview with Daniel Cruz',
        summary: 'Daniel (iMAT · Year 3) is also practicing client interviews and wants to trade roles.',
        whyFromCall: 'Rehearsing with a classmate before real interviews removes nerves fast.',
        microSteps: [
          'Send Daniel a short note to swap 5-minute demos.',
          'Share one takeaway privately in My journal for Lucía.',
        ],
        communityPeerId: 3,
      },
    ],
    proactiveDrops: [
      {
        id: 'campus-drop-1',
        skill: 'briefing',
        skillLabel: 'Routes',
        time: 'Now',
        text: 'I mapped your next steps toward Forward Deployed Engineer after your call with Lucía.',
        action: { label: 'View route', link: 'page:Roadmap' },
      },
    ],
  }
}
