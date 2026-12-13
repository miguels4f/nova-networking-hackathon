import { expect, test } from "vitest";
import { addPost, communityFeed, joinCommunity } from "../src/journey";
import { emptyIntake } from "../src/interview";
import { assembleCircle, templateCommunity } from "../src/communityPersonalize";

const member = (id:string) => ({id,profile:emptyIntake(),sessions:[]});
test("only members of the same community see posts and only first names are exposed",()=>{
  const paquita=joinCommunity(member("demo-paquita"),"Clinical Research","Paquita Ruiz");
  const hugo=joinCommunity(member("demo-hugo"),"clinical research","Hugo Ramos");
  const other=joinCommunity(member("demo-other"),"Engineering","Ana");
  const feed=communityFeed([addPost(paquita,"progress","I rewrote my CV"),hugo,addPost(other,"tip","Other circle")],"Clinical Research",hugo.id);
  expect(feed.members).toBe(2);
  expect(feed.posts).toHaveLength(1);
  expect(feed.posts[0]).toMatchObject({author:"Paquita",mine:false,text:"I rewrote my CV"});
  expect(JSON.stringify(feed)).not.toContain("Ruiz");
});
test("requires membership and rejects empty or oversized posts",()=>{
  const p=member("demo-paquita");
  expect(()=>addPost(p,"tip","test")).toThrow();
  for(const text of [" ","a".repeat(601)]) expect(()=>addPost(joinCommunity(p,"Clinical Research","Paquita"),"tip",text)).toThrow();
});
test("assembleCircle assigns distinct experienced-peer author slots even when generated slots collide",()=>{
  const base = templateCommunity({
    role: "seeker",
    seeker: { currentRole: "Engineer", sector: "", education: "", city: "", likes: "", dislikes: "", motivation: "", worries: "", constraints: "", destinationHint: "FDE", question: "How?", insights: [], interviewSummary: "" },
    mentor: { path: ["FDE"] },
    call: { destination: "FDE", question: "How?", reasons: [], feedbackSummary: "", transcriptExcerpt: "" },
  });
  const circle = assembleCircle({
    generated: {
      ...base,
      answeredQuestions: [
        { title: "Q1", authorSlot: 0, date: "This week" },
        { title: "Q2", authorSlot: 0, date: "This week" },
      ],
    },
    role: "seeker",
    seekerName: "Javier",
    mentorName: "Jorge",
  });
  expect(circle.questions).toHaveLength(3);
  expect(circle.questions.map(([, authorId]) => authorId).sort()).toEqual([1, 2, 5]);
});
test("assembleCircle replaces generic peer/mentor roles with domain roles",()=>{
  const base = templateCommunity({
    role: "seeker",
    seeker: { currentRole: "Aero Engineer", sector: "", education: "", city: "", likes: "", dislikes: "", motivation: "", worries: "", constraints: "", destinationHint: "Forward Deployed Engineer", question: "How?", insights: [], interviewSummary: "" },
    mentor: { path: ["Forward Deployed Engineer"] },
    call: { destination: "Forward Deployed Engineer", question: "How?", reasons: [], feedbackSummary: "", transcriptExcerpt: "" },
  });
  const circle = assembleCircle({
    generated: {
      ...base,
      experiencedPeers: base.experiencedPeers.map((p, i) => ({ ...p, role: i === 0 ? "mentor" : "peer" })),
      exploringPeers: base.exploringPeers.map((p) => ({ ...p, role: "peer" })),
    },
    role: "seeker",
    seekerName: "Javier",
    mentorName: "Jorge",
  });
  for (const m of circle.members) {
    if (m.id === 0 || m.id === 7) continue;
    expect(m.role.toLowerCase()).not.toBe("peer");
    expect(m.role.toLowerCase()).not.toBe("mentor");
  }
});

test("the line on top of a person's route is a plain \"From ... to ...\"; anything else is replaced by ours", async () => {
  const { plainHeadline } = await import("../src/roadmap");
  expect(plainHeadline("From aerospace engineer to AI engineer", "Aerospace engineer", "AI engineer")).toBe("From aerospace engineer to AI engineer");
  expect(plainHeadline("Your aerospace rigor, a calm path into AI", "Aerospace engineer", "AI engineer")).toBe("From aerospace engineer to AI engineer");
  expect(plainHeadline("From aerospace precision to client-facing AI building, calmly", "Aerospace engineer", "AI engineer")).toBe("From aerospace engineer to AI engineer");
  expect(plainHeadline("", "", "AI engineer")).toBe("Your route toward AI engineer");
});

test("route labels are sentence case and never cut inside a word", async () => {
  const { sentenceCase, fitWords, plainHeadline } = await import("../src/roadmap");
  expect(sentenceCase("Ship Small Tools")).toBe("Ship small tools");
  expect(sentenceCase("AI Engineer")).toBe("AI engineer");
  expect(sentenceCase("Rewrite your LinkedIn Headline")).toBe("Rewrite your LinkedIn headline");
  expect(sentenceCase("Learn Python And LLM APIs")).toBe("Learn Python and LLM APIs");
  expect(fitWords("What I learned as a forward-deployed engineer", 32)).toBe("What I learned as a");
  expect(fitWords("Talk to peers", 28)).toBe("Talk to peers");
  expect(plainHeadline("From Aerospace Engineer to AI Engineer", "Aerospace engineer", "AI engineer")).toBe("From aerospace engineer to AI engineer");
});
