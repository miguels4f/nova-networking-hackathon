import { normalize } from "./text";

// Plain-English explanations of the jobs and terms that appear in the routes. Used by the side
// guide when Claude is not available (no key, or the call failed), so the demo always answers
// "what is a BDR?". General knowledge, not data about anyone.
const TERMS: { keys: string[]; text: string }[] = [
  { keys: ["bdr", "business development representative"], text: "BDR (Business Development Representative) is the entry-level sales job at many software companies: it finds companies that could become clients, contacts them by email, LinkedIn or phone and gets the first meeting. It then hands that over to an Account executive, who closes the sale. It is often a way in for people who come from dealing with customers." },
  { keys: ["sdr", "sales development representative"], text: "SDR (Sales Development Representative) is almost the same as a BDR: it qualifies the potential clients who come in or are sought out and books meetings for the team that closes sales. It is an entry-level sales job at tech companies." },
  { keys: ["account executive", "account manager"], text: "An account executive is the person who closes sales: they give the demos, negotiate the price and sign with the client. They usually receive the meetings a BDR or SDR prepares, and part of their pay is variable depending on what they sell." },
  { keys: ["customer success"], text: "Customer success is the person who looks after clients after the sale: they help them get the most out of the product, solve problems and work for them to renew. Dealing with people matters a lot, and there is little pressure to sell from scratch." },
  { keys: ["product owner"], text: "A product owner decides what the development team builds and in what order: they talk to users and the business, write down the needs and set priorities. They do not code, but they work all day with the people who do." },
  { keys: ["product manager"], text: "A product manager is responsible for a digital product: they understand what users need, decide what gets built and measure whether it works. It combines business, technology and dealing with people." },
  { keys: ["kyc", "cumplimiento normativo", "compliance"], text: "KYC (Know Your Customer) is the check of clients' identity and where their money comes from, which the law requires of banks and fintechs to prevent money laundering. KYC or compliance analysts review documents and suspicious transactions." },
  { keys: ["sre", "fiabilidad", "site reliability"], text: "SRE (Site Reliability Engineer) is a software engineer who makes sure systems are always up and running: they automate, monitor and fix outages." },
  { keys: ["platform engineer"], text: "A platform engineer builds the internal tools and infrastructure that other programmers use to release their code safely and quickly." },
  { keys: ["devops"], text: "DevOps is the practice (and the job) of automating how software is tested and released, joining development and operations." },
  { keys: ["headhunter"], text: "A headhunter looks for candidates for specific jobs, usually senior or highly specialised ones, on behalf of a company: they identify profiles, contact them and accompany them through the process." },
  { keys: ["talent acquisition", "recruiter", "seleccion"], text: "Talent acquisition or recruiter is the person who finds, interviews and hires people for a company. Lots of dealing with people, negotiation and organisation; people who come from sales often fit well." },
  { keys: ["consultor sap", "sap"], text: "SAP is the management software that many large companies use for accounting, purchasing, logistics and more. An SAP finance consultant configures it and adapts it to each company; people who come from accounting or finance have an advantage." },
  { keys: ["cto"], text: "CTO (Chief Technology Officer) is the person who runs a company's technology: the engineering team, the architecture and the technical decisions." },
  { keys: ["vp de ingenieria", "director de ingenieria", "engineering manager", "vp of engineering"], text: "An engineering manager or director of engineering leads teams of programmers: they hire, organise the work and help people grow. It is a people-management job inside technology." },
  { keys: ["private equity"], text: "Private equity firms are funds that buy companies (or parts of them), improve them for a few years and sell them. Analysts build financial models and study companies." },
  { keys: ["m&a"], text: "M&A (Mergers and Acquisitions) means the buying and merging of companies. M&A teams analyse, value and negotiate those deals." },
  { keys: ["clinical educator", "formadora clinica", "formador clinico"], text: "A clinical educator trains healthcare professionals in using a product (a medical device, clinical software). It is usually someone from nursing or medicine who moves into a healthcare technology company." },
  { keys: ["factoring"], text: "Factoring is a financial service: a company sells its unpaid invoices to a bank or finance company to get paid earlier. The factoring salesperson sells that service to companies." },
  { keys: ["banquero privado", "banca privada", "private banking", "private banker"], text: "Private banking looks after clients with a lot of wealth: it advises them on investments and offers them tailor-made products. It is very personal, long-term sales work." },
];

export function explainTerm(question: string): string | null {
  const q = ` ${normalize(question)} `;
  const hit = TERMS.find((t) => t.keys.some((k) => q.includes(` ${normalize(k)}`)));
  return hit ? hit.text : null;
}
