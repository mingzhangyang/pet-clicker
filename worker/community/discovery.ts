import type {PetMapResponse, PublicPetLocation} from '../../shared/types';
import {GLOBAL_OBJECT_NAME} from '../click-object';
import {isFlagEnabled} from '../feature-flags';
import {jsonError, methodNotAllowed} from '../http';
import {locationById} from '../locations';
import {requireCommunity} from './config';
import {
  petSummary,
  publicPetRow,
  rowLocation,
} from './pet-store';
import type {PetRow} from './types';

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
  // Cache API entries are otherwise addressed by one permanent key. Some edge
  // runtimes keep a `max-age` response matchable longer than the browser's
  // freshness window, so make the freshness boundary part of the key as well.
  // The query is deliberately normalised here: callers cannot create an
  // unbounded set of cache variants.
  cacheUrl.search = `?v=2&window=${Math.floor(Date.now() / 60_000)}`;
  const cacheKey = new Request(cacheUrl, {method: 'GET'});
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const clicker = env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME);
  let result: D1Result<PetMapRow> | null = null;
  let mapWatermark = 0;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const before = await clicker.getMapWatermark();
    const candidate = await env.COMMUNITY_DB.prepare(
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
    const after = await clicker.getMapWatermark();
    if (before === after) {
      result = candidate;
      mapWatermark = after;
      break;
    }
  }
  if (!result) {
    throw new Error('Could not obtain a stable pet-map snapshot boundary.');
  }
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
    mapWatermark,
  };
  const resultResponse = Response.json(response, {
    headers: {'Cache-Control': 'public, max-age=60'},
  });
  ctx.waitUntil(cache.put(cacheKey, resultResponse.clone()));
  return resultResponse;
}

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
