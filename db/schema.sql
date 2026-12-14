-- Famora database schema (PostgreSQL)
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS users (
  id              BIGSERIAL PRIMARY KEY,
  username        TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  display_name    TEXT NOT NULL DEFAULT '',
  bio             TEXT NOT NULL DEFAULT '',
  website         TEXT NOT NULL DEFAULT '',
  avatar_url      TEXT NOT NULL DEFAULT '',
  city            TEXT NOT NULL,
  date_of_birth   DATE NOT NULL,
  is_admin        BOOLEAN NOT NULL DEFAULT FALSE,
  trust_level     TEXT NOT NULL DEFAULT 'new',      -- new | trusted | verified
  approved_count  INTEGER NOT NULL DEFAULT 0,       -- approved posts since last strike
  strikes         INTEGER NOT NULL DEFAULT 0,
  banned          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Profile photos wait here until an admin approves them.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_avatar_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS posts (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_type        TEXT NOT NULL,                  -- photo | video
  media_key         TEXT NOT NULL,                  -- storage key in R2 (or local)
  caption           TEXT NOT NULL DEFAULT '',
  city              TEXT NOT NULL,
  -- pending | live | rejected | paused | removed
  status            TEXT NOT NULL DEFAULT 'pending',
  moderation_note   TEXT NOT NULL DEFAULT '',
  ai_decision       TEXT NOT NULL DEFAULT '',       -- SAFE | UNSAFE | UNSURE | ''
  needs_admin       BOOLEAN NOT NULL DEFAULT FALSE, -- shows in admin queue
  human_approved    BOOLEAN NOT NULL DEFAULT FALSE,
  -- fair-chance audience level: 1 = 300, 2 = 3,000, 3 = 30,000, 4 = unlimited
  audience_level    INTEGER NOT NULL DEFAULT 1,
  impressions       INTEGER NOT NULL DEFAULT 0,     -- unique viewers
  completions       INTEGER NOT NULL DEFAULT 0,     -- watched to the end
  likes_count       INTEGER NOT NULL DEFAULT 0,
  comments_count    INTEGER NOT NULL DEFAULT 0,
  saves_count       INTEGER NOT NULL DEFAULT 0,
  shares_count      INTEGER NOT NULL DEFAULT 0,
  reports_count     INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS posts_feed_idx ON posts (status, city, audience_level);
CREATE INDEX IF NOT EXISTS posts_user_idx ON posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_admin_idx ON posts (needs_admin) WHERE needs_admin;

CREATE TABLE IF NOT EXISTS views (
  post_id     BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  completed   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS views_user_idx ON views (user_id);

CREATE TABLE IF NOT EXISTS likes (
  post_id     BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS saves (
  post_id     BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id          BIGSERIAL PRIMARY KEY,
  post_id     BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS comments_post_idx ON comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS follows (
  follower_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, followee_id)
);

CREATE TABLE IF NOT EXISTS reports (
  post_id     BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id    BIGINT REFERENCES users(id) ON DELETE CASCADE,
  post_id     BIGINT REFERENCES posts(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,  -- like | comment | follow | milestone | approved | rejected | system
  message     TEXT NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);

-- Moments (24-hour posts), file tracking and the free-plan meter.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_bytes BIGINT NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS thumb TEXT NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS file_deleted BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS posts_expiry_idx ON posts (expires_at) WHERE NOT file_deleted;

CREATE TABLE IF NOT EXISTS upload_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL,            -- moment | avatar | trim
  bytes       BIGINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS upload_log_time_idx ON upload_log (created_at);
-- Older live posts without an expiry become 24-hour moments from when they went live.
UPDATE posts SET expires_at = COALESCE(published_at, created_at) + INTERVAL '24 hours'
 WHERE expires_at IS NULL AND status = 'live';
