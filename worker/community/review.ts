import type {ReviewDecision, ReviewSession} from '../../shared/types';
import {jsonError, methodNotAllowed, noStoreJson} from '../http';
import {readLimitedJson} from '../request-body';
import {isRecord} from '../validation';
import {bearerToken, hashToken} from './auth';
import {r2ImageResponse} from './images';
import {approvePet, openReportSummary, rejectPet} from './moderation';
import type {ReviewRow} from './types';

const MAX_REVIEW_JSON_BYTES = 2_048;
const MAX_REVIEW_REASON_LENGTH = 240;

type ParsedReviewReason =
  | {ok: true; value: string | null}
  | {ok: false};

function parseReviewReason(value: unknown): ParsedReviewReason {
  if (value === undefined || value === null) {
    return {ok: true, value: null};
  }
  if (typeof value !== 'string') {
    return {ok: false};
  }
  if (/[\u0000-\u001f\u007f]/u.test(value)) {
    return {ok: false};
  }
  const normalized = value.replace(/\s+/gu, ' ').trim();
  if (normalized.length === 0) {
    return {ok: true, value: null};
  }
  if (normalized.length > MAX_REVIEW_REASON_LENGTH) {
    return {ok: false};
  }
  return {ok: true, value: normalized};
}

async function reviewFromToken(
  token: string,
  env: Env,
): Promise<ReviewRow | null> {
  if (!/^[0-9a-f]{64}$/u.test(token)) {
    return null;
  }
  return env.COMMUNITY_DB.prepare(
    `SELECT pets.*, moderation_cases.id AS case_id,
            moderation_cases.kind AS case_kind,
            moderation_cases.expires_at AS case_expires_at
     FROM moderation_cases
     JOIN pets ON pets.id = moderation_cases.pet_id
     WHERE moderation_cases.token_hash = ?
       AND moderation_cases.status = 'open'
       AND moderation_cases.expires_at > ?
       AND pets.status NOT IN ('deleted', 'expired', 'rejected')`,
  )
    .bind(await hashToken(token), Date.now())
    .first<ReviewRow>();
}

type JsonBodyResult =
  | {ok: true; body: Record<string, unknown>}
  | {ok: false; tooLarge: boolean};

async function jsonBody(request: Request): Promise<JsonBodyResult> {
  if (!request.headers.get('Content-Type')?.includes('application/json')) {
    return {ok: false, tooLarge: false};
  }
  const parsed = await readLimitedJson(request, MAX_REVIEW_JSON_BYTES);
  if (parsed.ok === false) {
    return {ok: false, tooLarge: parsed.reason === 'too-large'};
  }
  return isRecord(parsed.value)
    ? {ok: true, body: parsed.value}
    : {ok: false, tooLarge: false};
}

export async function handleReviewSession(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'POST') {
    return methodNotAllowed('POST');
  }
  const parsed = await jsonBody(request);
  if (parsed.ok === false && parsed.tooLarge) {
    return jsonError('Review request is too large', 413);
  }
  const body = parsed.ok ? parsed.body : null;
  const review =
    body && typeof body.token === 'string'
      ? await reviewFromToken(body.token, env)
      : null;
  if (!review) {
    return jsonError('Review link is invalid or expired', 401);
  }
  const reportSummary =
    review.case_kind === 'report'
      ? await openReportSummary(review.id, env)
      : undefined;
  const session: ReviewSession = {
    pet: {
      id: review.id,
      nickname: review.nickname,
      bio: review.bio,
      status: review.status === 'deleted' ? 'expired' : review.status,
      moderationMessage: review.moderation_message,
      imageUrl: '/api/review/image',
    },
    caseKind: review.case_kind,
    expiresAt: new Date(review.case_expires_at).toISOString(),
    ...(reportSummary ? {reportSummary} : {}),
  };
  return noStoreJson(session);
}

export async function handleReviewImage(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }
  const token = bearerToken(request);
  const review = token ? await reviewFromToken(token, env) : null;
  if (!review) {
    return jsonError('Review link is invalid or expired', 401);
  }
  return r2ImageResponse(await env.PET_IMAGES.get(review.image_key));
}

export async function handleReviewResolution(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'POST') {
    return methodNotAllowed('POST');
  }
  const parsed = await jsonBody(request);
  if (parsed.ok === false && parsed.tooLarge) {
    return jsonError('Review request is too large', 413);
  }
  const body = parsed.ok ? parsed.body : null;
  if (
    !body ||
    typeof body.token !== 'string' ||
    (body.decision !== 'approve' &&
      body.decision !== 'reject' &&
      body.decision !== 'remove')
  ) {
    return jsonError('Invalid review decision', 400);
  }
  const parsedReason = parseReviewReason(body.reason);
  if (!parsedReason.ok) {
    return jsonError('Invalid review reason', 400);
  }
  const customReason = parsedReason.value;
  const decision: ReviewDecision = body.decision;
  const review = await reviewFromToken(body.token, env);
  if (!review) {
    return jsonError('Review link is invalid or expired', 401);
  }

  let applied: boolean;
  if (decision === 'approve') {
    applied = await approvePet(review, env, review.case_id);
  } else {
    const defaultReason =
      decision === 'remove'
        ? 'Removed after a community report.'
        : 'Not approved for public display.';
    applied = await rejectPet(
      review,
      customReason ?? defaultReason,
      env,
      review.case_id,
      decision,
    );
  }
  if (!applied) {
    return jsonError('Review decision was already resolved', 409);
  }
  return noStoreJson({success: true, decision});
}


