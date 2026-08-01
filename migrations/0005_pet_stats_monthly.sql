-- Public pets are reaped 90 days after publication, so `pets` never holds more
-- than one quarter of history and nothing about earlier months survives. This
-- table is the only long-lived record of how the community grew, and it exists
-- so the site can publish its own data instead of generic pet trivia.
--
-- It stores counts only: no pet id, owner id, nickname, bio, or image key. A
-- row therefore cannot be tied back to a submission after the pets it counted
-- have expired, which is what lets it outlive the 90-day cycle.
CREATE TABLE IF NOT EXISTS pet_stats_monthly (
  -- The calendar month the row describes, as 'YYYY-MM' in UTC.
  month TEXT NOT NULL,
  -- The GeoNames location, or '' for the rolled-up country bucket and for pets
  -- whose owners shared no location at all.
  location_id TEXT NOT NULL,
  country_code TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  lat REAL,
  lng REAL,
  -- Public pets standing at capture time: a stock, not a flow.
  public_pets INTEGER NOT NULL,
  -- Pets first published during `month` that were still public at capture time.
  published_in_month INTEGER NOT NULL,
  -- Affection accumulated by the pets counted in `public_pets`.
  affection_total INTEGER NOT NULL,
  captured_at INTEGER NOT NULL,
  PRIMARY KEY (month, location_id, country_code)
);

CREATE INDEX IF NOT EXISTS pet_stats_monthly_country
ON pet_stats_monthly(country_code, month);
