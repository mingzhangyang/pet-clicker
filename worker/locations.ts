import type {PublicPetLocation} from '../shared/types';
import {isCoarseCoordinate} from '../shared/location';
import {isFlagEnabled} from './feature-flags';
import {jsonError, methodNotAllowed} from './http';
import {readLimitedJson} from './request-body';
import {
  LOCATION_BUCKETS,
  LOCATION_COUNTRIES,
  LOCATION_DATA_META,
  LOCATION_REGIONS,
  LOCATIONS,
  type LocationRecord,
} from './location-data.generated';

const MAX_LOCATION_DISTANCE_KM = 150;
const METRO_PREFERENCE_DISTANCE_KM = 50;
const EARTH_RADIUS_KM = 6_371;
const BUCKET_COUNT_LNG = 72;

function bucketKey(latBucket: number, lngBucket: number): string {
  return `${latBucket}:${((lngBucket % BUCKET_COUNT_LNG) + BUCKET_COUNT_LNG) % BUCKET_COUNT_LNG}`;
}

function haversineDistanceKm(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const radians = Math.PI / 180;
  const latDelta = (toLat - fromLat) * radians;
  const lngDelta = (toLng - fromLng) * radians;
  const fromLatRadians = fromLat * radians;
  const toLatRadians = toLat * radians;
  const haversine =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(fromLatRadians) *
      Math.cos(toLatRadians) *
      Math.sin(lngDelta / 2) ** 2;
  return (
    2 *
    EARTH_RADIUS_KM *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
  );
}

function publicLocation(id: string, record: LocationRecord): PublicPetLocation {
  const [city, regionIndex, countryCode, lat, lng] = record;
  const region = regionIndex >= 0 ? (LOCATION_REGIONS[regionIndex] ?? '') : '';
  const country = LOCATION_COUNTRIES[countryCode] ?? '';
  const label = [city, region && region !== city ? region : '', country]
    .filter(Boolean)
    .join(', ');
  return {
    id,
    label,
    city,
    region: region || null,
    countryCode,
    lat,
    lng,
  };
}

export function locationById(id: string): PublicPetLocation | null {
  const record = LOCATIONS[id];
  return record ? publicLocation(id, record) : null;
}

export function resolveCoarseLocation(
  lat: number,
  lng: number,
): PublicPetLocation | null {
  const bucketSize = LOCATION_DATA_META.bucketSize;
  const latBucket = Math.min(Math.floor((lat + 90) / bucketSize), 35);
  const normalizedLng = lng === 180 ? -180 : lng;
  const lngBucket = Math.min(
    Math.floor((normalizedLng + 180) / bucketSize),
    BUCKET_COUNT_LNG - 1,
  );
  const latRadius = Math.ceil(
    MAX_LOCATION_DISTANCE_KM / 111 / bucketSize,
  );
  const longitudeScale = Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.02);
  const lngRadius = Math.min(
    Math.ceil(
      MAX_LOCATION_DISTANCE_KM / 111 / longitudeScale / bucketSize,
    ),
    BUCKET_COUNT_LNG / 2,
  );

  let nearestId: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let metroId: string | null = null;
  let metroPopulation = -1;
  let metroDistance = Number.POSITIVE_INFINITY;
  for (
    let candidateLatBucket = Math.max(0, latBucket - latRadius);
    candidateLatBucket <= Math.min(35, latBucket + latRadius);
    candidateLatBucket += 1
  ) {
    for (
      let candidateLngBucket = lngBucket - lngRadius;
      candidateLngBucket <= lngBucket + lngRadius;
      candidateLngBucket += 1
    ) {
      const ids =
        LOCATION_BUCKETS[bucketKey(candidateLatBucket, candidateLngBucket)] ??
        [];
      for (const id of ids) {
        const record = LOCATIONS[id];
        if (!record) continue;
        const distance = haversineDistanceKm(lat, lng, record[3], record[4]);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestId = id;
        }
        const population = record[5];
        if (
          distance <= METRO_PREFERENCE_DISTANCE_KM &&
          (population > metroPopulation ||
            (population === metroPopulation && distance < metroDistance))
        ) {
          metroId = id;
          metroPopulation = population;
          metroDistance = distance;
        }
      }
    }
  }

  const selectedId = metroId ?? nearestId;
  return selectedId &&
    (metroId !== null || nearestDistance <= MAX_LOCATION_DISTANCE_KM)
    ? locationById(selectedId)
    : null;
}

export async function handleLocationResolve(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'POST') {
    return methodNotAllowed('POST');
  }
  if (
    env.COMMUNITY_PETS_ENABLED !== 'true' ||
    !isFlagEnabled(env.PET_LOCATIONS_ENABLED)
  ) {
    return jsonError('Approximate pet locations are not available', 503);
  }
  if (
    !request.headers
      .get('Content-Type')
      ?.toLowerCase()
      .includes('application/json')
  ) {
    return jsonError('Content-Type must be application/json', 415);
  }
  const parsed = await readLimitedJson(request, 1_024);
  if (parsed.ok === false) {
    return jsonError(
      parsed.reason === 'too-large'
        ? 'Location request is too large'
        : 'Request body must be valid JSON',
      parsed.reason === 'too-large' ? 413 : 400,
    );
  }
  const body = parsed.value;
  if (typeof body !== 'object' || body === null) {
    return jsonError('Invalid approximate location', 400);
  }
  const candidate = body as Record<string, unknown>;
  const {lat, lng} = candidate;
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !isCoarseCoordinate(lat) ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    !isCoarseCoordinate(lng)
  ) {
    return jsonError('Location must use the privacy-preserving 0.5° grid', 400);
  }

  const location = resolveCoarseLocation(lat, lng);
  return location
    ? Response.json(
        {location},
        {headers: {'Cache-Control': 'private, no-store'}},
      )
    : Response.json(
        {error: 'No nearby public city could be found'},
        {status: 404, headers: {'Cache-Control': 'private, no-store'}},
      );
}
