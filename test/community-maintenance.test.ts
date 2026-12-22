import {env} from 'cloudflare:workers';
import {beforeAll, describe, expect, it} from 'vitest';
import {
  cleanupExpiredPets,
  reconcileOrphanPetImages,
} from '../worker/community/maintenance';
import {
  applyCommunityMigrations,
  insertPet,
  sha256,
  TEST_WEBP,
} from './support/community';

beforeAll(applyCommunityMigrations);

describe('expired pet cleanup', () => {
  it('reconciles old unreferenced R2 images without touching referenced ones', async () => {
    const {imageKey} = await insertPet();
    const orphanKey = `pets/${crypto.randomUUID()}.webp`;
    await env.PET_IMAGES.put(orphanKey, new Uint8Array([9, 8, 7]));

    const twoDaysFromNow = Date.now() + 2 * 86_400_000;
    expect(await reconcileOrphanPetImages(env, twoDaysFromNow)).toBe(1);
    expect(await env.PET_IMAGES.get(orphanKey)).toBeNull();
    expect(await env.PET_IMAGES.get(imageKey)).not.toBeNull();
  });

  it('deletes more pets than D1 allows bound parameters in one statement', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();

    // D1 rejects statements with more than 100 bound parameters, so a single
    // `IN (?, ? ...)` list cannot cover the 500-row sweep.
    // `pets_one_approved_per_owner` allows a single approved pet per owner.
    const expiredPets = 250;
    const now = Date.now();
    const imageKeys: string[] = [];
    const statements = [];
    for (let index = 0; index < expiredPets; index += 1) {
      const ownerId = crypto.randomUUID();
      const petId = crypto.randomUUID();
      const imageKey = `pets/${petId}.webp`;
      imageKeys.push(imageKey);
      statements.push(
        env.COMMUNITY_DB.prepare(
          `INSERT INTO owners (id, token_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?)`,
        ).bind(ownerId, await sha256(petId), now, now),
        env.COMMUNITY_DB.prepare(
          `INSERT INTO pets (
            id, owner_id, image_key, nickname, bio, status, random_key,
            created_at, published_at, expires_at
          ) VALUES (?, ?, ?, 'Mochi', '', 'approved', 0.5, ?, ?, ?)`,
        ).bind(petId, ownerId, imageKey, now, now, now - 1_000),
      );
      await env.PET_IMAGES.put(imageKey, new Uint8Array([1]));
    }
    await env.COMMUNITY_DB.batch(statements);

    expect(await cleanupExpiredPets(env)).toBe(expiredPets);

    const remaining = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM pets',
    ).first<{count: number}>();
    expect(remaining?.count).toBe(0);
    const orphanOwners = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM owners',
    ).first<{count: number}>();
    expect(orphanOwners?.count).toBe(0);
    expect(await env.PET_IMAGES.get(imageKeys[0])).toBeNull();
    expect(await env.PET_IMAGES.get(imageKeys[expiredPets - 1])).toBeNull();
  });

  it('drains a backlog larger than one batch in a single sweep', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();

    // More than CLEANUP_BATCH, so a single-batch sweep would leave a remainder
    // that grows without bound. `deleted` has no per-owner unique index, so one
    // owner can hold the whole backlog -- which is what replacing a pet produces.
    const backlog = 600;
    const ownerId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(ownerId, await sha256(ownerId), now, now)
      .run();

    const statements = [];
    for (let index = 0; index < backlog; index += 1) {
      const petId = crypto.randomUUID();
      statements.push(
        env.COMMUNITY_DB.prepare(
          `INSERT INTO pets (
            id, owner_id, image_key, nickname, bio, status, random_key,
            created_at, deleted_at
          ) VALUES (?, ?, ?, 'Mochi', '', 'deleted', 0.5, ?, ?)`,
        ).bind(petId, ownerId, `pets/${petId}.webp`, now, now),
      );
    }
    for (let offset = 0; offset < statements.length; offset += 200) {
      await env.COMMUNITY_DB.batch(statements.slice(offset, offset + 200));
    }

    expect(await cleanupExpiredPets(env)).toBe(backlog);

    const remaining = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM pets',
    ).first<{count: number}>();
    expect(remaining?.count).toBe(0);
  });

  it('cascades moderation cases and reports and clears replaces_pet_id', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {petId, ownerId} = await insertPet();
    const now = Date.now();

    // A later submission points back at the pet being deleted.
    const successorId = crypto.randomUUID();
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pets (
          id, owner_id, replaces_pet_id, image_key, nickname, bio, status,
          random_key, created_at
        ) VALUES (?, ?, ?, ?, 'Mochi', '', 'pending', 0.5, ?)`,
      ).bind(successorId, ownerId, petId, `pets/${successorId}.webp`, now),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        petId,
        await sha256(`case-${petId}`),
        now,
        now + 86_400_000,
      ),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'spam', 'pending', ?)`,
      ).bind(crypto.randomUUID(), petId, now),
    ]);

    await env.COMMUNITY_DB.prepare('DELETE FROM pets WHERE id = ?')
      .bind(petId)
      .run();

    const cases = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM moderation_cases WHERE pet_id = ?',
    )
      .bind(petId)
      .first<{count: number}>();
    expect(cases?.count).toBe(0);
    const reports = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM reports WHERE pet_id = ?',
    )
      .bind(petId)
      .first<{count: number}>();
    expect(reports?.count).toBe(0);

    // ON DELETE SET NULL, so the successor survives with a dangling pointer cleared.
    const successor = await env.COMMUNITY_DB.prepare(
      'SELECT replaces_pet_id FROM pets WHERE id = ?',
    )
      .bind(successorId)
      .first<{replaces_pet_id: string | null}>();
    expect(successor).not.toBeNull();
    expect(successor?.replaces_pet_id).toBeNull();
  });

  it('removes orphaned owners even when nothing expired', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const ownerId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(ownerId, await sha256(crypto.randomUUID()), now, now)
      .run();

    expect(await cleanupExpiredPets(env)).toBe(0);

    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM owners WHERE id = ?')
        .bind(ownerId)
        .first(),
    ).toBeNull();
  });

  it('keeps an old pet in review while it still has an unexpired open moderation case', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {petId, imageKey} = await insertPet({status: 'review'});
    const now = Date.now();
    const twentyDaysAgo = now - 20 * 86_400_000;
    const caseId = crypto.randomUUID();

    // Simulates a pet originally created >7 days ago that entered review later
    // with a fresh 7-day moderation case.
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        'UPDATE pets SET created_at = ? WHERE id = ?',
      ).bind(twentyDaysAgo, petId),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'report', ?, 'open', ?, ?)`,
      ).bind(caseId, petId, await sha256(caseId), now, now + 86_400_000),
    ]);

    expect(await cleanupExpiredPets(env)).toBe(0);
    expect(await env.PET_IMAGES.get(imageKey)).not.toBeNull();

    // Once that open case itself expires, cleanup reaps the pet and its image.
    await env.COMMUNITY_DB.prepare(
      'UPDATE moderation_cases SET expires_at = ? WHERE id = ?',
    )
      .bind(now - 1_000, caseId)
      .run();

    expect(await cleanupExpiredPets(env)).toBe(1);
    expect(await env.PET_IMAGES.get(imageKey)).toBeNull();
  });
});


