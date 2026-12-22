import {chunkItems, D1_PARAM_LIMIT} from '../storage-batches';
import {deletePetObjects} from './images';
import {REVIEW_LIFETIME_MS} from './moderation';

const CLEANUP_BATCH = 500;
const CLEANUP_MAX_ROUNDS = 10;
const ORPHAN_IMAGE_GRACE_MS = 24 * 60 * 60 * 1_000;
const ORPHAN_SCAN_MAX_PAGES = 10;
// R2 accepts at most 1000 keys per list/delete call.
const R2_DELETE_BATCH = 1_000;

export async function cleanupExpiredPets(env: Env): Promise<number> {
  // Both cutoffs are fixed for the whole sweep so later rounds select against the
  // same instant as the first one.
  const now = Date.now();
  const pendingCutoff = now - REVIEW_LIFETIME_MS;
  let deleted = 0;
  let capped = true;

  for (let round = 0; round < CLEANUP_MAX_ROUNDS; round += 1) {
    const expired = await env.COMMUNITY_DB.prepare(
      `SELECT id, image_key
       FROM pets
       WHERE (status = 'approved' AND expires_at <= ?)
          OR (
            status IN ('pending', 'review')
            AND created_at <= ?
            AND NOT EXISTS (
              SELECT 1 FROM moderation_cases
              WHERE moderation_cases.pet_id = pets.id
                AND moderation_cases.status = 'open'
                AND moderation_cases.expires_at > ?
            )
          )
          OR (status = 'rejected' AND deleted_at <= ?)
          OR status IN ('deleted', 'expired')
       LIMIT ?`,
    )
      .bind(now, pendingCutoff, now, pendingCutoff, CLEANUP_BATCH)
      .all<{id: string; image_key: string}>();

    if (expired.results.length === 0) {
      capped = false;
      break;
    }

    // The image objects go first: the row is the only pointer to its R2 key, so
    // deleting rows first would strand the objects with no way to find them again.
    await deletePetObjects(
      env,
      expired.results.map((row) => row.image_key),
    );
    const ids = expired.results.map((row) => row.id);
    await env.COMMUNITY_DB.batch(
      chunkItems(ids, D1_PARAM_LIMIT).map((batch) =>
        env.COMMUNITY_DB.prepare(
          `DELETE FROM pets WHERE id IN (${batch.map(() => '?').join(', ')})`,
        ).bind(...batch),
      ),
    );
    deleted += ids.length;

    if (ids.length < CLEANUP_BATCH) {
      capped = false;
      break;
    }
  }

  if (capped) {
    // Eligible pets outlasted the sweep ceiling. Harmless once, but if it repeats
    // the cron needs to run more often than nightly.
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'pet_cleanup_incomplete',
        deleted,
      }),
    );
  }

  // Runs on every sweep, not only when pets expired: owners are also orphaned by
  // rolled-back uploads.
  await env.COMMUNITY_DB.prepare(
    `DELETE FROM owners
     WHERE NOT EXISTS (SELECT 1 FROM pets WHERE pets.owner_id = owners.id)`,
  ).run();
  return deleted;
}

/**
 * Reaps old R2 objects that have no D1 row. Recent objects are never touched,
 * which leaves ample room for an in-flight upload to finish its database batch.
 */
export async function reconcileOrphanPetImages(
  env: Env,
  now = Date.now(),
): Promise<number> {
  const cutoff = now - ORPHAN_IMAGE_GRACE_MS;
  let cursor: string | undefined;
  let deleted = 0;
  let capped = false;

  for (let page = 0; page < ORPHAN_SCAN_MAX_PAGES; page += 1) {
    const listed = await env.PET_IMAGES.list({
      prefix: 'pets/',
      limit: R2_DELETE_BATCH,
      ...(cursor ? {cursor} : {}),
    });
    const candidates = listed.objects
      .filter((object) => object.uploaded.getTime() <= cutoff)
      .map((object) => object.key);

    if (candidates.length > 0) {
      const referenced = new Set<string>();
      for (const keys of chunkItems(candidates, D1_PARAM_LIMIT)) {
        const rows = await env.COMMUNITY_DB.prepare(
          `SELECT image_key FROM pets
           WHERE image_key IN (${keys.map(() => '?').join(', ')})`,
        )
          .bind(...keys)
          .all<{image_key: string}>();
        rows.results.forEach((row) => referenced.add(row.image_key));
      }
      const orphans = candidates.filter((key) => !referenced.has(key));
      await deletePetObjects(env, orphans);
      deleted += orphans.length;
    }

    if (!listed.truncated) {
      return deleted;
    }
    cursor = listed.cursor;
    capped = page === ORPHAN_SCAN_MAX_PAGES - 1;
  }

  if (capped) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'orphan_image_reconciliation_incomplete',
        deleted,
      }),
    );
  }
  return deleted;
}

