/**
 * The monthly community census.
 *
 * `cleanupExpiredPets` deletes pet rows outright once they expire, so D1 only
 * ever describes the last 90 days and the site has no way to say anything about
 * its own past. This job writes one aggregate row per location per month into
 * `pet_stats_monthly`, which is never reaped, so that history accumulates from
 * the first run onwards.
 *
 * Nothing here reads a nickname, bio, image key, pet id, or owner id: the
 * census is counts only, which is what makes keeping it past the 90-day
 * lifetime of the pets it counted acceptable.
 */

const D1_PARAM_LIMIT = 100;

/**
 * Locations with fewer than this many public pets are folded into a
 * country-level bucket instead of being stored as a city row.
 *
 * The live map at `/api/pets/map` already publishes per-city counts, so this is
 * not about what is visible today -- it is about what stays on disk forever. A
 * city row reading "1 pet" would still be sitting in the archive years after
 * that pet expired and its owner's right to delete it stopped meaning anything,
 * and in a small town a single-pet row is close enough to a person to be worth
 * not keeping. Country rows are left unsuppressed: a country and a month, with
 * no other attribute, does not narrow anyone down.
 */
const MIN_LOCATION_CELL = 3;

interface CensusRow {
  location_id: string;
  country_code: string;
  city: string;
  region: string;
  lat: number | null;
  lng: number | null;
  public_pets: number;
  published_in_month: number;
  affection_total: number;
}

interface MonthWindow {
  month: string;
  startMs: number;
  endMs: number;
}

/**
 * The census runs on the first of the month and describes the month that just
 * ended, so a run on 1 September reports August.
 */
export function previousMonthWindow(now: number): MonthWindow {
  const clock = new Date(now);
  const endMs = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), 1);
  // Month -1 rolls the year back on its own, so January needs no special case.
  const startMs = Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth() - 1, 1);
  const start = new Date(startMs);
  const month = `${start.getUTCFullYear()}-${String(
    start.getUTCMonth() + 1,
  ).padStart(2, '0')}`;
  return {month, startMs, endMs};
}

/**
 * Folds locations under `MIN_LOCATION_CELL` into their country's bucket.
 *
 * The bucket is keyed by country alone, so it also absorbs the pets whose
 * owners shared no city -- a row with an empty city means "somewhere in this
 * country" and deliberately does not distinguish the two cases. Pets with no
 * location at all land in the single bucket whose country is empty too.
 */
export function suppressSmallLocations(rows: CensusRow[]): CensusRow[] {
  const kept: CensusRow[] = [];
  const buckets = new Map<string, CensusRow>();

  for (const row of rows) {
    if (row.location_id !== '' && row.public_pets >= MIN_LOCATION_CELL) {
      kept.push(row);
      continue;
    }
    const bucket = buckets.get(row.country_code) ?? {
      location_id: '',
      country_code: row.country_code,
      city: '',
      region: '',
      lat: null,
      lng: null,
      public_pets: 0,
      published_in_month: 0,
      affection_total: 0,
    };
    bucket.public_pets += row.public_pets;
    bucket.published_in_month += row.published_in_month;
    bucket.affection_total += row.affection_total;
    buckets.set(row.country_code, bucket);
  }

  return [...kept, ...buckets.values()];
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let offset = 0; offset < items.length; offset += size) {
    chunks.push(items.slice(offset, offset + size));
  }
  return chunks;
}

export async function capturePetStatsMonthly(
  env: Env,
  scheduledTime: number,
): Promise<{month: string; locations: number; publicPets: number}> {
  const {month, startMs, endMs} = previousMonthWindow(scheduledTime);
  const capturedAt = Date.now();

  // `public_pets` and `affection_total` are read at capture time rather than as
  // of the month boundary, because expired pets are already gone and cannot be
  // counted retroactively. `published_in_month` misses pets that were published
  // during the month and then deleted by their owner before the census ran, so
  // it is a floor rather than an exact count of what went up that month.
  const census = await env.COMMUNITY_DB.prepare(
    `SELECT
       COALESCE(location_id, '') AS location_id,
       COALESCE(location_country_code, '') AS country_code,
       COALESCE(location_city, '') AS city,
       COALESCE(location_region, '') AS region,
       MAX(location_lat) AS lat,
       MAX(location_lng) AS lng,
       COUNT(*) AS public_pets,
       COALESCE(SUM(pet_count), 0) AS affection_total,
       SUM(
         CASE WHEN published_at >= ? AND published_at < ? THEN 1 ELSE 0 END
       ) AS published_in_month
     FROM pets
     WHERE status = 'approved' AND expires_at > ?
     GROUP BY location_id, country_code, city, region`,
  )
    .bind(startMs, endMs, capturedAt)
    .all<CensusRow>();

  const rows = suppressSmallLocations(census.results);

  // The month is rewritten wholesale so a re-run replaces its snapshot instead
  // of leaving rows behind for locations that no longer have public pets.
  const statements = [
    env.COMMUNITY_DB.prepare(
      'DELETE FROM pet_stats_monthly WHERE month = ?',
    ).bind(month),
  ];
  for (const batch of chunk(rows, Math.floor(D1_PARAM_LIMIT / 11))) {
    statements.push(
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pet_stats_monthly (
           month, location_id, country_code, city, region, lat, lng,
           public_pets, published_in_month, affection_total, captured_at
         ) VALUES ${batch
           .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
           .join(', ')}`,
      ).bind(
        ...batch.flatMap((row) => [
          month,
          row.location_id,
          row.country_code,
          row.city,
          row.region,
          row.lat,
          row.lng,
          row.public_pets,
          row.published_in_month,
          row.affection_total,
          capturedAt,
        ]),
      ),
    );
  }
  await env.COMMUNITY_DB.batch(statements);

  return {
    month,
    locations: rows.length,
    publicPets: rows.reduce((total, row) => total + row.public_pets, 0),
  };
}
