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

  it('routes a report to a human reviewer and resolves the report row', async () => {
    const {petId} = await insertPet();
    const reportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'other', 'pending', ?)`,
    )
      .bind(reportId, petId, Date.now())
      .run();

    await processModerationMessage({type: 'report', petId, reportId}, env);

    expect(await petStatus(petId)).toBe('review');
    const report = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM reports WHERE id = ?',
    )
      .bind(reportId)
      .first<{status: string}>();
    expect(report?.status).toBe('reviewed');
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



