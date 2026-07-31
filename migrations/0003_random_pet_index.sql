-- Serve `/api/pets/random` from an index seek instead of sorting every approved
-- pet. `pets_random_public` put the `expires_at` range ahead of `random_key`, so
-- the planner could not use it for the ORDER BY and fell back to a temp B-tree.
CREATE INDEX IF NOT EXISTS pets_random_by_status
ON pets(status, random_key);

CREATE INDEX IF NOT EXISTS pets_random_by_location
ON pets(location_id, status, random_key);

-- Dropped rather than left in place: while it exists the planner still prefers
-- it for the no-seed fallback query and keeps the temp B-tree sort. No other
-- query uses it -- lookups by id use the primary key, owner queries use
-- pets_owner_created, and the map aggregate uses pets_public_location.
DROP INDEX IF EXISTS pets_random_public;
