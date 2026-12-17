-- Sponsorship inventory, first-party analytics, and house upgrades.
-- Safe to run more than once. Slots are a price list, not live ads.
-- Nothing here puts a creative in the city until a campaign is active.

CREATE TABLE IF NOT EXISTS ad_slots (
  id TEXT PRIMARY KEY,
  slot_type TEXT NOT NULL CHECK (slot_type IN ('rooftop_billboard', 'facade', 'district_zero', 'zone_naming', 'modal_card')),
  tier TEXT NOT NULL CHECK (tier IN ('downtown', 'midtown', 'suburbs', 'city')),
  name TEXT NOT NULL,
  weekly_price_cents INTEGER NOT NULL CHECK (weekly_price_cents >= 0),
  cpm_cents INTEGER NOT NULL CHECK (cpm_cents >= 0),
  active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  slot_id TEXT NOT NULL REFERENCES ad_slots (id),
  advertiser TEXT NOT NULL,
  headline TEXT NOT NULL,
  image_url TEXT,
  click_url TEXT NOT NULL,
  discount_code TEXT,
  zone_label TEXT,
  booked_cents INTEGER NOT NULL DEFAULT 0 CHECK (booked_cents >= 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaigns_slot_idx ON campaigns (slot_id, active);

CREATE TABLE IF NOT EXISTS creatives (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  bytes BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ad_events (
  id BIGSERIAL PRIMARY KEY,
  slot_id TEXT NOT NULL,
  campaign_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression', 'click', 'dwell')),
  dwell_ms INTEGER,
  visitor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ad_events_campaign_idx ON ad_events (campaign_id, event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS visits (
  id BIGSERIAL PRIMARY KEY,
  visitor_id TEXT,
  share BOOLEAN NOT NULL DEFAULT false,
  is_returning BOOLEAN NOT NULL DEFAULT false,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS visits_visitor_idx ON visits (visitor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  upgrade TEXT NOT NULL CHECK (upgrade IN ('neon', 'helipad', 'garden', 'solar', 'particles', 'gold')),
  email TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'usd',
  stripe_session_id TEXT UNIQUE,
  claim_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'claimed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS house_upgrades (
  handle TEXT NOT NULL REFERENCES residents (handle) ON DELETE CASCADE,
  upgrade TEXT NOT NULL CHECK (upgrade IN ('neon', 'helipad', 'garden', 'solar', 'particles', 'gold')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (handle, upgrade)
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  budget TEXT,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO ad_slots (id, slot_type, tier, name, weekly_price_cents, cpm_cents) VALUES
  ('roof-downtown', 'rooftop_billboard', 'downtown', 'Downtown rooftop billboard', 450000, 1800),
  ('roof-midtown', 'rooftop_billboard', 'midtown', 'Midtown rooftop billboard', 220000, 1200),
  ('facade-downtown', 'facade', 'downtown', 'Downtown facade', 320000, 1400),
  ('facade-midtown', 'facade', 'midtown', 'Midtown facade', 160000, 900),
  ('district-zero', 'district_zero', 'city', 'District Zero landmark', 1200000, 4000),
  ('zone-downtown', 'zone_naming', 'downtown', 'Downtown naming rights', 800000, 2500),
  ('zone-midtown', 'zone_naming', 'midtown', 'Midtown naming rights', 350000, 1500),
  ('zone-suburbs', 'zone_naming', 'suburbs', 'Suburbs naming rights', 150000, 800),
  ('modal-city', 'modal_card', 'city', 'Sponsored city card', 200000, 1000)
ON CONFLICT (id) DO NOTHING;
