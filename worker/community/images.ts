import type {PetResponse} from '../../shared/types';
import {jsonError, methodNotAllowed} from '../http';
import {chunkItems} from '../storage-batches';
import {requireCommunity} from './config';
import {publicPetRow, publicPetSummary} from './pet-store';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 20_000;
// R2 accepts at most 1000 keys per delete call.
const R2_DELETE_BATCH = 1_000;
const SHARE_IMAGE_CACHE_SECONDS = 300;
const PUBLIC_IMAGE_CACHE_SECONDS = 300;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export async function transformImage(file: File, env: Env): Promise<ReadableStream> {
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

export async function deletePetObjects(env: Env, keys: string[]): Promise<void> {
  for (const batch of chunk(keys, R2_DELETE_BATCH)) {
    await env.PET_IMAGES.delete(batch);
  }
}

export function r2ImageResponse(object: R2ObjectBody | null): Response {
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
  // Normalize the cache key so arbitrary query parameters cannot bust the edge
  // cache or evade `invalidatePublicPet`'s purge URL.
  const cache = caches.default;
  const cacheUrl = new URL(
    `/api/pets/${encodeURIComponent(petId)}/image`,
    request.url,
  );
  const cacheKey = new Request(cacheUrl, {method: 'GET'});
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
  // Normalize the cache key so query parameters cannot bypass the shared cache
  // (avoiding extra billed Images transforms) or evade `invalidatePublicPet`.
  const cache = caches.default;
  const cacheUrl = new URL(
    `/api/pets/${encodeURIComponent(petId)}/share-image`,
    request.url,
  );
  const cacheKey = new Request(cacheUrl, {method: 'GET'});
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
