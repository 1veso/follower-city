-- X account identity. The handle stays the primary key so existing URLs keep working.
-- seed is what the building is hashed from. It is filled with the current handle for
-- every row that already exists, including the founder on lot 0, so those houses do
-- not change shape. New sign-ins and synced followers use seed x:<numeric user id>,
-- which stays put when the username changes.

ALTER TABLE residents ADD COLUMN IF NOT EXISTS x_user_id TEXT;
ALTER TABLE residents ADD COLUMN IF NOT EXISTS profile_name TEXT;
ALTER TABLE residents ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE residents ADD COLUMN IF NOT EXISTS seed TEXT;

UPDATE residents SET seed = handle WHERE seed IS NULL OR btrim(seed) = '';

ALTER TABLE residents ALTER COLUMN seed SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS residents_x_user_id_key ON residents (x_user_id) WHERE x_user_id IS NOT NULL;

-- A username change updates residents.handle. Upgrades must follow that key.
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_class ref ON ref.oid = con.confrelid
  WHERE rel.relname = 'house_upgrades'
    AND ref.relname = 'residents'
    AND con.contype = 'f'
  LIMIT 1;
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE house_upgrades DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE house_upgrades
  ADD CONSTRAINT house_upgrades_handle_fkey
  FOREIGN KEY (handle) REFERENCES residents (handle)
  ON DELETE CASCADE
  ON UPDATE CASCADE;
