-- Follower City schema. Safe to run more than once.

CREATE TABLE IF NOT EXISTS residents (
  handle TEXT PRIMARY KEY,
  display_handle TEXT NOT NULL,
  join_index INTEGER NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL DEFAULT 'self' CHECK (source IN ('self', 'owner', 'x', 'demo'))
);

CREATE INDEX IF NOT EXISTS residents_join_index_idx ON residents (join_index);

CREATE TABLE IF NOT EXISTS join_attempts (
  ip TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS join_attempts_ip_created_idx ON join_attempts (ip, created_at DESC);

CREATE TABLE IF NOT EXISTS sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pagination_token TEXT,
  bootstrapped BOOLEAN NOT NULL DEFAULT false,
  last_run_at TIMESTAMPTZ,
  last_error TEXT,
  last_added INTEGER NOT NULL DEFAULT 0
);

INSERT INTO sync_state (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
