-- Rate limits, admin lockout, and follower-sync memory. Safe to run more than once.

CREATE TABLE IF NOT EXISTS rate_hits (
  scope TEXT NOT NULL,
  subject TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY (scope, subject, window_start)
);

CREATE INDEX IF NOT EXISTS rate_hits_window_idx ON rate_hits (window_start);

CREATE TABLE IF NOT EXISTS admin_login_guard (
  subject TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS x_followers_seen (
  x_user_id TEXT PRIMARY KEY,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS x_followers_seen_last_seen_idx ON x_followers_seen (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS x_sync_usage (
  day DATE PRIMARY KEY,
  users_read INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE sync_state ADD COLUMN IF NOT EXISTS last_users_read INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sync_state ADD COLUMN IF NOT EXISTS stopped_reason TEXT;
