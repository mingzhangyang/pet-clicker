import type {
  ModerationQueueMessage,
  PetUploadResponse,
  PublicPetLocation,
} from '../../shared/types';
import {validatePetText} from '../../shared/pet-validation';
import {isFlagEnabled} from '../feature-flags';
import {jsonError, methodNotAllowed, noStoreJson} from '../http';
import {locationById} from '../locations';
import {recordProductEvent} from '../product-analytics';
import {
  bearerToken,
  hashToken,
  ownerFromRequest,
  randomToken,
  verifyTurnstile,
} from './auth';
import {requireCommunity} from './config';
import {
  deletePetObjects,
  r2ImageResponse,
  transformImage,
} from './images';
import {currentOwnedPet, ownedPet} from './pet-store';
import {invalidatePublicPet} from './public-state';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_IMAGE_BYTES + 256 * 1024;

class UploadTooLargeError extends Error {}

function normalizeText(
  value: string | File | null,
  field: 'nickname' | 'bio',
): string | null {
  if (typeof value !== 'string') {
    return field === 'bio' ? '' : null;
  }
  const result = validatePetText(value, field);
  return result.ok ? result.value : null;
}

async function readLimitedFormData(
  request: Request,
  maximumBytes: number,
): Promise<{ok: true; form: FormData} | {ok: false; reason: 'too-large' | 'invalid'}> {
  const declared = request.headers.get('Content-Length');
  if (declared !== null) {
    const contentLength = Number(declared);
    if (
      !Number.isFinite(contentLength) ||
      contentLength <= 0 ||
      contentLength > maximumBytes
    ) {
      return {ok: false, reason: 'too-large'};
    }
  }
  if (!request.body) {
    return {ok: false, reason: 'invalid'};
  }

  let totalBytes = 0;
  let exceeded = false;
  const limiter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      totalBytes += chunk.byteLength;
      if (totalBytes > maximumBytes) {
        exceeded = true;
        controller.error(new UploadTooLargeError('Upload too large'));
        return;
      }
      controller.enqueue(chunk);
    },
  });

  try {
    const form = await new Response(request.body.pipeThrough(limiter), {
      headers: request.headers,
    }).formData();
    return {ok: true, form};
  } catch (error) {
    if (exceeded || error instanceof UploadTooLargeError) {
      return {ok: false, reason: 'too-large'};
    }
    return {ok: false, reason: 'invalid'};
  }
}

interface ParsedUpload {
  nickname: string;
  bio: string;
  image: File;
  location: PublicPetLocation | null;
}

async function parsePetUpload(
  request: Request,
  env: Env,
): Promise<ParsedUpload | Response> {
  if (!request.headers.get('Content-Type')?.includes('multipart/form-data')) {
    return jsonError('Content-Type must be multipart/form-data', 415);
  }
  const body = await readLimitedFormData(request, MAX_MULTIPART_BYTES);
  if (body.ok === false) {
    return body.reason === 'too-large'
      ? jsonError('Upload must be smaller than 10 MB', 413)
      : jsonError('Invalid pet upload', 400);
  }

  const form = body.form;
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
  if (
    !(await verifyTurnstile(turnstileToken, env, {
      remoteIp: request.headers.get('CF-Connecting-IP'),
      expectedAction: 'upload',
    }))
  ) {
    return jsonError('Human verification failed', 403);
  }
  return {nickname, bio, image, location};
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
  const parsed = await parsePetUpload(request, env);
  if (parsed instanceof Response) return parsed;
  const {nickname, bio, image, location} = parsed;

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
    return jsonError('Choose a valid JPEG, PNG, or WebP image', 400);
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
