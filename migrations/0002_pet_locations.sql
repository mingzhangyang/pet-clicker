ALTER TABLE pets ADD COLUMN location_id TEXT;
ALTER TABLE pets ADD COLUMN location_label TEXT;
ALTER TABLE pets ADD COLUMN location_city TEXT;
ALTER TABLE pets ADD COLUMN location_region TEXT;
ALTER TABLE pets ADD COLUMN location_country_code TEXT;
ALTER TABLE pets ADD COLUMN location_lat REAL;
ALTER TABLE pets ADD COLUMN location_lng REAL;

CREATE INDEX IF NOT EXISTS pets_public_location
ON pets(location_id, status, expires_at)
WHERE location_id IS NOT NULL;
