// Shapes inside the pool. Every source adapter produces ImportRow[]; import.ts writes them to the
// store; everything downstream reads the store.

/** The kit's 15 areas (respuestas.area, historial_laboral.area). caminos compares these exactly. */
export const AREAS = [
  "Salud",
  "Educación",
  "Ciencia e investigación",
  "Agroalimentación",
  "Finanzas y seguros",
  "Tecnología",
  "Derecho y consultoría",
  "Sector público y tercer sector",
  "Marketing y RR. HH.",
  "Cultura, medios y diseño",
  "Hostelería, turismo y ocio",
  "Retail y moda",
  "Construcción e inmobiliaria",
  "Industria y energía",
  "Logística",
] as const;
export type Area = (typeof AREAS)[number];
export const UNCLASSIFIED = "Sin clasificar";

/** Finer sector tags, so moves inside one area (aerospace to motorsport) can be told apart. */
export const SECTORS = [
  "Aeroespacial",
  "Defensa",
  "Automoción",
  "Motorsport",
  "Energía",
  "Industria manufacturera",
  "Telecomunicaciones",
  "Software y producto",
  "Datos e IA",
  "Ciberseguridad",
  "Consultoría estratégica",
  "Consultoría tecnológica",
  "Banca",
  "Seguros",
  "Inversión y capital riesgo",
  "Salud y farma",
  "Investigación",
  "Educación",
  "Sector público",
  "ONG y tercer sector",
  "Derecho",
  "Recursos humanos",
  "Marketing y publicidad",
  "Medios y cultura",
  "Diseño y arquitectura",
  "Construcción e inmobiliario",
  "Retail y moda",
  "Hostelería y turismo",
  "Logística y transporte",
  "Agroalimentación",
  "Otro",
] as const;
export type Sector = (typeof SECTORS)[number];

/** Seniority per stage: the kit's respuestas.seniority scale, lowest first. */
export const SENIORITY = ["Junior", "Intermedio", "Senior", "Mánager", "Director/a", "C-level"] as const;
export type Seniority = (typeof SENIORITY)[number];

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** A seniority from the scale, whatever the case or accents ("manager" -> "Mánager"); undefined if it is not one. */
export const asSeniority = (v: unknown): Seniority | undefined => (typeof v === "string" ? SENIORITY.find((s) => plain(s) === plain(v)) : undefined);

/** Onboarding question 1: help types (kit P22 minus "Mentoría en mi campo", which all 200 ticked). */
export const HELP_TYPES = [
  "Preparar entrevistas",
  "Presentar a gente de mi red",
  "Revisar CV, portfolio o perfil",
  "Dar trabajo o encargos",
  "Invertir o asesorar a startups",
] as const;
export const KIT_UNIVERSAL_HELP = "Mentoría en mi campo";
/** English labels for the stored help types (the values stay as the kit has them). */
export const HELP_LABEL: Record<string, string> = {
  [KIT_UNIVERSAL_HELP]: "Mentoring in my field",
  "Preparar entrevistas": "Interview preparation",
  "Presentar a gente de mi red": "Introductions to people in my network",
  "Revisar CV, portfolio o perfil": "Reviewing a CV, portfolio or profile",
  "Dar trabajo o encargos": "Offering jobs or projects",
  "Invertir o asesorar a startups": "Investing in or advising startups",
};
export const helpLabel = (v: string): string => HELP_LABEL[v] ?? v;

/** Onboarding question 2: calls per month. 0 = paused. */
export const CALLS_PER_MONTH = [0, 1, 2, 3, 5] as const;

/** Onboarding question 3: whom they prefer to help. */
export const AUDIENCES = [
  "same_university",
  "same_degree",
  "same_origin_sector",
  "same_city",
  "same_language",
  "career_changers",
  "students_recent_grads",
  "anyone",
] as const;
export type Audience = (typeof AUDIENCES)[number];

/** Kit P24 buckets: cold messages a month. */
export const INBOUND_BUCKETS = ["Ninguno", "1-5", "6-20", "21-50", "Más de 50"] as const;

export type LegalBasis = "synthetic" | "consent" | "community_agreement" | "legitimate_interest";
export type CommunityKind = "university" | "colegio" | "outplacement" | "company" | "bootcamp" | "nova" | "other";
export type MembershipKind = "alumnus" | "student" | "colegiado" | "participant" | "employee";

export type ImportStage = {
  title: string;
  area?: string; // a kit area when the source has one; otherwise normalize.ts fills it
  sector?: string;
  seniority?: string; // one of SENIORITY when the source says it; otherwise normalize.ts infers it from the title
  company?: string;
  companyKind?: string;
  city?: string;
  from?: string; // YYYY-MM if known
  to?: string | null; // YYYY-MM; null = current
  current?: boolean;
};

export type ImportEducation = { degree: string; university?: string; endYear?: number };

/** One person as one source sees them. Only `source`, `sourceKey` and `legalBasis` are required. */
export type ImportRow = {
  source: string; // 'kit' | 'nova' | 'community:<slug>' | 'mentor'
  sourceKey: string;
  legalBasis: LegalBasis;
  /** Merge onto the person who already has this (source, sourceKey), e.g. a kit id in a mock file. */
  linkTo?: { source: string; sourceKey: string };
  name?: string;
  emails?: string[];
  phones?: string[];
  city?: string;
  country?: string;
  languages?: string[];
  education?: ImportEducation[];
  /** Full trajectory, oldest first, when the source has it. */
  stages?: ImportStage[];
  /** Only the current job, when that is all the source has (typical alumni export). */
  current?: ImportStage;
  membership?: { community: string; kind: MembershipKind; year?: number };
  mentor?: {
    helpTypes?: string[];
    topic?: string;
    callsPerMonth?: number;
    audience?: string[];
    inboundPerMonth?: string;
    confirmed?: boolean; // the mentor confirmed these answers themselves
  };
  raw?: unknown;
};

export type CommunityDef = { id: string; kind: CommunityKind; name: string; provides: "mentors" | "seekers" | "both" };

/** A mapping file in pool/mappings/: how one community export becomes ImportRow[]. */
export type Mapping = {
  community: CommunityDef;
  file: string; // path relative to the repo root, under data/
  format?: "csv" | "json"; // default: by extension
  legalBasis: LegalBasis;
  membershipKind: MembershipKind;
  /** Canonical field -> column name in the export. Only `key` is required. */
  columns: Partial<
    Record<
      | "key"
      | "name"
      | "email"
      | "city"
      | "degree"
      | "university"
      | "year"
      | "currentTitle"
      | "currentCompany"
      | "currentCompanyKind"
      | "currentArea"
      | "currentFrom"
      | "currentSeniority"
      | "topic"
      | "stagesJson"
      | "linkKit",
      string
    >
  >;
  /** Fixed values for every row, e.g. the university name when the export does not repeat it. */
  constants?: { university?: string; city?: string; languages?: string[] };
};

export type Level = "ready" | "B" | "C";

export type MissingField =
  | "education"
  | "current_job"
  | "job_dates"
  | "job_area"
  | "city"
  | "email"
  | "help"
  | "calls_per_month"
  | "audience";

export type Completeness = {
  personId: string;
  level: Level;
  matchable: boolean; // has everything caminos needs
  contactable: boolean; // has an email and is not opted out
  missing: MissingField[];
};

// ---------------------------------------------------------------------------------------------
// Helper types added by the pool modules.

/** What importRows reports. `imported` = new people, `merged` = rows attached to an existing person. */
export type ImportCounts = { imported: number; merged: number; skippedOptedOut: number; conflicts: number; pendingLink: number };

/** A stage as stored in the `stage` table. */
export type StageRow = {
  person_id: string;
  source: string;
  ord: number;
  title: string;
  role_family: string | null;
  area: string | null;
  sector: string | null;
  seniority: string | null;
  company: string | null;
  company_kind: string | null;
  city: string | null;
  from_ym: string | null;
  to_ym: string | null;
  is_current: number;
};

export type Channel = "web_text" | "web_voice" | "phone";
/** A channel the agent can call a mentor on (a booked completion call). */
export type CallChannel = "web_voice" | "phone";
export type RequestStatus = "sent" | "accepted" | "declined" | "expired";
export type OptOutOrigin = "stop_link" | "request" | "complaint" | "manual";

/** Name and contacts of a person: for the UI and the sender only, never for Claude or caminos. */
export type MentorCard = {
  id: string;
  name: string | null;
  emails: string[];
  phones: string[];
  city: string | null;
  communities: string[];
};

/** The card the level C conversation produces; the mentor confirms or edits it. */
export type DraftCard = {
  education: string[];
  stages: { title: string; companyKind: string; city: string; from: string; to: string | null }[];
  city: string;
  helpTypes: string[];
  topic: string;
  callsPerMonth: number | null;
  audience: string[];
};
