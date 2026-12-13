-- pool store (MySQL 9, mysql2). One store for every mentor source, in the team's MySQL database.
-- Every table is prefixed pool_ so the pool never collides with a teammate's tables. Statements are
-- split on ';' by db.ts: keep one statement per ';' and no ';' inside a comment or a string.
-- Text columns that are compared or keyed use VARCHAR(191) (the utf8mb4 index limit); long text is TEXT
-- or MEDIUMTEXT. JSON values are kept as TEXT strings. utf8mb4_bin: comparisons are case and accent
-- sensitive (as the SQLite store was), so 'Master' and 'Máster' stay two keys.
-- Foreign keys are table-level: MySQL ignores a REFERENCES written inside a column definition.

-- One row per real-world person, whatever the number of sources.
CREATE TABLE IF NOT EXISTS pool_person (
  id VARCHAR(191) NOT NULL,             -- 'p_' + 12 hex chars of sha256(first source || ':' || source_key)
  name TEXT,                            -- full name if a source has it; never sent to Claude
  city TEXT,
  country TEXT,
  languages TEXT,                       -- JSON array, e.g. ["es","en"]
  roles TEXT NOT NULL DEFAULT ('["mentor"]'), -- JSON array: mentor, seeker
  created_at VARCHAR(191) NOT NULL,
  updated_at VARCHAR(191) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Where each person came from. A person can have several.
CREATE TABLE IF NOT EXISTS pool_source_record (
  source VARCHAR(191) NOT NULL,         -- 'kit' | 'nova' | 'community:<slug>' | 'mentor'
  source_key VARCHAR(191) NOT NULL,     -- the id inside that source
  person_id VARCHAR(191) NOT NULL,
  legal_basis VARCHAR(40) NOT NULL,
  raw MEDIUMTEXT,                       -- the row as received, JSON (real people data)
  imported_at VARCHAR(191) NOT NULL,
  PRIMARY KEY (source, source_key),
  KEY source_record_person (person_id),
  CONSTRAINT source_record_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE,
  CONSTRAINT source_record_basis CHECK (legal_basis IN ('synthetic','consent','community_agreement','legitimate_interest'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Contacts. (kind, value) is unique: the hard key that merges two records into one person.
-- seq keeps insertion order (SQLite had rowid).
CREATE TABLE IF NOT EXISTS pool_contact (
  seq BIGINT NOT NULL AUTO_INCREMENT,
  person_id VARCHAR(191) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  value VARCHAR(191) NOT NULL,          -- email lower-cased and trimmed; phone digits with a leading +
  source VARCHAR(191) NOT NULL,
  PRIMARY KEY (kind, value),
  UNIQUE KEY contact_seq (seq),
  KEY contact_person (person_id),
  CONSTRAINT contact_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE,
  CONSTRAINT contact_kind CHECK (kind IN ('email','phone'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Studies, per source (precedence is applied at export). seq keeps insertion order.
CREATE TABLE IF NOT EXISTS pool_education (
  seq BIGINT NOT NULL AUTO_INCREMENT,
  person_id VARCHAR(191) NOT NULL,
  source VARCHAR(191) NOT NULL,
  degree_raw VARCHAR(191) NOT NULL,
  degree TEXT,                          -- canonical name (normalize.ts); NULL until normalised
  field TEXT,                           -- broad field, e.g. 'Ingeniería industrial'
  university TEXT,
  end_year INT,
  PRIMARY KEY (person_id, source, degree_raw),
  UNIQUE KEY education_seq (seq),
  KEY education_degree (degree(191)),
  CONSTRAINT education_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Jobs, per source, oldest first.
CREATE TABLE IF NOT EXISTS pool_stage (
  person_id VARCHAR(191) NOT NULL,
  source VARCHAR(191) NOT NULL,
  ord INT NOT NULL,                     -- 1 = oldest
  title TEXT NOT NULL,                  -- as the source wrote it
  role_family VARCHAR(191),             -- canonical role (normalize.ts)
  area VARCHAR(191),                    -- one of the kit's 15 areas: caminos compares this
  sector VARCHAR(191),                  -- finer tag from SECTORS (normalize.ts)
  seniority VARCHAR(191),               -- one of SENIORITY; source value (kit: current job only) or inferred from the title
  company TEXT,                         -- company name if the source has it; never sent to Claude
  company_kind TEXT,                    -- what the company is
  city TEXT,
  from_ym VARCHAR(16),                  -- 'YYYY-MM', NULL when the source does not say
  to_ym VARCHAR(16),                    -- 'YYYY-MM', NULL when current or unknown (see is_current)
  is_current TINYINT NOT NULL DEFAULT 0,
  PRIMARY KEY (person_id, source, ord),
  KEY stage_area (area),
  KEY stage_sector (sector),
  KEY stage_role (role_family),
  KEY stage_seniority (seniority),
  CONSTRAINT stage_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS pool_community (
  id VARCHAR(191) NOT NULL,             -- slug, e.g. 'universidad-ejemplo'
  kind VARCHAR(40) NOT NULL,
  name TEXT NOT NULL,
  provides VARCHAR(16) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT community_kind CHECK (kind IN ('university','colegio','outplacement','company','bootcamp','nova','other')),
  CONSTRAINT community_provides CHECK (provides IN ('mentors','seekers','both'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS pool_membership (
  person_id VARCHAR(191) NOT NULL,
  community_id VARCHAR(191) NOT NULL,
  kind VARCHAR(40) NOT NULL,
  year INT,                             -- graduation or joining year
  PRIMARY KEY (person_id, community_id),
  KEY membership_community (community_id),
  CONSTRAINT membership_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE,
  CONSTRAINT membership_community_fk FOREIGN KEY (community_id) REFERENCES pool_community (id),
  CONSTRAINT membership_kind CHECK (kind IN ('alumnus','student','colegiado','participant','employee'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The three onboarding answers and the saturation signal.
CREATE TABLE IF NOT EXISTS pool_mentor_profile (
  person_id VARCHAR(191) NOT NULL,
  help_types TEXT,                      -- JSON array of HELP_TYPES
  topic TEXT,                           -- what they can mentor on, one line
  calls_per_month INT,                  -- their answer; 0 = paused
  audience TEXT,                        -- JSON array of AUDIENCES
  inbound_per_month VARCHAR(191),       -- kit P24 bucket
  answers_source VARCHAR(40),           -- 'kit' | 'community' | 'mentor'
  confirmed_at VARCHAR(191),            -- set when the mentor confirms (B page or end of C)
  refreshed_at VARCHAR(191),            -- UTC ISO: the mentor said "still current" or re-saved the profile (reminders.ts)
  refresh_asked_at VARCHAR(191),        -- UTC ISO: when the last "is your path still current?" mail was claimed
  PRIMARY KEY (person_id),
  CONSTRAINT mentor_profile_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Level C conversations.
CREATE TABLE IF NOT EXISTS pool_enrichment (
  id BIGINT NOT NULL AUTO_INCREMENT,
  person_id VARCHAR(191) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL,
  missing TEXT NOT NULL,                -- JSON array of the fields missing when it started
  transcript MEDIUMTEXT NOT NULL DEFAULT ('[]'), -- JSON array of {role: 'agent'|'mentor', text}
  started_at VARCHAR(191) NOT NULL,
  finished_at VARCHAR(191),
  scheduled_for VARCHAR(191),           -- booked call time, ISO 8601 with offset; NULL = not a booked call (booking.ts)
  booked_at VARCHAR(191),               -- when the mentor booked it
  PRIMARY KEY (id),
  KEY enrichment_person (person_id),
  KEY enrichment_due (status, scheduled_for),
  CONSTRAINT enrichment_person_fk FOREIGN KEY (person_id) REFERENCES pool_person (id) ON DELETE CASCADE,
  CONSTRAINT enrichment_channel CHECK (channel IN ('web_text','web_voice','phone')),
  CONSTRAINT enrichment_status CHECK (status IN ('open','done','abandoned'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Opt-out list. Keyed hash so it survives deleting the person and matches across sources.
CREATE TABLE IF NOT EXISTS pool_suppression (
  email_hash VARCHAR(191) NOT NULL,     -- HMAC-SHA256(secret, normalised email), hex
  person_id VARCHAR(191),
  origin VARCHAR(16) NOT NULL,
  created_at VARCHAR(191) NOT NULL,
  PRIMARY KEY (email_hash),
  KEY suppression_person (person_id),
  CONSTRAINT suppression_origin CHECK (origin IN ('stop_link','request','complaint','manual'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Requests sent to mentors (written by the request flow through this module).
CREATE TABLE IF NOT EXISTS pool_request (
  id VARCHAR(191) NOT NULL,
  seeker_id VARCHAR(191) NOT NULL,
  mentor_id VARCHAR(191) NOT NULL,
  message TEXT,
  cited TEXT,                           -- JSON: reasons with field and value
  status VARCHAR(16) NOT NULL,
  created_at VARCHAR(191) NOT NULL,
  answered_at VARCHAR(191),
  slots TEXT,                           -- JSON array: the slot starts the mentor offered when accepting (Madrid ISO with offset)
  scheduled_for VARCHAR(191),           -- the slot the seeker approved, same format; NULL = not scheduled (requests.ts)
  scheduled_at VARCHAR(191),            -- the UTC instant (full ISO) when the seeker approved it: the seeker cap counts these
  intro_reminded_at VARCHAR(191),       -- UTC ISO: the one reminder to a mentor who did not answer was claimed (reminders.ts)
  meeting_reminded_at VARCHAR(191),     -- UTC ISO: the 24 h reminder of the booked call was claimed
  cancelled_at VARCHAR(191),            -- UTC ISO: the booked call was cancelled from the link in a mail
  cancelled_by VARCHAR(191),            -- 'mentor' | 'seeker'
  mentor_confirmed_at VARCHAR(191),     -- UTC ISO: the mentor pressed "I'll be there" on the attendance page (reminders.ts)
  seeker_confirmed_at VARCHAR(191),     -- same, for the seeker
  no_show_by VARCHAR(191),              -- 'mentor': the seeker said the mentor did not join (reminders.ts recordNoShow)
  no_show_at VARCHAR(191),              -- UTC ISO: when the seeker said so; the export leaves that mentor out for 30 days
  PRIMARY KEY (id),
  KEY request_mentor (mentor_id, created_at),
  KEY request_seeker (seeker_id, created_at),
  CONSTRAINT request_mentor_fk FOREIGN KEY (mentor_id) REFERENCES pool_person (id),
  CONSTRAINT request_status CHECK (status IN ('sent','accepted','declined','expired'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The call a mentor booked after accepting a request (meetings.ts). One per request. The feedback of each
-- side is a JSON object {rating 1-5, learned, secondTalk, at}: kept only as a metric.
CREATE TABLE IF NOT EXISTS pool_meeting (
  request_id VARCHAR(191) NOT NULL,
  seeker_id VARCHAR(191) NOT NULL,
  mentor_id VARCHAR(191) NOT NULL,
  scheduled_for VARCHAR(191) NOT NULL,  -- ISO 8601 with the Madrid offset, 30 minutes
  room VARCHAR(191) NOT NULL,           -- the Jitsi room name (meet.jit.si/<room>)
  prep TEXT,                            -- JSON: the seeker's brief {about, questions, by}, written once
  seeker_feedback TEXT,
  mentor_feedback TEXT,
  booked_at VARCHAR(191) NOT NULL,
  PRIMARY KEY (request_id),
  KEY meeting_seeker (seeker_id),
  CONSTRAINT meeting_request_fk FOREIGN KEY (request_id) REFERENCES pool_request (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Append-only log; per-community counts for the university report come from here (no names).
CREATE TABLE IF NOT EXISTS pool_event (
  id BIGINT NOT NULL AUTO_INCREMENT,
  type VARCHAR(64) NOT NULL,            -- imported, skipped_opted_out, normalised, enrichment_started,
                                        -- enriched, confirmed, opted_out, request_sent, accepted,
                                        -- declined, expired, meeting_held, role_switch, call_booked,
                                        -- call_rebooked, call_cancelled (booking.ts), meeting_scheduled (requests.ts),
                                        -- meeting_booked, feedback (meetings.ts), meeting_cancelled,
                                        -- profile_refreshed, attendance_confirmed { requestId, by },
                                        -- no_show, no_show_withdrawn { requestId, by } (reminders.ts)
  person_id VARCHAR(191),
  community_id VARCHAR(191),
  data TEXT,                            -- JSON, never names or contacts
  at VARCHAR(191) NOT NULL,
  PRIMARY KEY (id),
  KEY event_type (type, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The Claude cache (it was files under data/cache/pool; the container loses files on every deploy).
-- cache_key = kind + '-' + sha256 prefix of everything that shaped the request. No names or contacts.
CREATE TABLE IF NOT EXISTS pool_cache (
  cache_key VARCHAR(191) NOT NULL,
  kind VARCHAR(32) NOT NULL,            -- 'bulk' | 'talk' | 'chat'
  value MEDIUMTEXT NOT NULL,            -- the answer, JSON
  created_at VARCHAR(191) NOT NULL,
  PRIMARY KEY (cache_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Small shared settings. meta_key 'secret': the opt-out hashing secret when POOL_SECRET is not set,
-- generated once, so every laptop and the deployed app that share this database share the secret.
CREATE TABLE IF NOT EXISTS pool_meta (
  meta_key VARCHAR(191) NOT NULL,
  meta_value TEXT NOT NULL,
  PRIMARY KEY (meta_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
