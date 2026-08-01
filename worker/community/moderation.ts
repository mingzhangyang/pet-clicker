import type {
  ModerationQueueMessage,
  ReportReason,
} from '../../shared/types';
import {jsonError, methodNotAllowed, noStoreJson} from '../http';
import {recordProductEvent} from '../product-analytics';
import {readLimitedJson} from '../request-body';
import {isRecord} from '../validation';
import {hashToken, randomToken, verifyTurnstile} from './auth';
import {isAiModerationEnabled, requireCommunity} from './config';
import {deletePetObjects} from './images';
import {petById} from './pet-store';
import {
  announcePetPublished,
  invalidatePublicPet,
} from './public-state';
import type {ModerationResult, PetRow} from './types';

const PUBLIC_LIFETIME_MS = 90 * 24 * 60 * 60 * 1_000;
export const REVIEW_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;
const MAX_REPORT_JSON_BYTES = 4_096;
const AI_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct' as const;
const REPORT_REASONS = new Set<ReportReason>([
  'not-a-pet',
  'sexual',
  'violent',
  'hate',
  'personal-information',
  'spam',
  'other',
]);

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 32_768;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function handlePetReport(
  request: Request,
  env: Env,
  petId: string,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) {
    return unavailable;
  }
  if (request.method !== 'POST') {
    return methodNotAllowed('POST');
  }
  if (!request.headers.get('Content-Type')?.includes('application/json')) {
    return jsonError('Content-Type must be application/json', 415);
  }

  const parsed = await readLimitedJson(request, MAX_REPORT_JSON_BYTES);
  if (parsed.ok === false) {
    return parsed.reason === 'too-large'
      ? jsonError('Report request is too large', 413)
      : jsonError('Request body must be valid JSON', 400);
  }
  const body = parsed.value;
  if (
    !isRecord(body) ||
    typeof body.reason !== 'string' ||
    !REPORT_REASONS.has(body.reason as ReportReason) ||
    typeof body.turnstileToken !== 'string'
  ) {
    return jsonError('Invalid report', 400);
  }
  if (!(await verifyTurnstile(body.turnstileToken, env))) {
    return jsonError('Human verification failed', 403);
  }

  const pet = await env.COMMUNITY_DB.prepare(
    `SELECT id FROM pets
     WHERE id = ? AND status = 'approved' AND expires_at > ?`,
  )
    .bind(petId, Date.now())
    .first<{id: string}>();
  if (!pet) {
    return jsonError('Pet not found', 404);
  }

  const reportId = crypto.randomUUID();
  await env.COMMUNITY_DB.prepare(
    `INSERT INTO reports (id, pet_id, reason, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)`,
  )
    .bind(reportId, petId, body.reason, Date.now())
    .run();

  try {
    await env.PET_MODERATION_QUEUE.send({
      type: 'report',
      petId,
      reportId,
    } satisfies ModerationQueueMessage);
  } catch {
    await env.COMMUNITY_DB.prepare('DELETE FROM reports WHERE id = ?')
      .bind(reportId)
      .run();
    return jsonError('The report could not be submitted', 503);
  }

  recordProductEvent(env, 'report_accepted', {petId});
  return noStoreJson({accepted: true}, 202);
}

function parseModerationResult(value: string): ModerationResult {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      isRecord(parsed) &&
      (parsed.decision === 'approve' ||
        parsed.decision === 'reject' ||
        parsed.decision === 'review') &&
      typeof parsed.reason === 'string'
    ) {
      return {
        decision: parsed.decision,
        reason: parsed.reason.slice(0, 240),
      };
    }
  } catch {
    // A malformed model response is routed to a human reviewer.
  }
  return {
    decision: 'review',
    reason: 'The automated review did not return a reliable decision.',
  };
}

async function runModeration(pet: PetRow, env: Env): Promise<ModerationResult> {
  const image = await env.PET_IMAGES.get(pet.image_key);
  if (!image) {
    return {decision: 'reject', reason: 'The stored image is missing.'};
  }
  const imageBytes = await image.arrayBuffer();
  const imageUrl = `data:image/webp;base64,${arrayBufferToBase64(imageBytes)}`;
  const result = await env.AI.run(AI_MODEL, {
    messages: [
      {
        role: 'system',
        content:
          'Review public submissions for a friendly all-ages pet game. ' +
          'Approve only when an animal is the clear primary subject and the image, nickname, and bio are safe. ' +
          'Reject clear sexual content, graphic violence, hate, illegal content, personal contact information, spam, or clearly non-pet submissions. ' +
          'Choose review whenever context or safety is uncertain.',
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Nickname: ${pet.nickname}\nBio: ${pet.bio || '(empty)'}`,
          },
          {type: 'image_url', image_url: {url: imageUrl}},
        ],
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'pet_moderation',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            decision: {
              type: 'string',
              enum: ['approve', 'reject', 'review'],
            },
            reason: {type: 'string'},
          },
          required: ['decision', 'reason'],
          additionalProperties: false,
        },
      },
    },
    temperature: 0,
    max_tokens: 160,
  });
  return parseModerationResult(result.response);
}

export async function approvePet(
  pet: PetRow,
  env: Env,
  caseId?: string,
): Promise<boolean> {
  const now = Date.now();
  const oldPets = await env.COMMUNITY_DB.prepare(
    `SELECT id, image_key
     FROM pets
     WHERE owner_id = ? AND status = 'approved' AND id != ?`,
  )
    .bind(pet.owner_id, pet.id)
    .all<{id: string; image_key: string}>();

  const statements = [
    env.COMMUNITY_DB.prepare(
      `UPDATE pets
       SET status = 'deleted', deleted_at = ?
       WHERE owner_id = ? AND status = 'approved' AND id != ?
       ${caseId ? `AND EXISTS (
         SELECT 1 FROM moderation_cases
         WHERE id = ? AND status = 'open'
       )` : ''}`,
    ).bind(now, pet.owner_id, pet.id, ...(caseId ? [caseId] : [])),
    env.COMMUNITY_DB.prepare(
      `UPDATE pets
       SET status = 'approved',
           moderation_message = NULL,
           published_at = COALESCE(published_at, ?),
           expires_at = COALESCE(expires_at, ?)
       WHERE id = ?
       ${caseId ? `AND EXISTS (
         SELECT 1 FROM moderation_cases
         WHERE id = ? AND status = 'open'
       )` : ''}`,
    ).bind(now, now + PUBLIC_LIFETIME_MS, pet.id, ...(caseId ? [caseId] : [])),
  ];
  if (caseId) {
    statements.push(
      env.COMMUNITY_DB.prepare(
        `UPDATE moderation_cases
         SET status = 'resolved', resolved_at = ?, decision = 'approve'
         WHERE id = ? AND status = 'open'`,
      ).bind(now, caseId),
    );
  }
  const results = await env.COMMUNITY_DB.batch(statements);
  const applied = !caseId || (results[1]?.meta.changes ?? 0) > 0;
  if (!applied) {
    return false;
  }
  await Promise.all(
    oldPets.results.map((row) => invalidatePublicPet(row.id, env)),
  );
  await deletePetObjects(
    env,
    oldPets.results.map((row) => row.image_key),
  );
  await announcePetPublished(pet.id, env);
  recordProductEvent(env, 'pet_published', {petId: pet.id});
  return true;
}

export async function rejectPet(
  pet: PetRow,
  reason: string,
  env: Env,
  caseId?: string,
  decision: 'reject' | 'remove' = 'reject',
): Promise<boolean> {
  const now = Date.now();
  const statements = [
    env.COMMUNITY_DB.prepare(
      `UPDATE pets
       SET status = 'rejected', moderation_message = ?, deleted_at = ?
       WHERE id = ?
       ${caseId ? `AND EXISTS (
         SELECT 1 FROM moderation_cases
         WHERE id = ? AND status = 'open'
       )` : ''}`,
    ).bind(reason, now, pet.id, ...(caseId ? [caseId] : [])),
  ];
  if (caseId) {
    statements.push(
      env.COMMUNITY_DB.prepare(
        `UPDATE moderation_cases
         SET status = 'resolved', resolved_at = ?, decision = ?
         WHERE id = ? AND status = 'open'`,
      ).bind(now, decision, caseId),
    );
  }
  const results = await env.COMMUNITY_DB.batch(statements);
  const applied = !caseId || (results[0]?.meta.changes ?? 0) > 0;
  if (!applied) {
    return false;
  }
  await invalidatePublicPet(pet.id, env);
  await env.PET_IMAGES.delete(pet.image_key);
  recordProductEvent(env, 'pet_rejected', {
    outcome: decision,
  });
  return true;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/gu,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
}

async function sendReviewEmail(
  pet: PetRow,
  kind: 'upload' | 'report',
  reason: string,
  env: Env,
): Promise<void> {
  const token = randomToken();
  const now = Date.now();
  const caseId = crypto.randomUUID();
  const reviewUrl = `${env.PUBLIC_BASE_URL}/review/#${token}`;

  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(
      `UPDATE moderation_cases
       SET status = 'superseded', resolved_at = ?
       WHERE pet_id = ? AND status = 'open'`,
    ).bind(now, pet.id),
    env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, ?, ?, 'open', ?, ?)`,
    ).bind(
      caseId,
      pet.id,
      kind,
      await hashToken(token),
      now,
      now + REVIEW_LIFETIME_MS,
    ),
  ]);

  const safeName = escapeHtml(pet.nickname);
  const safeReason = escapeHtml(reason);
  await env.REVIEW_EMAIL.send({
    to: env.REVIEW_DESTINATION,
    from: {
      email: env.REVIEW_SENDER,
      name: 'Pet Clicker Review',
    },
    subject: `${kind === 'report' ? 'Reported' : 'Pending'} pet: ${pet.nickname}`,
    text:
      `Pet "${pet.nickname}" needs review.\n\n` +
      `Reason: ${reason}\n\nOpen the one-time review link:\n${reviewUrl}\n\n` +
      'The link expires in seven days.',
    html:
      `<h1>Pet review needed</h1><p><strong>${safeName}</strong></p>` +
      `<p>${safeReason}</p><p><a href="${reviewUrl}">Open review</a></p>` +
      '<p>This one-time link expires in seven days.</p>',
  });
}

export async function processModerationMessage(
  message: ModerationQueueMessage,
  env: Env,
): Promise<void> {
  const pet = await petById(message.petId, env);
  if (!pet || pet.status === 'deleted' || pet.status === 'expired') {
    return;
  }
  if (
    (message.type === 'upload' &&
      pet.status !== 'pending' &&
      pet.status !== 'review') ||
    (message.type === 'report' &&
      pet.status !== 'approved' &&
      pet.status !== 'review')
  ) {
    return;
  }

  let result: ModerationResult;
  if (!isAiModerationEnabled(env)) {
    result = {
      decision: 'review',
      reason:
        message.type === 'report'
          ? 'A visitor reported this pet.'
          : 'Every submission is reviewed by a person.',
    };
  } else {
    try {
      result = await runModeration(pet, env);
    } catch (error) {
      result = {
        decision: 'review',
        reason: 'Automated moderation was unavailable.',
      };
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'pet_moderation_failed',
          petId: pet.id,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  if (message.type === 'upload') {
    if (result.decision === 'approve') {
      await approvePet(pet, env);
      return;
    }
    if (result.decision === 'reject') {
      await rejectPet(pet, result.reason, env);
      return;
    }

    await env.COMMUNITY_DB.prepare(
      `UPDATE pets SET status = 'review', moderation_message = ? WHERE id = ?`,
    )
      .bind(result.reason, pet.id)
      .run();
    if (pet.status !== 'review') {
      recordProductEvent(env, 'pet_sent_to_review', {
        source: 'upload',
      });
    }
    await sendReviewEmail(pet, 'upload', result.reason, env);
    return;
  }

  if (message.reportId) {
    await env.COMMUNITY_DB.prepare(
      `UPDATE reports SET status = 'reviewed', resolved_at = ? WHERE id = ?`,
    )
      .bind(Date.now(), message.reportId)
      .run();
  }

  if (result.decision !== 'approve') {
    await env.COMMUNITY_DB.prepare(
      `UPDATE pets SET status = 'review', moderation_message = ? WHERE id = ?`,
    )
      .bind(result.reason, pet.id)
      .run();
    if (pet.status !== 'review') {
      recordProductEvent(env, 'pet_sent_to_review', {
        source: 'report',
      });
    }
  }
  await sendReviewEmail(pet, 'report', result.reason, env);
}

