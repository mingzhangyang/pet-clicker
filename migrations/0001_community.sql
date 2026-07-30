PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS owners (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  replaces_pet_id TEXT REFERENCES pets(id) ON DELETE SET NULL,
  image_key TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (
    status IN ('pending', 'approved', 'review', 'rejected', 'expired', 'deleted')
  ),
  moderation_message TEXT,
  pet_count INTEGER NOT NULL DEFAULT 0 CHECK (pet_count >= 0),
  random_key REAL NOT NULL,
  created_at INTEGER NOT NULL,
  published_at INTEGER,
  expires_at INTEGER,
  deleted_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS pets_one_unpublished_per_owner
ON pets(owner_id)
WHERE status IN ('pending', 'review');

CREATE UNIQUE INDEX IF NOT EXISTS pets_one_approved_per_owner
ON pets(owner_id)
WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS pets_random_public
ON pets(status, expires_at, random_key);

CREATE INDEX IF NOT EXISTS pets_owner_created
ON pets(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS moderation_cases (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('upload', 'report')),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved', 'superseded', 'expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  resolved_at INTEGER,
  decision TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_one_open_case
ON moderation_cases(pet_id)
WHERE status = 'open';

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (
    reason IN (
      'not-a-pet',
      'sexual',
      'violent',
      'hate',
      'personal-information',
      'spam',
      'other'
    )
  ),
  status TEXT NOT NULL CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);

CREATE INDEX IF NOT EXISTS reports_pet_created
ON reports(pet_id, created_at DESC);
