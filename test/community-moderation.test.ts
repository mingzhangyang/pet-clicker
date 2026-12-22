import {env, exports} from 'cloudflare:workers';
import {beforeAll, describe, expect, it} from 'vitest';
import {processModerationMessage} from '../worker/community/moderation';
import {applyCommunityMigrations, insertPet} from './support/community';

beforeAll(applyCommunityMigrations);

describe('human-only moderation', () => {
  async function petStatus(petId: string): Promise<string | undefined> {
    const row = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    return row?.status;
  }

  it('sends an uploaded pet to a human reviewer instead of publishing it', async () => {
    const {petId} = await insertPet({status: 'pending'});

    await processModerationMessage({type: 'upload', petId}, env);

    expect(await petStatus(petId)).toBe('review');
    const openCase = await env.COMMUNITY_DB.prepare(
      "SELECT kind FROM moderation_cases WHERE pet_id = ? AND status = 'open'",
    )
      .bind(petId)
      .first<{kind: string}>();
    expect(openCase?.kind).toBe('upload');
  });

  it('ignores an approving AI verdict while the flag is off', async () => {
    // A stub that would auto-publish, to prove the flag -- not the missing AI
    // binding -- is what keeps the pet out of the public gallery.
    const approvingAi = {
      run: () =>
        Promise.resolve({
          response: JSON.stringify({decision: 'approve', reason: 'Looks fine.'}),
        }),
    };

    const withAiOff = {...env, AI: approvingAi} as unknown as typeof env;
    const {petId: offPet} = await insertPet({status: 'pending'});
    await processModerationMessage({type: 'upload', petId: offPet}, withAiOff);
    expect(await petStatus(offPet)).toBe('review');
    expect(await env.PET_IMAGES.get(`pets/${offPet}.webp`)).not.toBeNull();

    const withAiOn = {
      ...env,
      AI: approvingAi,
      AI_MODERATION_ENABLED: 'true',
    } as unknown as typeof env;
    const {petId: onPet} = await insertPet({status: 'pending'});
    await processModerationMessage({type: 'upload', petId: onPet}, withAiOn);
    expect(await petStatus(onPet)).toBe('approved');
  });

  it('keeps a human-approved pet public while routing its report to review with the reported reason', async () => {
    const sent: EmailMessageBuilder[] = [];
    const reviewEmail: SendEmail = {
      send: async (message: EmailMessage | EmailMessageBuilder) => {
        if ('subject' in message) sent.push(message);
        return {messageId: 'report-mail'};
      },
    };
    const testEnv = {...env, REVIEW_EMAIL: reviewEmail} as unknown as typeof env;
    const {petId} = await insertPet();
    const reportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'personal-information', 'pending', ?)`,
    )
      .bind(reportId, petId, Date.now())
      .run();

    await processModerationMessage({type: 'report', petId, reportId}, testEnv);

    expect(await petStatus(petId)).toBe('approved');
    const report = await env.COMMUNITY_DB.prepare(
      'SELECT status, resolved_at FROM reports WHERE id = ?',
    )
      .bind(reportId)
      .first<{status: string; resolved_at: number | null}>();
    expect(report).toEqual({status: 'reviewed', resolved_at: null});
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('Personal information');

    // A second report while the first case is still open should not replace
    // the active review link or spam another email.
    const secondReportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'spam', 'pending', ?)`,
    )
      .bind(secondReportId, petId, Date.now())
      .run();
    await processModerationMessage(
      {type: 'report', petId, reportId: secondReportId},
      testEnv,
    );
    expect(sent).toHaveLength(1);
  });

  it('does not violate the unique unpublished constraint when an owner also has a pending replacement', async () => {
    const rejectingAi = {
      run: () =>
        Promise.resolve({
          response: JSON.stringify({
            decision: 'reject',
            reason: 'Flagged by automated check.',
          }),
        }),
    };
    const withAiOn = {
      ...env,
      AI: rejectingAi,
      AI_MODERATION_ENABLED: 'true',
    } as unknown as typeof env;

    const {petId: approvedPetId, ownerId} = await insertPet({
      status: 'approved',
    });
    const replacementId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO pets (
        id, owner_id, replaces_pet_id, image_key, nickname, bio, status,
        random_key, created_at
      ) VALUES (?, ?, ?, ?, 'Mochi 2', '', 'pending', 0.4, ?)`,
    )
      .bind(replacementId, ownerId, approvedPetId, `pets/${replacementId}.webp`, now)
      .run();

    const reportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'not-a-pet', 'pending', ?)`,
    )
      .bind(reportId, approvedPetId, now)
      .run();

    await expect(
      processModerationMessage(
        {type: 'report', petId: approvedPetId, reportId},
        withAiOn,
      ),
    ).resolves.toBeUndefined();

    // Kept approved instead of crashing on `pets_one_unpublished_per_owner`,
    // while still opening a human review case.
    expect(await petStatus(approvedPetId)).toBe('approved');
    const openCase = await env.COMMUNITY_DB.prepare(
      "SELECT kind FROM moderation_cases WHERE pet_id = ? AND status = 'open'",
    )
      .bind(approvedPetId)
      .first<{kind: string}>();
    expect(openCase?.kind).toBe('report');
  });

  it('invalidates cached images when AI moderation moves a reported pet to review', async () => {
    const rejectingAi = {
      run: () =>
        Promise.resolve({
          response: JSON.stringify({
            decision: 'reject',
            reason: 'Policy concern.',
          }),
        }),
    };
    const withAiOn = {
      ...env,
      AI: rejectingAi,
      AI_MODERATION_ENABLED: 'true',
    } as unknown as typeof env;

    const {petId} = await insertPet({status: 'approved'});
    const imageUrl = `https://example.com/api/pets/${petId}/image`;
    const cached = await exports.default.fetch(new Request(imageUrl));
    expect(cached.status).toBe(200);
    await cached.arrayBuffer();

    const reportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'spam', 'pending', ?)`,
    )
      .bind(reportId, petId, Date.now())
      .run();

    await processModerationMessage(
      {type: 'report', petId, reportId},
      withAiOn,
    );

    expect(await petStatus(petId)).toBe('review');
    const afterFlag = await exports.default.fetch(new Request(imageUrl));
    expect(afterFlag.status).toBe(404);
  });
});

describe('moderation dead letter queue', () => {
  function dlqBatch(petIds: string[]) {
    const acked: string[] = [];
    return {
      batch: {
        queue: 'pet-moderation-dlq',
        messages: petIds.map((petId, index) => ({
          id: `message-${index}`,
          body: {type: 'upload' as const, petId},
          attempts: 4,
          ack: () => acked.push(petId),
          retry: () => {
            throw new Error('A dead lettered message must never be retried');
          },
        })),
      },
      acked,
    };
  }

  it('acks dead lettered messages instead of reprocessing them', async () => {
    // Still pending: if the DLQ branch fell through to the normal consumer this
    // pet would be moderated a fourth time rather than reported to a human.
    const {petId} = await insertPet({status: 'pending'});
    const {batch, acked} = dlqBatch([petId]);

    await exports.default.queue(
      batch as unknown as Parameters<typeof exports.default.queue>[0],
      env,
    );

    expect(acked).toEqual([petId]);
    const status = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    expect(status?.status).toBe('pending');
  });
});



