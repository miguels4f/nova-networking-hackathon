-- pool store (SQLite via node:sqlite). One store for every mentor source.
-- Lives in data/pool/pool.sqlite (git-ignored). Real people data never leaves data/.

PRAGMA foreign_keys = ON;

-- One row per real-world person, whatever the number of sources.
CREATE TABLE IF NOT EXISTS person (
  id TEXT PRIMARY KEY,                  -- 'p_' + 12 hex chars of sha256(first source || ':' || source_key)
  name TEXT,                            -- full name if a source has it; never sent to Claude
  city TEXT,
  country TEXT,
  languages TEXT,                       -- JSON array, e.g. ["es","en"]
  roles TEXT NOT NULL DEFAULT '["mentor"]', -- JSON array: mentor, seeker
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Where each person came from. A person can have several.
CREATE TABLE IF NOT EXISTS source_record (
  source TEXT NOT NULL,                 -- 'kit' | 'nova' | 'community:<slug>' | 'mentor'
  source_key TEXT NOT NULL,             -- the id inside that source
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  legal_basis TEXT NOT NULL CHECK (legal_basis IN ('synthetic','consent','community_agreement','legitimate_interest')),
  raw TEXT,                             -- the row as received, JSON (local only)
  imported_at TEXT NOT NULL,
  PRIMARY KEY (source, source_key)
);

-- Contacts. (kind, value) is unique: the hard key that merges two records into one person.
CREATE TABLE IF NOT EXISTS contact (
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('email','phone')),
  value TEXT NOT NULL,                  -- email lower-cased and trimmed; phone digits with a leading +
  source TEXT NOT NULL,
  PRIMARY KEY (kind, value)
);

-- Studies, per source (precedence is applied at export).
CREATE TABLE IF NOT EXISTS education (
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  degree_raw TEXT NOT NULL,
  degree TEXT,                          -- canonical name (normalize.ts); NULL until normalised
  field TEXT,                           -- broad field, e.g. 'Ingeniería industrial'
  university TEXT,
  end_year INTEGER,
  PRIMARY KEY (person_id, source, degree_raw)
);

-- Jobs, per source, oldest first.
CREATE TABLE IF NOT EXISTS stage (
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  ord INTEGER NOT NULL,                 -- 1 = oldest
  title TEXT NOT NULL,                  -- as the source wrote it
  role_family TEXT,                     -- canonical role (normalize.ts)
  area TEXT,                            -- one of the kit's 15 areas: caminos compares this
  sector TEXT,                          -- finer tag from SECTORS (normalize.ts)
  seniority TEXT,                       -- one of SENIORITY; source value (kit: current job only) or inferred from the title
  company TEXT,                         -- company name if the source has it; never sent to Claude
  company_kind TEXT,                    -- what the company is
  city TEXT,
  from_ym TEXT,                         -- 'YYYY-MM', NULL when the source does not say
  to_ym TEXT,                           -- 'YYYY-MM', NULL when current or unknown (see is_current)
  is_current INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (person_id, source, ord)
);

CREATE TABLE IF NOT EXISTS community (
  id TEXT PRIMARY KEY,                  -- slug, e.g. 'universidad-ejemplo'
  kind TEXT NOT NULL CHECK (kind IN ('university','colegio','outplacement','company','bootcamp','nova','other')),
  name TEXT NOT NULL,
  provides TEXT NOT NULL CHECK (provides IN ('mentors','seekers','both'))
);

CREATE TABLE IF NOT EXISTS membership (
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  community_id TEXT NOT NULL REFERENCES community(id),
  kind TEXT NOT NULL CHECK (kind IN ('alumnus','student','colegiado','participant','employee')),
  year INTEGER,                         -- graduation or joining year
  PRIMARY KEY (person_id, community_id)
);

-- The three onboarding answers and the saturation signal.
CREATE TABLE IF NOT EXISTS mentor_profile (
  person_id TEXT PRIMARY KEY REFERENCES person(id) ON DELETE CASCADE,
  help_types TEXT,                      -- JSON array of HELP_TYPES
  topic TEXT,                           -- what they can mentor on, one line
  calls_per_month INTEGER,              -- their answer; 0 = paused
  audience TEXT,                        -- JSON array of AUDIENCES
  inbound_per_month TEXT,               -- kit P24 bucket
  answers_source TEXT,                  -- 'kit' | 'community' | 'mentor'
  confirmed_at TEXT                     -- set when the mentor confirms (B page or end of C)
);

-- Level C conversations.
CREATE TABLE IF NOT EXISTS enrichment (
  id INTEGER PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('web_text','web_voice','phone')),
  status TEXT NOT NULL CHECK (status IN ('open','done','abandoned')),
  missing TEXT NOT NULL,                -- JSON array of the fields missing when it started
  transcript TEXT NOT NULL DEFAULT '[]',-- JSON array of {role: 'agent'|'mentor', text}
  started_at TEXT NOT NULL,
  finished_at TEXT,
  scheduled_for TEXT,                   -- booked call time, ISO 8601 with offset; NULL = not a booked call (booking.ts)
  booked_at TEXT                        -- when the mentor booked it
);

-- Opt-out list. Keyed hash so it survives deleting the person and matches across sources.
CREATE TABLE IF NOT EXISTS suppression (
  email_hash TEXT PRIMARY KEY,          -- HMAC-SHA256(POOL_SECRET, normalised email), hex
  person_id TEXT,
  origin TEXT NOT NULL CHECK (origin IN ('stop_link','request','complaint','manual')),
  created_at TEXT NOT NULL
);

-- Requests sent to mentors (written by the request flow through this module).
CREATE TABLE IF NOT EXISTS request (
  id TEXT PRIMARY KEY,
  seeker_id TEXT NOT NULL,
  mentor_id TEXT NOT NULL REFERENCES person(id),
  message TEXT,
  cited TEXT,                           -- JSON: reasons with field and value
  status TEXT NOT NULL CHECK (status IN ('sent','accepted','declined','expired')),
  created_at TEXT NOT NULL,
  answered_at TEXT
);

-- Append-only log; per-community counts for the university report come from here (no names).
CREATE TABLE IF NOT EXISTS event (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,                   -- imported, skipped_opted_out, normalised, enrichment_started,
                                        -- enriched, confirmed, opted_out, request_sent, accepted,
                                        -- declined, expired, meeting_held, role_switch, call_booked,
                                        -- call_rebooked, call_cancelled (booking.ts)
  person_id TEXT,
  community_id TEXT,
  data TEXT,                            -- JSON, never names or contacts
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS stage_area ON stage(area);
CREATE INDEX IF NOT EXISTS stage_sector ON stage(sector);
CREATE INDEX IF NOT EXISTS stage_role ON stage(role_family);
CREATE INDEX IF NOT EXISTS education_degree ON education(degree);
CREATE INDEX IF NOT EXISTS membership_community ON membership(community_id);
CREATE INDEX IF NOT EXISTS request_mentor ON request(mentor_id, created_at);
CREATE INDEX IF NOT EXISTS event_type ON event(type, at);
