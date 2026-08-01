import type {
  CommunityConfig,
  ModerationQueueMessage,
  OwnedPet,
  PetMapResponse,
  PetResponse,
  PetStatus,
  PetSummary,
  PetUploadResponse,
  PublicPetLocation,
  ReportReason,
  ReviewDecision,
  ReviewSession,
} from '../shared/types';
import {GLOBAL_OBJECT_NAME} from './click-object';
import {isFlagEnabled} from './feature-flags';
import {locationById} from './locations';
import {recordProductEvent} from './product-analytics';
import {readLimitedJson} from './request-body';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_IMAGE_BYTES + 256 * 1024;
const MAX_IMAGE_DIMENSION = 20_000;
const PUBLIC_LIFETIME_MS = 90 * 24 * 60 * 60 * 1_000;
const REVIEW_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;
// R2 accepts at most 1000 keys per delete call.
const R2_DELETE_BATCH = 1_000;
// D1 accepts at most 100 bound parameters per statement.
const D1_PARAM_LIMIT = 100;
// Replacing a pet also leaves a row to reap, so a sweep has to keep up with the
// upload rate rather than only with 90-day expiries. One nightly run drains up to
// CLEANUP_BATCH * CLEANUP_MAX_ROUNDS pets; the ceiling keeps a large backlog from
// running the cron invocation out of time, and the rest goes the following night.
const CLEANUP_BATCH = 500;
const CLEANUP_MAX_ROUNDS = 10;
// An upload that is not referenced by D1 after a full day can only be debris
// from a request that stopped between the R2 put and the D1 batch.
const ORPHAN_IMAGE_GRACE_MS = 24 * 60 * 60 * 1_000;
const ORPHAN_SCAN_MAX_PAGES = 10;
// Share cards are billed image transforms, so repeat requests are served from cache.
const SHARE_IMAGE_CACHE_SECONDS = 300;
const PUBLIC_IMAGE_CACHE_SECONDS = 300;
const MAX_REPORT_JSON_BYTES = 4_096;
const MAX_REVIEW_JSON_BYTES = 1_024;
const AI_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct' as const;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const REPORT_REASONS = new Set<ReportReason>([
  'not-a-pet',
  'sexual',
  'violent',
  'hate',
  'personal-information',
  'spam',
  'other',
]);
const URL_OR_HANDLE_PATTERN =
  /(?:https?:\/\/|www\.|(?:^|\s)@[a-z0-9_]{2,})/iu;

interface OwnerRow {
  id: string;
  token_hash: string;
}

interface PetRow {
  id: string;
  owner_id: string;
  replaces_pet_id: string | null;
  image_key: string;
  nickname: string;
  bio: string;
  status: PetStatus | 'deleted';
  moderation_message: string | null;
  pet_count: number;
  created_at: number;
  published_at: number | null;
  expires_at: number | null;
  location_id: string | null;
  location_label: string | null;
  location_city: string | null;
  location_region: string | null;
  location_country_code: string | null;
  location_lat: number | null;
  location_lng: number | null;
}

interface ReviewRow extends PetRow {
  case_id: string;
  case_kind: 'upload' | 'report';
  case_expires_at: number;
}

interface TurnstileResponse {
  success: boolean;
}

interface ModerationResult {
  decision: 'approve' | 'reject' | 'review';
  reason: string;
}

function jsonError(error: string, status: number, headers?: HeadersInit) {
  return Response.json(
    {error},
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        ...headers,
      },
    },
  );
}

function methodNotAllowed(allow: string) {
  return jsonError('Method not allowed', 405, {Allow: allow});
}

function noStoreJson(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {'Cache-Control': 'no-store'},
  });
}

function isCommunityEnabled(env: Env): boolean {
  return isFlagEnabled(env.COMMUNITY_PETS_ENABLED);
}

/**
 * Automated pre-screening. While this is off every submission and report goes
 * straight to a human reviewer, so the privacy policy and terms must describe
 * human review as the rule rather than the exception.
 */
function isAiModerationEnabled(env: Env): boolean {
  return isFlagEnabled(env.AI_MODERATION_ENABLED);
}

function requireCommunity(env: Env): Response | null {
  return isCommunityEnabled(env)
    ? null
    : jsonError('Community pets are not available', 503);
}

function timestampToIso(timestamp: number | null): string | null {
  return timestamp === null ? null : new Date(timestamp).toISOString();
}

function publicImageUrl(petId: string): string {
  return `/api/pets/${encodeURIComponent(petId)}/image`;
}

function rowLocation(row: PetRow): PublicPetLocation | null {
  return row.location_id &&
    row.location_label &&
    row.location_city &&
    row.location_country_code &&
    row.location_lat !== null &&
    row.location_lng !== null
    ? {
        id: row.location_id,
        label: row.location_label,
        city: row.location_city,
        region: row.location_region,
        countryCode: row.location_country_code,
        lat: row.location_lat,
        lng: row.location_lng,
      }
    : null;
}

function petSummary(row: PetRow): PetSummary {
  return {
    id: row.id,
    nickname: row.nickname,
    bio: row.bio,
    imageUrl: publicImageUrl(row.id),
    petCount: row.pet_count,
    expiresAt: timestampToIso(row.expires_at),
    location: rowLocation(row),
  };
}

async function publicPetRow(
  petId: string,
  env: Env,
): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare(
    `SELECT *
     FROM pets
     WHERE id = ? AND status = 'approved' AND expires_at > ?`,
  )
    .bind(petId, Date.now())
    .first<PetRow>();
}

export async function publicPetSummary(
  petId: string,
  env: Env,
): Promise<PetSummary | null> {
  const pet = await publicPetRow(petId, env);
  return pet ? petSummary(pet) : null;
}

function ownedPet(row: PetRow): OwnedPet {
  return {
    ...petSummary(row),
    imageUrl: '/api/my-pet/image',
    status: row.status === 'deleted' ? 'expired' : row.status,
    moderationMessage: row.moderation_message,
  };
}

function normalizeText(
  value: string | File | null,
  field: 'nickname' | 'bio',
): string | null {
  if (typeof value !== 'string') {
    return field === 'bio' ? '' : null;
  }

  const normalized = value.replace(/\s+/gu, ' ').trim();
  const maxLength = field === 'nickname' ? 30 : 160;

  if (
    (field === 'nickname' && normalized.length === 0) ||
    normalized.length > maxLength ||
    /[\u0000-\u001f\u007f]/u.test(normalized) ||
    URL_OR_HANDLE_PATTERN.test(normalized)
  ) {
    return null;
  }

  return normalized;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 32_768;
  let binary = '';

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }

  return btoa(binary);
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return null;
  }

  const token = authorization.slice('Bearer '.length);
  return /^[0-9a-f]{64}$/u.test(token) ? token : null;
}

async function ownerFromRequest(
  request: Request,
  env: Env,
): Promise<OwnerRow | null> {
  const token = bearerToken(request);
  if (!token) {
    return null;
  }

  return env.COMMUNITY_DB.prepare(
    'SELECT id, token_hash FROM owners WHERE token_hash = ?',
  )
    .bind(await hashToken(token))
    .first<OwnerRow>();
}

async function verifyTurnstile(
  token: string,
  env: Env,
): Promise<boolean> {
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET) {
    return false;
  }

  const body = new FormData();
  body.set('secret', env.TURNSTILE_SECRET);
  body.set('response', token);
  body.set('idempotency_key', crypto.randomUUID());

  const response = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {method: 'POST', body},
  );
  if (!response.ok) {
    return false;
  }

  const result: unknown = await response.json();
  return (
    typeof result === 'object' &&
    result !== null &&
    (result as TurnstileResponse).success === true
  );
}

async function transformImage(file: File, env: Env): Promise<ReadableStream> {
  if (
    !ALLOWED_IMAGE_TYPES.has(file.type) ||
    file.size <= 0 ||
    file.size > MAX_IMAGE_BYTES
  ) {
    throw new Error('invalid_image');
  }

  const info = await env.IMAGES.info(file.stream());
  if (
    info.format === 'image/svg+xml' ||
    !('width' in info) ||
    info.width <= 0 ||
    info.height <= 0 ||
    info.width > MAX_IMAGE_DIMENSION ||
    info.height > MAX_IMAGE_DIMENSION
  ) {
    throw new Error('invalid_image');
  }

  const transformed = await env.IMAGES.input(file.stream())
    .transform({width: 1024, height: 1024, fit: 'scale-down'})
    .output({format: 'image/webp', quality: 82, anim: false});

  return transformed.image();
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let offset = 0; offset < items.length; offset += size) {
    chunks.push(items.slice(offset, offset + size));
  }
  return chunks;
}

async function deletePetObjects(env: Env, keys: string[]): Promise<void> {
  for (const batch of chunk(keys, R2_DELETE_BATCH)) {
    await env.PET_IMAGES.delete(batch);
  }
}

async function currentOwnedPet(
  ownerId: string,
  env: Env,
): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare(
    `SELECT *
     FROM pets
     WHERE owner_id = ?
       AND status IN ('pending', 'review', 'approved', 'rejected')
     ORDER BY created_at DESC
     LIMIT 1`,
  )
    .bind(ownerId)
    .first<PetRow>();
}

export function communityConfig(env: Env): CommunityConfig {
  return {
    communityEnabled: isCommunityEnabled(env),
    petLocationsEnabled:
      isCommunityEnabled(env) && isFlagEnabled(env.PET_LOCATIONS_ENABLED),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY,
  };
}

export async function handlePetUpload(
  request: Request,
  env: Env,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) {
    return unavailable;
  }
  if (request.method !== 'POST') {
    return methodNotAllowed('POST');
  }
  if (!request.headers.get('Content-Type')?.includes('multipart/form-data')) {
    return jsonError('Content-Type must be multipart/form-data', 415);
  }

  const contentLength = Number(request.headers.get('Content-Length'));
  if (
    !Number.isFinite(contentLength) ||
    contentLength <= 0 ||
    contentLength > MAX_MULTIPART_BYTES
  ) {
    return jsonError('Upload must be smaller than 10 MB', 413);
  }

  const form = await request.formData();
  const nickname = normalizeText(form.get('nickname'), 'nickname');
  const bio = normalizeText(form.get('bio'), 'bio');
  const image = form.get('image');
  const turnstileToken = form.get('turnstileToken');
  const locationIdValue = form.get('locationId');
  const locationId =
    typeof locationIdValue === 'string' ? locationIdValue.trim() : '';
  const location = locationId ? locationById(locationId) : null;

  if (
    nickname === null ||
    bio === null ||
    !(image instanceof File) ||
    typeof turnstileToken !== 'string' ||
    form.get('publishConsent') !== 'true'
  ) {
    return jsonError('Invalid pet upload', 400);
  }
  if (
    locationId &&
    (!isFlagEnabled(env.PET_LOCATIONS_ENABLED) ||
      form.get('locationConsent') !== 'true' ||
      !location)
  ) {
    return jsonError('Invalid approximate pet location', 400);
  }
  if (!(await verifyTurnstile(turnstileToken, env))) {
    return jsonError('Human verification failed', 403);
  }

  let owner = await ownerFromRequest(request, env);
  const providedOwnerToken = bearerToken(request);
  if (providedOwnerToken && !owner) {
    return jsonError('Invalid owner token', 401);
  }

  const newOwnerToken = owner ? null : randomToken();
  const ownerId = owner?.id ?? crypto.randomUUID();
  const now = Date.now();
  const petId = crypto.randomUUID();
  const imageKey = `pets/${petId}.webp`;

  let transformed: ReadableStream;
  try {
    transformed = await transformImage(image, env);
  } catch {
    return jsonError('Choose a valid JPEG, PNG, WebP, or GIF image', 400);
  }

  // `id` and `status` are read alongside the key so the rollback below can put a
  // superseded submission back exactly as it was.
  const stalePending = owner
    ? await env.COMMUNITY_DB.prepare(
        `SELECT id, image_key, status
         FROM pets
         WHERE owner_id = ? AND status IN ('pending', 'review')`,
      )
        .bind(owner.id)
        .all<{id: string; image_key: string; status: 'pending' | 'review'}>()
    : null;

  // Superseding the previous submission runs inside the insert batch below, so a
  // failed insert cannot leave the owner with neither the old pet nor the new one.
  const supersedeStatements =
    owner && stalePending?.results.length
      ? [
          env.COMMUNITY_DB.prepare(
            `UPDATE moderation_cases
             SET status = 'superseded', resolved_at = ?
             WHERE status = 'open'
               AND pet_id IN (
                 SELECT id FROM pets
                 WHERE owner_id = ? AND status IN ('pending', 'review')
               )`,
          ).bind(now, owner.id),
          env.COMMUNITY_DB.prepare(
            `UPDATE pets
             SET status = 'deleted', deleted_at = ?
             WHERE owner_id = ? AND status IN ('pending', 'review')`,
          ).bind(now, owner.id),
        ]
      : [];

  const approved = owner
    ? await env.COMMUNITY_DB.prepare(
        `SELECT id FROM pets
         WHERE owner_id = ? AND status = 'approved'
         LIMIT 1`,
      )
        .bind(owner.id)
        .first<{id: string}>()
    : null;

  await env.PET_IMAGES.put(imageKey, transformed, {
    httpMetadata: {
      contentType: 'image/webp',
      cacheControl: 'private, no-store',
    },
  });

  const ownerStatement = owner
    ? env.COMMUNITY_DB.prepare(
        'UPDATE owners SET updated_at = ? WHERE id = ?',
      ).bind(now, ownerId)
    : env.COMMUNITY_DB.prepare(
        `INSERT INTO owners (id, token_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?)`,
      ).bind(ownerId, await hashToken(newOwnerToken!), now, now);

  try {
    await env.COMMUNITY_DB.batch([
      ownerStatement,
      ...supersedeStatements,
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pets (
          id, owner_id, replaces_pet_id, image_key, nickname, bio, status,
          random_key, created_at, location_id, location_label, location_city,
          location_region, location_country_code, location_lat, location_lng
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        petId,
        ownerId,
        approved?.id ?? null,
        imageKey,
        nickname,
        bio,
        crypto.getRandomValues(new Uint32Array(1))[0] / 0xffffffff,
        now,
        location?.id ?? null,
        location?.label ?? null,
        location?.city ?? null,
        location?.region ?? null,
        location?.countryCode ?? null,
        location?.lat ?? null,
        location?.lng ?? null,
      ),
    ]);
    await env.PET_MODERATION_QUEUE.send({
      type: 'upload',
      petId,
    } satisfies ModerationQueueMessage);
  } catch (error) {
    await env.PET_IMAGES.delete(imageKey);
    // The batch may or may not have committed before this failed. Dropping the new
    // row is correct either way, and restoring the superseded submission leaves the
    // owner with the pet they had instead of with none at all. The delete goes
    // first: `pets_one_unpublished_per_owner` allows one unpublished pet per owner.
    // Both restores are guarded so they no-op when the batch never committed.
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare('DELETE FROM pets WHERE id = ?').bind(petId),
      ...(stalePending?.results ?? []).flatMap((row) => [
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
      ...(newOwnerToken
        ? [
            // The owner was created by this request and its token was never
            // returned, so nothing can ever reach it again.
            env.COMMUNITY_DB.prepare('DELETE FROM owners WHERE id = ?').bind(
              ownerId,
            ),
          ]
        : []),
    ]);
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'pet_upload_persist_failed',
        petId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return jsonError('The pet could not be submitted', 503);
  }

  // Best-effort, and deliberately outside the block above: the submission is already
  // durable, so a failed R2 delete must not roll it back. The superseded rows are
  // `status = 'deleted'`, which the cleanup sweep reaps -- images first -- anyway.
  if (stalePending?.results.length) {
    try {
      await deletePetObjects(
        env,
        stalePending.results.map((row) => row.image_key),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'stale_pet_image_cleanup_failed',
          petId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  owner ??= {
    id: ownerId,
    token_hash: await hashToken(newOwnerToken!),
  };
  const pet = await currentOwnedPet(owner.id, env);
  if (!pet) {
    return jsonError('The pet could not be loaded', 500);
  }

  const response: PetUploadResponse = {
    pet: ownedPet(pet),
    ...(newOwnerToken ? {ownerToken: newOwnerToken} : {}),
  };
  recordProductEvent(env, 'upload_accepted');
  return noStoreJson(response, 202);
}

export async function handleMyPet(
  request: Request,
  env: Env,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) {
    return unavailable;
  }

  const owner = await ownerFromRequest(request, env);
  if (!owner) {
    return jsonError('Invalid owner token', 401);
  }

  if (request.method === 'GET') {
    const pet = await currentOwnedPet(owner.id, env);
    return pet ? noStoreJson({pet: ownedPet(pet)}) : new Response(null, {status: 204});
  }

  if (request.method === 'DELETE') {
    const pets = await env.COMMUNITY_DB.prepare(
      'SELECT id, image_key FROM pets WHERE owner_id = ?',
    )
      .bind(owner.id)
      .all<{id: string; image_key: string}>();
    // Images first, then the rows that point at them, so a failed R2 delete
    // leaves a retryable state instead of unreachable objects.
    await deletePetObjects(
      env,
      pets.results.map((row) => row.image_key),
    );
    await Promise.all(
      pets.results.map((row) => invalidatePublicPet(row.id, env)),
    );
    await env.COMMUNITY_DB.prepare('DELETE FROM owners WHERE id = ?')
      .bind(owner.id)
      .run();
    return new Response(null, {status: 204});
  }

  return methodNotAllowed('GET, DELETE');
}

export async function handleMyPetImage(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }
  const owner = await ownerFromRequest(request, env);
  if (!owner) {
    return jsonError('Invalid owner token', 401);
  }
  const pet = await currentOwnedPet(owner.id, env);
  if (!pet) {
    return jsonError('Pet not found', 404);
  }
  return r2ImageResponse(await env.PET_IMAGES.get(pet.image_key));
}

export async function handleRandomPet(
  request: Request,
  env: Env,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) {
    return unavailable;
  }
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }

  const url = new URL(request.url);
  const exclude = url.searchParams.get('exclude') ?? '';
  const locationId = url.searchParams.get('location') ?? '';
  if (locationId && !locationById(locationId)) {
    return jsonError('Unknown pet location', 400);
  }
  const seed =
    crypto.getRandomValues(new Uint32Array(1))[0] / 0xffffffff;
  const query = `SELECT *
    FROM pets
    WHERE status = 'approved'
      AND expires_at > ?
      AND id != ?
      ${locationId ? 'AND location_id = ?' : ''}
      AND random_key >= ?
    ORDER BY random_key
    LIMIT 1`;
  let pet = await env.COMMUNITY_DB.prepare(query)
    .bind(
      Date.now(),
      exclude,
      ...(locationId ? [locationId] : []),
      seed,
    )
    .first<PetRow>();

  if (!pet) {
    pet = await env.COMMUNITY_DB.prepare(
      `SELECT *
       FROM pets
       WHERE status = 'approved' AND expires_at > ? AND id != ?
         ${locationId ? 'AND location_id = ?' : ''}
       ORDER BY random_key
       LIMIT 1`,
    )
      .bind(Date.now(), exclude, ...(locationId ? [locationId] : []))
      .first<PetRow>();
  }

  return pet
    ? Response.json({pet: petSummary(pet)}, {
        headers: {'Cache-Control': 'no-store'},
      })
    : new Response(null, {status: 204});
}

interface PetMapRow {
  location_id: string;
  location_label: string;
  location_city: string;
  location_region: string | null;
  location_country_code: string;
  location_lat: number;
  location_lng: number;
  pet_total: number;
  total_affection: number;
}

export async function handlePetMap(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) return unavailable;
  if (!isFlagEnabled(env.PET_LOCATIONS_ENABLED)) {
    return jsonError('Approximate pet locations are not available', 503);
  }
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }

  const cache = caches.default;
  const cacheUrl = new URL('/api/pets/map', request.url);
  const cacheKey = new Request(cacheUrl, {method: 'GET'});
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const result = await env.COMMUNITY_DB.prepare(
    `SELECT
       location_id,
       location_label,
       location_city,
       location_region,
       location_country_code,
       location_lat,
       location_lng,
       COUNT(*) AS pet_total,
       COALESCE(SUM(pet_count), 0) AS total_affection,
       MAX(published_at) AS latest_publication
     FROM pets
     WHERE status = 'approved'
       AND expires_at > ?
       AND location_id IS NOT NULL
     GROUP BY
       location_id,
       location_label,
       location_city,
       location_region,
       location_country_code,
       location_lat,
       location_lng
     ORDER BY total_affection DESC, latest_publication DESC
     LIMIT 1001`,
  )
    .bind(Date.now())
    .all<PetMapRow>();
  const truncated = result.results.length > 1_000;
  const response: PetMapResponse = {
    locations: result.results.slice(0, 1_000).map((row) => ({
      id: row.location_id,
      label: row.location_label,
      city: row.location_city,
      region: row.location_region,
      countryCode: row.location_country_code,
      lat: row.location_lat,
      lng: row.location_lng,
      petCount: row.pet_total,
      totalAffection: row.total_affection,
    })),
    truncated,
  };
  const resultResponse = Response.json(response, {
    headers: {'Cache-Control': 'public, max-age=60'},
  });
  ctx.waitUntil(cache.put(cacheKey, resultResponse.clone()));
  return resultResponse;
}

function r2ImageResponse(object: R2ObjectBody | null): Response {
  if (!object) {
    return jsonError('Image not found', 404);
  }
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'image/webp',
      'Cache-Control': 'private, no-store',
      ETag: object.httpEtag,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * Turns a fetched image into a 304 when the client already holds it.
 *
 * The comparison happens here rather than through R2's `onlyIf`, because a
 * conditional request still has to produce a full body to populate the edge
 * cache for everyone else. Trading one in-network R2 body for a cache entry that
 * serves every later visitor is the better side of that deal.
 */
function conditionalImageResponse(
  request: Request,
  response: Response,
): Response {
  const etag = response.headers.get('ETag');
  if (!etag || request.headers.get('If-None-Match') !== etag) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete('Content-Type');
  return new Response(null, {status: 304, headers});
}

function publicImageClientResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.delete('Cloudflare-CDN-Cache-Control');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function publicImageEdgeResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  // Cache API observes Cache-Control itself. The response is rewritten to the
  // browser policy on every match, so this shared TTL never reaches clients.
  headers.set('Cache-Control', `public, max-age=${PUBLIC_IMAGE_CACHE_SECONDS}`);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handlePublicPetImage(
  request: Request,
  env: Env,
  petId: string,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method !== 'GET') {
    return methodNotAllowed('GET');
  }

  // Worker responses are not cached by the CDN on their own, so without this every
  // view of every pet costs a D1 read plus an R2 GET -- and browsing shows a
  // different pet each time, which is exactly what a browser cache cannot help
  // with. The edge TTL is deliberately much shorter than the browser's one hour:
  // an unpublished pet keeps being served until the entry expires.
  const cache = caches.default;
  const cacheKey = new Request(request.url, {method: 'GET'});
  const cached = await cache.match(cacheKey);
  if (cached) {
    return conditionalImageResponse(
      request,
      publicImageClientResponse(cached),
    );
  }

  const pet = await env.COMMUNITY_DB.prepare(
    `SELECT image_key
     FROM pets
     WHERE id = ? AND status = 'approved' AND expires_at > ?`,
  )
    .bind(petId, Date.now())
    .first<{image_key: string}>();
  if (!pet) {
    return jsonError('Pet not found', 404);
  }
  const response = r2ImageResponse(await env.PET_IMAGES.get(pet.image_key));
  if (!response.ok) {
    // A missing object is never cached, so restoring it takes effect at once.
    return response;
  }
  ctx.waitUntil(
    cache.put(cacheKey, publicImageEdgeResponse(response.clone())),
  );
  return conditionalImageResponse(request, response);
}

export async function handlePublicPetDetail(
  request: Request,
  env: Env,
  petId: string,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) return unavailable;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowed('GET, HEAD');
  }

  const pet = await publicPetSummary(petId, env);
  if (!pet) {
    return jsonError('Pet not found', 404);
  }
  const response: PetResponse = {pet};
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  };
  return request.method === 'HEAD'
    ? new Response(null, {headers})
    : Response.json(response, {headers});
}

function shareImageHeaders(contentType: string): HeadersInit {
  return {
    'Cache-Control': `public, max-age=${SHARE_IMAGE_CACHE_SECONDS}`,
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
  };
}

export async function handlePetShareImage(
  request: Request,
  env: Env,
  petId: string,
  ctx: ExecutionContext,
): Promise<Response> {
  const unavailable = requireCommunity(env);
  if (unavailable) return unavailable;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return methodNotAllowed('GET, HEAD');
  }

  // The card is immutable for a given pet id -- replacing a pet mints a new one
  // -- so a short shared cache keeps the billed image transform off the request
  // path. The trade-off is that an unpublished pet can linger in social previews
  // for up to the TTL; the share page itself stops resolving immediately.
  const cache = caches.default;
  const cacheKey = new Request(request.url, {method: 'GET'});
  const cached = await cache.match(cacheKey);
  if (cached) {
    return request.method === 'HEAD'
      ? new Response(null, {headers: cached.headers})
      : cached;
  }

  const pet = await publicPetRow(petId, env);
  if (!pet) {
    return jsonError('Pet not found', 404);
  }
  if (request.method === 'HEAD') {
    if (!(await env.PET_IMAGES.head(pet.image_key))) {
      return jsonError('Image not found', 404);
    }
    return new Response(null, {headers: shareImageHeaders('image/jpeg')});
  }

  const object = await env.PET_IMAGES.get(pet.image_key);
  if (!object) {
    return jsonError('Image not found', 404);
  }

  const transformed = await env.IMAGES.input(object.body)
    .transform({
      width: 1_200,
      height: 630,
      fit: 'pad',
      background: '#020617',
    })
    .output({
      format: 'image/jpeg',
      quality: 85,
      background: '#020617',
      anim: false,
    });

  const response = new Response(transformed.image(), {
    headers: shareImageHeaders(transformed.contentType()),
  });
  // Errors are deliberately not cached, so a newly approved pet appears at once.
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

/**
 * Reads the click-relevant state of a publicly clickable pet. Clicks no longer
 * write to D1 on the request path; the global Durable Object caches this and
 * flushes accumulated counts back via {@link applyPetCountDeltas}.
 */
export async function clickablePet(
  petId: string,
  env: Env,
): Promise<{petCount: number; location: PublicPetLocation | null} | null> {
  const row = await publicPetRow(petId, env);
  return row ? {petCount: row.pet_count, location: rowLocation(row)} : null;
}

/**
 * Applies buffered click counts to D1 and reports the resulting authoritative
 * count per pet. A pet missing from the returned map is no longer approved, so
 * its buffered clicks were intentionally dropped.
 */
export async function applyPetCountDeltas(
  env: Env,
  deltas: {petId: string; delta: number}[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const pending = deltas.filter((entry) => entry.delta > 0);
  if (pending.length === 0) {
    return counts;
  }
  // Two bound parameters per statement, and D1 applies its parameter limit per
  // statement rather than per batch.
  const results = await env.COMMUNITY_DB.batch<{pet_count: number}>(
    pending.map((entry) =>
      env.COMMUNITY_DB.prepare(
        `UPDATE pets
         SET pet_count = pet_count + ?
         WHERE id = ? AND status = 'approved'
         RETURNING pet_count`,
      ).bind(entry.delta, entry.petId),
    ),
  );
  results.forEach((result, index) => {
    const row = result.results[0];
    if (row) {
      counts.set(pending[index].petId, row.pet_count);
    }
  });
  return counts;
}

/**
 * Drops a pet from the click cache so an unpublished pet stops counting before
 * its cache entry expires. Never blocks moderation: a failure only means the
 * pet keeps counting until the object refreshes it from D1.
 */
async function invalidatePublicPet(petId: string, env: Env): Promise<void> {
  try {
    const baseUrl = new URL(env.PUBLIC_BASE_URL);
    await Promise.all([
      env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).invalidatePet(petId),
      caches.default.delete(
        new Request(
          new URL(`/api/pets/${encodeURIComponent(petId)}/image`, baseUrl),
        ),
      ),
      caches.default.delete(
        new Request(
          new URL(
            `/api/pets/${encodeURIComponent(petId)}/share-image`,
            baseUrl,
          ),
        ),
      ),
    ]);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'public_pet_cache_invalidate_failed',
        petId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

/**
 * Tells connected clients that a pet went public. Never blocks moderation: the
 * owner still finds out from `/api/my-pet` on their next poll or visit, which
 * is the path that has to work anyway once the tab has been closed.
 */
async function announcePetPublished(petId: string, env: Env): Promise<void> {
  try {
    await env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).notifyPetPublished(
      petId,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'pet_published_notify_failed',
        petId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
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

async function approvePet(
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

async function rejectPet(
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

async function petById(petId: string, env: Env): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare('SELECT * FROM pets WHERE id = ?')
    .bind(petId)
    .first<PetRow>();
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
  const decision: ReviewDecision = body.decision;
  const review = await reviewFromToken(body.token, env);
  if (!review) {
    return jsonError('Review link is invalid or expired', 401);
  }

  let applied: boolean;
  if (decision === 'approve') {
    applied = await approvePet(review, env, review.case_id);
  } else {
    applied = await rejectPet(
      review,
      decision === 'remove'
        ? 'Removed after a community report.'
        : 'Not approved for public display.',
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
          OR (status IN ('pending', 'review') AND created_at <= ?)
          OR (status = 'rejected' AND deleted_at <= ?)
          OR status IN ('deleted', 'expired')
       LIMIT ?`,
    )
      .bind(now, pendingCutoff, pendingCutoff, CLEANUP_BATCH)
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
      chunk(ids, D1_PARAM_LIMIT).map((batch) =>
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
      for (const keys of chunk(candidates, D1_PARAM_LIMIT)) {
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
