import {env, exports} from 'cloudflare:workers';
import {beforeAll, describe, expect, it, vi} from 'vitest';
import type {InitialStateEvent, PetPublishedEvent} from '../shared/types';
import {applyCommunityMigrations, insertPet, sha256} from './support/community';
import {nextSocketMessage} from './support/websocket';

beforeAll(applyCommunityMigrations);

describe('Community owner and review API', () => {
  it('authenticates an anonymous owner and permanently deletes their pet', async () => {
    const {ownerToken, petId, imageKey} = await insertPet();
    const headers = {Authorization: `Bearer ${ownerToken}`};

    const mine = await exports.default.fetch(
      new Request('https://example.com/api/my-pet', {headers}),
    );
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({
      pet: {id: petId, status: 'approved', nickname: 'Mochi'},
    });

    const deletion = await exports.default.fetch(
      new Request('https://example.com/api/my-pet', {
        method: 'DELETE',
        headers,
      }),
    );
    expect(deletion.status).toBe(204);
    expect(await env.PET_IMAGES.get(imageKey)).toBeNull();
    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM pets WHERE id = ?')
        .bind(petId)
        .first(),
    ).toBeNull();
  });

  it('uses a one-time review token to publish a pending pet', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const caseId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(caseId, petId, await sha256(token), now, now + 60_000)
      .run();

    const sessionRequest = () =>
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      });
    const session = await exports.default.fetch(sessionRequest());
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      pet: {id: petId, nickname: 'Mochi'},
      caseKind: 'upload',
    });

    const resolution = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, decision: 'approve'}),
      }),
    );
    expect(resolution.status).toBe(200);
    expect(
      await env.COMMUNITY_DB.prepare('SELECT status FROM pets WHERE id = ?')
        .bind(petId)
        .first<{status: string}>(),
    ).toEqual({status: 'approved'});

    const reused = await exports.default.fetch(sessionRequest());
    expect(reused.status).toBe(401);
  });

  it('allows only one of two concurrent moderation decisions to win', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const caseId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(caseId, petId, await sha256(token), now, now + 60_000)
      .run();

    const resolve = (decision: 'approve' | 'reject') =>
      exports.default.fetch(
        new Request('https://example.com/api/review/resolve', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({token, decision}),
        }),
      );
    const responses = await Promise.all([resolve('approve'), resolve('reject')]);
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(
      responses.every((response) => [200, 401, 409].includes(response.status)),
    ).toBe(true);

    const pet = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    const moderationCase = await env.COMMUNITY_DB.prepare(
      'SELECT status, decision FROM moderation_cases WHERE id = ?',
    )
      .bind(caseId)
      .first<{status: string; decision: string}>();
    expect(moderationCase?.status).toBe('resolved');
    expect(
      (pet?.status === 'approved' && moderationCase?.decision === 'approve') ||
        (pet?.status === 'rejected' && moderationCase?.decision === 'reject'),
    ).toBe(true);
  });

  it('announces a publication over the stream but stays silent on a rejection', async () => {
    const openCase = async (petId: string, token: string) => {
      const now = Date.now();
      await env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
      )
        .bind(crypto.randomUUID(), petId, await sha256(token), now, now + 60_000)
        .run();
    };
    const resolve = (token: string, decision: 'approve' | 'reject') =>
      exports.default.fetch(
        new Request('https://example.com/api/review/resolve', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({token, decision}),
        }),
      );

    const response = await exports.default.fetch(
      new Request('https://example.com/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    const socket = response.webSocket;
    if (!socket) {
      throw new Error('Missing WebSocket on upgrade response');
    }
    socket.accept();
    await nextSocketMessage<InitialStateEvent>(socket);

    const approved = await insertPet({status: 'pending'});
    const approveToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await openCase(approved.petId, approveToken);
    const published = nextSocketMessage<PetPublishedEvent>(socket);
    expect((await resolve(approveToken, 'approve')).status).toBe(200);
    expect(await published).toEqual({
      type: 'pet-published',
      petId: approved.petId,
    });

    // A rejected pet is never public, so broadcasting its id would disclose
    // something no visitor could otherwise observe.
    const rejected = await insertPet({status: 'pending'});
    const rejectToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await openCase(rejected.petId, rejectToken);
    const silence = nextSocketMessage<PetPublishedEvent>(socket);
    expect((await resolve(rejectToken, 'reject')).status).toBe(200);
    await expect(silence).rejects.toThrow('Timed out');

    socket.close(1000, 'Test complete');
  });

  it('invalidates a review link when its submission has been replaced', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        petId,
        await sha256(token),
        now,
        now + 60_000,
      )
      .run();
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'deleted', deleted_at = ? WHERE id = ?",
    )
      .bind(now, petId)
      .run();

    const response = await exports.default.fetch(
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      }),
    );
    expect(response.status).toBe(401);
  });

  it('surfaces open report reasons in review sessions and updates report rows on resolution', async () => {
    const now = Date.now();

    // Keeping an already-approved pet dismisses its open reports.
    const kept = await insertPet({status: 'approved'});
    const keepToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'report', ?, 'open', ?, ?)`,
      ).bind(crypto.randomUUID(), kept.petId, await sha256(keepToken), now, now + 60_000),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'personal-information', 'reviewed', ?)`,
      ).bind(crypto.randomUUID(), kept.petId, now),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'personal-information', 'pending', ?)`,
      ).bind(crypto.randomUUID(), kept.petId, now + 1),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'spam', 'pending', ?)`,
      ).bind(crypto.randomUUID(), kept.petId, now + 2),
    ]);

    const sessionRes = await exports.default.fetch(
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token: keepToken}),
      }),
    );
    expect(sessionRes.status).toBe(200);
    expect(await sessionRes.json()).toMatchObject({
      caseKind: 'report',
      reportSummary: {
        total: 3,
        reasons: [
          {reason: 'personal-information', count: 2},
          {reason: 'spam', count: 1},
        ],
      },
    });

    const keepRes = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token: keepToken, decision: 'approve'}),
      }),
    );
    expect(keepRes.status).toBe(200);
    const dismissed = await env.COMMUNITY_DB.prepare(
      'SELECT status, resolved_at FROM reports WHERE pet_id = ?',
    )
      .bind(kept.petId)
      .all<{status: string; resolved_at: number | null}>();
    expect(dismissed.results.every((row) => row.status === 'dismissed' && row.resolved_at !== null)).toBe(true);

    // Removing a reported pet actions its open reports and stores a custom note.
    const removed = await insertPet({status: 'approved'});
    const removeToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'report', ?, 'open', ?, ?)`,
      ).bind(crypto.randomUUID(), removed.petId, await sha256(removeToken), now, now + 60_000),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'personal-information', 'reviewed', ?)`,
      ).bind(crypto.randomUUID(), removed.petId, now),
    ]);

    const invalidReason = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          token: removeToken,
          decision: 'remove',
          reason: 'bad\u0000control',
        }),
      }),
    );
    expect(invalidReason.status).toBe(400);

    const removeRes = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          token: removeToken,
          decision: 'remove',
          reason: 'Collar tag phone number visible.',
        }),
      }),
    );
    expect(removeRes.status).toBe(200);

    const updatedPet = await env.COMMUNITY_DB.prepare(
      'SELECT status, moderation_message FROM pets WHERE id = ?',
    )
      .bind(removed.petId)
      .first<{status: string; moderation_message: string | null}>();
    expect(updatedPet).toEqual({
      status: 'rejected',
      moderation_message: 'Collar tag phone number visible.',
    });
    const actioned = await env.COMMUNITY_DB.prepare(
      'SELECT status, resolved_at FROM reports WHERE pet_id = ?',
    )
      .bind(removed.petId)
      .first<{status: string; resolved_at: number | null}>();
    expect(actioned?.status).toBe('actioned');
    expect(actioned?.resolved_at).not.toBeNull();
  });
});

describe('upload rollback', () => {
  // `handlePetUpload` cannot be driven end to end here: it verifies a Turnstile
  // token against Cloudflare before touching the database. These cover the part
  // that changed -- the statement sequence a failed queue send has to undo.
  async function supersededUpload() {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {ownerId, petId: oldPetId} = await insertPet({status: 'pending'});
    const now = Date.now();
    const caseId = crypto.randomUUID();
    const newPetId = crypto.randomUUID();

    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(caseId, oldPetId, await sha256(caseId), now, now + 86_400_000)
      .run();

    // The batch handlePetUpload commits before it sends the queue message.
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `UPDATE moderation_cases
         SET status = 'superseded', resolved_at = ?
         WHERE status = 'open'
           AND pet_id IN (
             SELECT id FROM pets
             WHERE owner_id = ? AND status IN ('pending', 'review')
           )`,
      ).bind(now, ownerId),
      env.COMMUNITY_DB.prepare(
        `UPDATE pets
         SET status = 'deleted', deleted_at = ?
         WHERE owner_id = ? AND status IN ('pending', 'review')`,
      ).bind(now, ownerId),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pets (
          id, owner_id, image_key, nickname, bio, status, random_key, created_at
        ) VALUES (?, ?, ?, 'Mochi', '', 'pending', 0.5, ?)`,
      ).bind(newPetId, ownerId, `pets/${newPetId}.webp`, now),
    ]);

    return {ownerId, oldPetId, newPetId, caseId, now};
  }

  function rollback(
    newPetId: string,
    stale: {id: string; status: 'pending' | 'review'}[],
    now: number,
  ) {
    return env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare('DELETE FROM pets WHERE id = ?').bind(newPetId),
      ...stale.flatMap((row) => [
        env.COMMUNITY_DB.prepare(
          `UPDATE pets
           SET status = ?, deleted_at = NULL
           WHERE id = ? AND status = 'deleted' AND deleted_at = ?`,
        ).bind(row.status, row.id, now),
        env.COMMUNITY_DB.prepare(
          `UPDATE moderation_cases
           SET status = 'open', resolved_at = NULL
           WHERE pet_id = ? AND status = 'superseded' AND resolved_at = ?`,
        ).bind(row.id, now),
      ]),
    ]);
  }

  it('restores the superseded pet and its open moderation case', async () => {
    const {oldPetId, newPetId, caseId, now} = await supersededUpload();

    await rollback(newPetId, [{id: oldPetId, status: 'pending'}], now);

    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM pets WHERE id = ?')
        .bind(newPetId)
        .first(),
    ).toBeNull();

    const restored = await env.COMMUNITY_DB.prepare(
      'SELECT status, deleted_at FROM pets WHERE id = ?',
    )
      .bind(oldPetId)
      .first<{status: string; deleted_at: number | null}>();
    expect(restored?.status).toBe('pending');
    expect(restored?.deleted_at).toBeNull();

    const reopened = await env.COMMUNITY_DB.prepare(
      'SELECT status, resolved_at FROM moderation_cases WHERE id = ?',
    )
      .bind(caseId)
      .first<{status: string; resolved_at: number | null}>();
    expect(reopened?.status).toBe('open');
    expect(reopened?.resolved_at).toBeNull();
  });

  it('leaves the owner untouched when the batch never committed', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {petId: oldPetId} = await insertPet({status: 'review'});

    // The insert batch rolled back, so the pet is still unpublished and the
    // guards must make every restore a no-op rather than rewriting its status.
    await rollback(
      crypto.randomUUID(),
      [{id: oldPetId, status: 'pending'}],
      Date.now(),
    );

    const untouched = await env.COMMUNITY_DB.prepare(
      'SELECT status, deleted_at FROM pets WHERE id = ?',
    )
      .bind(oldPetId)
      .first<{status: string; deleted_at: number | null}>();
    expect(untouched?.status).toBe('review');
    expect(untouched?.deleted_at).toBeNull();
  });
});


