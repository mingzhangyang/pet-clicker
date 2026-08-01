import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import {beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {
  capturePetStatsMonthly,
  previousMonthWindow,
  suppressSmallLocations,
} from '../worker/pet-stats';

beforeAll(async () => {
  const testEnv = env as typeof env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  };
  await applyD1Migrations(env.COMMUNITY_DB, testEnv.TEST_MIGRATIONS);
});

beforeEach(async () => {
  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare('DELETE FROM pets'),
    env.COMMUNITY_DB.prepare('DELETE FROM owners'),
    env.COMMUNITY_DB.prepare('DELETE FROM pet_stats_monthly'),
  ]);
});

interface SeedLocation {
  id: string;
  city: string;
  region: string;
  countryCode: string;
  lat: number;
  lng: number;
}

const TOKYO: SeedLocation = {
  id: 'geonames:1850147',
  city: 'Tokyo',
  region: 'Tokyo',
  countryCode: 'JP',
  lat: 35.5,
  lng: 139.5,
};

const REYKJAVIK: SeedLocation = {
  id: 'geonames:3413829',
  city: 'Reykjavik',
  region: 'Capital Region',
  countryCode: 'IS',
  lat: 64.0,
  lng: -22.0,
};

async function seedPet(options: {
  status?: 'approved' | 'pending';
  location?: SeedLocation;
  publishedAt?: number;
  expiresAt?: number;
  affection?: number;
}) {
  const ownerId = crypto.randomUUID();
  const petId = crypto.randomUUID();
  const now = Date.now();
  const status = options.status ?? 'approved';

  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).bind(ownerId, crypto.randomUUID(), now, now),
    env.COMMUNITY_DB.prepare(
      `INSERT INTO pets (
        id, owner_id, image_key, nickname, bio, status, pet_count, random_key,
        created_at, published_at, expires_at, location_id, location_label,
        location_city, location_region, location_country_code, location_lat,
        location_lng
      ) VALUES (?, ?, ?, 'Mochi', '', ?, ?, 0.5, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      petId,
      ownerId,
      `pets/${petId}.webp`,
      status,
      options.affection ?? 0,
      now,
      options.publishedAt ?? now,
      options.expiresAt ?? now + 86_400_000,
      options.location?.id ?? null,
      options.location ? `${options.location.city}` : null,
      options.location?.city ?? null,
      options.location?.region ?? null,
      options.location?.countryCode ?? null,
      options.location?.lat ?? null,
      options.location?.lng ?? null,
    ),
  ]);
}

function censusRow(overrides: Partial<Parameters<typeof suppressSmallLocations>[0][number]>) {
  return {
    location_id: 'geonames:1',
    country_code: 'JP',
    city: 'Tokyo',
    region: 'Tokyo',
    lat: 35.5,
    lng: 139.5,
    public_pets: 5,
    published_in_month: 2,
    affection_total: 100,
    ...overrides,
  };
}

describe('previousMonthWindow', () => {
  it('describes the month that just ended', () => {
    const window = previousMonthWindow(Date.UTC(2026, 8, 1, 4, 7));
    expect(window.month).toBe('2026-08');
    expect(window.startMs).toBe(Date.UTC(2026, 7, 1));
    expect(window.endMs).toBe(Date.UTC(2026, 8, 1));
  });

  it('rolls back across the new year', () => {
    const window = previousMonthWindow(Date.UTC(2027, 0, 1, 4, 7));
    expect(window.month).toBe('2026-12');
    expect(window.startMs).toBe(Date.UTC(2026, 11, 1));
    expect(window.endMs).toBe(Date.UTC(2027, 0, 1));
  });
});

describe('suppressSmallLocations', () => {
  it('keeps locations at or above the minimum cell size', () => {
    const rows = suppressSmallLocations([censusRow({public_pets: 3})]);
    expect(rows).toHaveLength(1);
    expect(rows[0].city).toBe('Tokyo');
  });

  it('folds a thin location into its country bucket', () => {
    const rows = suppressSmallLocations([
      censusRow({location_id: 'geonames:1', city: 'Reykjavik', public_pets: 1}),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      location_id: '',
      country_code: 'JP',
      city: '',
      lat: null,
      lng: null,
      public_pets: 1,
    });
  });

  it('sums several thin locations from the same country into one bucket', () => {
    const rows = suppressSmallLocations([
      censusRow({location_id: 'geonames:1', public_pets: 1, affection_total: 10, published_in_month: 1}),
      censusRow({location_id: 'geonames:2', public_pets: 2, affection_total: 20, published_in_month: 1}),
      censusRow({location_id: 'geonames:3', public_pets: 4, affection_total: 40, published_in_month: 3}),
    ]);
    const bucket = rows.find((row) => row.location_id === '');
    expect(rows).toHaveLength(2);
    expect(bucket).toMatchObject({
      public_pets: 3,
      affection_total: 30,
      published_in_month: 2,
    });
  });

  it('gathers pets with no location into the country-less bucket', () => {
    const rows = suppressSmallLocations([
      censusRow({location_id: '', country_code: '', city: '', region: '', public_pets: 9}),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({location_id: '', country_code: '', public_pets: 9});
  });
});

describe('capturePetStatsMonthly', () => {
  it('counts public pets per location and totals their affection', async () => {
    for (let index = 0; index < 3; index += 1) {
      await seedPet({location: TOKYO, affection: 10});
    }
    await capturePetStatsMonthly(env, Date.now());

    const rows = await env.COMMUNITY_DB.prepare(
      'SELECT * FROM pet_stats_monthly',
    ).all<{city: string; public_pets: number; affection_total: number; lat: number}>();

    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toMatchObject({
      city: 'Tokyo',
      country_code: 'JP',
      public_pets: 3,
      affection_total: 30,
      lat: 35.5,
    });
  });

  it('leaves no city name on disk for a location with a single pet', async () => {
    await seedPet({location: REYKJAVIK, affection: 5});
    await capturePetStatsMonthly(env, Date.now());

    const rows = await env.COMMUNITY_DB.prepare(
      'SELECT city, location_id, country_code, public_pets FROM pet_stats_monthly',
    ).all<{city: string; location_id: string; country_code: string}>();

    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toMatchObject({
      city: '',
      location_id: '',
      country_code: 'IS',
      public_pets: 1,
    });
  });

  it('ignores pets that are not public', async () => {
    await seedPet({location: TOKYO, status: 'pending'});
    await seedPet({location: TOKYO, expiresAt: Date.now() - 1_000});
    const census = await capturePetStatsMonthly(env, Date.now());

    expect(census.publicPets).toBe(0);
  });

  it('counts only pets first published during the reported month', async () => {
    const scheduledTime = Date.UTC(2026, 8, 1, 4, 7);
    const duringAugust = Date.UTC(2026, 7, 15);
    const duringJuly = Date.UTC(2026, 6, 15);
    for (const publishedAt of [duringAugust, duringAugust, duringJuly]) {
      await seedPet({
        location: TOKYO,
        publishedAt,
        expiresAt: scheduledTime + 86_400_000,
      });
    }

    const census = await capturePetStatsMonthly(env, scheduledTime);
    const row = await env.COMMUNITY_DB.prepare(
      'SELECT month, public_pets, published_in_month FROM pet_stats_monthly',
    ).first<{month: string; public_pets: number; published_in_month: number}>();

    expect(census.month).toBe('2026-08');
    expect(row).toMatchObject({
      month: '2026-08',
      public_pets: 3,
      published_in_month: 2,
    });
  });

  it('replaces a month wholesale when it runs again', async () => {
    const scheduledTime = Date.UTC(2026, 8, 1, 4, 7);
    for (let index = 0; index < 3; index += 1) {
      await seedPet({location: TOKYO, expiresAt: scheduledTime + 86_400_000});
    }
    await capturePetStatsMonthly(env, scheduledTime);

    await env.COMMUNITY_DB.prepare('DELETE FROM pets').run();
    for (let index = 0; index < 4; index += 1) {
      await seedPet({location: REYKJAVIK, expiresAt: scheduledTime + 86_400_000});
    }
    await capturePetStatsMonthly(env, scheduledTime);

    const rows = await env.COMMUNITY_DB.prepare(
      'SELECT country_code, public_pets FROM pet_stats_monthly',
    ).all<{country_code: string; public_pets: number}>();

    expect(rows.results).toEqual([{country_code: 'IS', public_pets: 4}]);
  });

  it('keeps months captured earlier', async () => {
    await seedPet({location: TOKYO, expiresAt: Date.UTC(2026, 9, 1)});
    await capturePetStatsMonthly(env, Date.UTC(2026, 8, 1, 4, 7));
    await capturePetStatsMonthly(env, Date.UTC(2026, 7, 1, 4, 7));

    const months = await env.COMMUNITY_DB.prepare(
      'SELECT DISTINCT month FROM pet_stats_monthly ORDER BY month',
    ).all<{month: string}>();

    expect(months.results.map((row) => row.month)).toEqual(['2026-07', '2026-08']);
  });
});
