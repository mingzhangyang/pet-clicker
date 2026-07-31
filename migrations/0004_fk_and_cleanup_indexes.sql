-- Foreign key child-key indexes. Without them every `DELETE FROM pets` row scans
-- `moderation_cases` and `pets` in full to run the ON DELETE actions, so the
-- nightly cleanup and `DELETE /api/my-pet` both cost O(deleted x table size).
--
-- These have to be plain indexes: SQLite will not use a partial index to enforce
-- a foreign key, which is why `moderation_one_open_case` does not already cover
-- `moderation_cases.pet_id`.
CREATE INDEX IF NOT EXISTS moderation_cases_pet
ON moderation_cases(pet_id);

CREATE INDEX IF NOT EXISTS pets_replaces_pet_id
ON pets(replaces_pet_id);

-- Turns the `status = 'approved' AND expires_at <= ?` branch of the cleanup sweep
-- into a range seek instead of reading every published pet. The other branches
-- still seek by status alone, but those statuses are short-lived and small.
-- `pets_random_by_status(status, random_key)` stays: it serves `/api/pets/random`
-- and cannot answer an `expires_at` range.
CREATE INDEX IF NOT EXISTS pets_status_expires
ON pets(status, expires_at);
