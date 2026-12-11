// SYNTHETIC placeholder data so the app works before Nova's dataset/API arrive.
// Every person here is invented. Replace this module with a Nova API client on Friday.
// Do NOT paste real Nova profiles into this file: real data stays in /data (git-ignored).

export type Profile = {
  id: string;
  name: string;
  headline: string;
  location: string;
  skills: string[];
  lookingFor: string;
};

export const SAMPLE_PROFILES: Profile[] = [
  { id: "p1", name: "Alex Rivera", headline: "Founder, climate fintech (pre-seed)", location: "Madrid", skills: ["fundraising", "carbon markets", "B2B sales"], lookingFor: "a technical co-founder with ML experience" },
  { id: "p2", name: "Sam Okafor", headline: "Staff ML engineer, recommender systems", location: "London", skills: ["ranking", "embeddings", "Python"], lookingFor: "an early-stage startup with a real data moat" },
  { id: "p3", name: "Lucía Martín", headline: "Partner at a seed VC fund", location: "Barcelona", skills: ["seed investing", "marketplaces", "SaaS metrics"], lookingFor: "AI-native B2B startups in Southern Europe" },
  { id: "p4", name: "Jonas Weber", headline: "Head of Talent, Series B scale-up", location: "Berlin", skills: ["hiring", "employer brand", "people analytics"], lookingFor: "senior engineers open to relocation" },
  { id: "p5", name: "Priya Nair", headline: "Product designer, ex-big tech", location: "Lisbon", skills: ["UX research", "design systems", "prototyping"], lookingFor: "a mission-driven product to lead design for" },
  { id: "p6", name: "Diego Santos", headline: "Sustainability lead, logistics company", location: "Madrid", skills: ["CSRD evidence", "Scope 3", "supplier engagement"], lookingFor: "startups that cut transport emissions" },
];
