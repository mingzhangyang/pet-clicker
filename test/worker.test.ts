import {env, exports} from 'cloudflare:workers';
import {
  applyD1Migrations,
  evictDurableObject,
  runInDurableObject,
} from 'cloudflare:test';
import {beforeAll, describe, expect, it} from 'vitest';
import type {
  ClickEvent,
  InitialStateEvent,
  PublicPetLocation,
} from '../shared/types';
import {coarsenCoordinates, isCoarseCoordinate} from '../shared/location';
import {INITIAL_GLOBAL_CLICKS, PetClicker} from '../worker/pet-clicker';
import {petPageMetadata, rewritePetPage} from '../worker/pet-page';

beforeAll(async () => {
  const testEnv = env as typeof env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  };
  await applyD1Migrations(env.COMMUNITY_DB, testEnv.TEST_MIGRATIONS);
});

function clickPayload() {
  return {
    eventId: crypto.randomUUID(),
    count: 1 as const,
    lat: 40.7128,
    lng: -74.006,
  };
}

function clickRequest(payload: unknown = clickPayload()): Request {
  return new Request('https://example.com/api/click', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

async function exhaustRateLimit(
  limiter: RateLimit,
  key: string,
  limit: number,
): Promise<void> {
  for (let attempt = 0; attempt < limit; attempt += 1) {
    expect(await limiter.limit({key})).toEqual({success: true});
  }
}

async function insertPet(options?: {
  ownerToken?: string;
  status?: 'pending' | 'approved' | 'review';
  location?: PublicPetLocation;
}) {
  const ownerToken = options?.ownerToken ?? crypto.randomUUID().replaceAll('-', '').repeat(2);
  const ownerId = crypto.randomUUID();
  const petId = crypto.randomUUID();
  const imageKey = `pets/${petId}.webp`;
  const now = Date.now();
  const status = options?.status ?? 'approved';

  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).bind(ownerId, await sha256(ownerToken), now, now),
    env.COMMUNITY_DB.prepare(
      `INSERT INTO pets (
        id, owner_id, image_key, nickname, bio, status, random_key,
        created_at, published_at, expires_at, location_id, location_label,
        location_city, location_region, location_country_code, location_lat,
        location_lng
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      petId,
      ownerId,
      imageKey,
      'Mochi',
      'Professional blanket inspector.',
      status,
      0.5,
      now,
      status === 'approved' ? now : null,
      status === 'approved' ? now + 86_400_000 : null,
      options?.location?.id ?? null,
      options?.location?.label ?? null,
      options?.location?.city ?? null,
      options?.location?.region ?? null,
      options?.location?.countryCode ?? null,
      options?.location?.lat ?? null,
      options?.location?.lng ?? null,
    ),
  ]);
  await env.PET_IMAGES.put(imageKey, new Uint8Array([1, 2, 3, 4]), {
    httpMetadata: {contentType: 'image/webp'},
  });

  return {ownerToken, ownerId, petId, imageKey};
}

function nextSocketMessage<T>(socket: WebSocket): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Timed out waiting for WebSocket message'));
    }, 2_000);

    socket.addEventListener(
      'message',
      (event) => {
        clearTimeout(timeout);
        try {
          resolve(JSON.parse(String(event.data)) as T);
        } catch (error) {
          reject(error);
        }
      },
      {once: true},
    );
  });
}

describe('PetClicker Durable Object', () => {
  it('initializes once and persists the exact counter across eviction', async () => {
    const stub = env.PET_CLICKER.getByName('persistence-test');

    expect(await stub.getCount()).toBe(INITIAL_GLOBAL_CLICKS);
    const click = await stub.recordClick(clickPayload());
    expect(click.globalClicks).toBe(INITIAL_GLOBAL_CLICKS + 1);

    await evictDurableObject(stub);
    expect(await stub.getCount()).toBe(INITIAL_GLOBAL_CLICKS + 1);

    await runInDurableObject(
      stub,
      async (instance: PetClicker, state) => {
        expect(instance).toBeInstanceOf(PetClicker);
        const stored = state.storage.sql
          .exec<{value: number}>(
            'SELECT value FROM counters WHERE id = 1',
          )
          .one().value;
        expect(stored).toBe(INITIAL_GLOBAL_CLICKS + 1);
      },
    );
  });

  it('does not lose concurrent increments', async () => {
    const stub = env.PET_CLICKER.getByName('concurrency-test');

    await Promise.all(
      Array.from({length: 20}, () => stub.recordClick(clickPayload())),
    );

    expect(await stub.getCount()).toBe(INITIAL_GLOBAL_CLICKS + 20);
  });
});

describe('location privacy grid', () => {
  it('coarsens browser coordinates before they leave the device', () => {
    expect(coarsenCoordinates(40.7128, -74.006)).toEqual({
      lat: 40.5,
      lng: -74,
    });
    expect(coarsenCoordinates(0, 179.9)).toEqual({lat: 0, lng: -180});
    expect(coarsenCoordinates(91, 0)).toBeNull();
    expect(isCoarseCoordinate(40.5)).toBe(true);
    expect(isCoarseCoordinate(40.7128)).toBe(false);
  });
});

describe('Worker API', () => {
  it('records a valid click and returns the new global count', async () => {
    const stub = env.PET_CLICKER.getByName('global-v1');
    const before = await stub.getCount();

    const response = await exports.default.fetch(clickRequest());
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      success: true,
      globalClicks: before + 1,
    });
  });

  it.each([
    [{...clickPayload(), count: 2}, 400],
    [{...clickPayload(), eventId: 'not-a-uuid'}, 400],
    [{...clickPayload(), lat: 91}, 400],
    [{...clickPayload(), lng: -181}, 400],
    [{...clickPayload(), petId: 'not-a-uuid'}, 400],
  ])('rejects an invalid click payload', async (payload, status) => {
    const response = await exports.default.fetch(clickRequest(payload));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({error: 'Invalid click payload'});
  });

  it('rejects malformed JSON and unsupported content types', async () => {
    const malformed = await exports.default.fetch(
      new Request('https://example.com/api/click', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: '{',
      }),
    );
    expect(malformed.status).toBe(400);

    const unsupported = await exports.default.fetch(
      new Request('https://example.com/api/click', {
        method: 'POST',
        body: 'not-json',
      }),
    );
    expect(unsupported.status).toBe(415);
  });

  it('returns structured method, upgrade, and not-found errors', async () => {
    const wrongClickMethod = await exports.default.fetch(
      new Request('https://example.com/api/click'),
    );
    expect(wrongClickMethod.status).toBe(405);
    expect(wrongClickMethod.headers.get('Allow')).toBe('POST');

    const missingUpgrade = await exports.default.fetch(
      new Request('https://example.com/api/stream'),
    );
    expect(missingUpgrade.status).toBe(426);
    expect(missingUpgrade.headers.get('Upgrade')).toBe('websocket');

    const missing = await exports.default.fetch(
      new Request('https://example.com/api/missing'),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({error: 'Not found'});
  });

  it('accepts privacy-preserving product metrics and rejects extra identifiers', async () => {
    const accepted = await exports.default.fetch(
      new Request('https://example.com/api/metrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://example.com',
          'Sec-Fetch-Site': 'same-origin',
        },
        body: JSON.stringify({
          event: 'pet_impression',
          petId: crypto.randomUUID(),
          source: 'initial',
        }),
      }),
    );
    expect(accepted.status).toBe(204);
    expect(accepted.headers.get('Cache-Control')).toBe('no-store');

    const identifier = await exports.default.fetch(
      new Request('https://example.com/api/metrics', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          event: 'app_loaded',
          ownerId: crypto.randomUUID(),
        }),
      }),
    );
    expect(identifier.status).toBe(400);

    const crossOrigin = await exports.default.fetch(
      new Request('https://example.com/api/metrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://attacker.example',
        },
        body: JSON.stringify({event: 'app_loaded'}),
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const oversized = await exports.default.fetch(
      new Request('https://example.com/api/metrics', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          event: 'app_loaded',
          padding: 'x'.repeat(2_048),
        }),
      }),
    );
    expect(oversized.status).toBe(413);
  });

  it('sends the initial state and broadcasts real click events', async () => {
    const response = await exports.default.fetch(
      new Request('https://example.com/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    expect(response.status).toBe(101);

    const socket = response.webSocket;
    expect(socket).not.toBeNull();
    if (!socket) {
      throw new Error('Missing WebSocket on upgrade response');
    }

    socket.accept();
    const initial = await nextSocketMessage<InitialStateEvent>(socket);
    expect(initial.type).toBe('init');
    expect(initial.globalClicks).toBeGreaterThanOrEqual(INITIAL_GLOBAL_CLICKS);

    const payload = clickPayload();
    const broadcastPromise = nextSocketMessage<ClickEvent>(socket);
    const clickResponse = await exports.default.fetch(clickRequest(payload));
    expect(clickResponse.status).toBe(200);

    const broadcast = await broadcastPromise;
    expect(broadcast).toMatchObject({
      type: 'click',
      ...payload,
    });
    expect(broadcast.globalClicks).toBe(initial.globalClicks + 1);

    socket.close(1000, 'Test complete');
  });

  it('returns community configuration without exposing the Turnstile secret', async () => {
    const response = await exports.default.fetch(
      new Request('https://example.com/api/config'),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      communityEnabled: true,
      petLocationsEnabled: true,
      turnstileSiteKey: '1x00000000000000000000AA',
    });
    expect(JSON.stringify(body)).not.toContain('test-only');
  });

  it('rate limits clicks, uploads, reports, and location resolution before protected work begins', async () => {
    const visitorId = crypto.randomUUID();
    const clickKey = await sha256(`click:visitor:${visitorId}`);
    await exhaustRateLimit(env.CLICK_RATE_LIMITER, clickKey, 60);
    const clickResponse = await exports.default.fetch(
      new Request('https://example.com/api/click', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pet-Visitor-Id': visitorId,
        },
        body: JSON.stringify(clickPayload()),
      }),
    );
    expect(clickResponse.status).toBe(429);
    expect(clickResponse.headers.get('Retry-After')).toBe('10');

    const uploadIp = '192.0.2.10';
    const uploadKey = await sha256(`upload:network:${uploadIp}`);
    await exhaustRateLimit(env.UPLOAD_RATE_LIMITER, uploadKey, 5);
    const uploadResponse = await exports.default.fetch(
      new Request('https://example.com/api/pets', {
        method: 'POST',
        headers: {'CF-Connecting-IP': uploadIp},
      }),
    );
    expect(uploadResponse.status).toBe(429);
    expect(uploadResponse.headers.get('Retry-After')).toBe('60');

    const reportIp = '192.0.2.11';
    const reportKey = await sha256(`report:network:${reportIp}`);
    await exhaustRateLimit(env.REPORT_RATE_LIMITER, reportKey, 10);
    const reportResponse = await exports.default.fetch(
      new Request(
        `https://example.com/api/pets/${crypto.randomUUID()}/report`,
        {
          method: 'POST',
          headers: {'CF-Connecting-IP': reportIp},
        },
      ),
    );
    expect(reportResponse.status).toBe(429);
    expect(reportResponse.headers.get('Retry-After')).toBe('60');

    const locationIp = '192.0.2.12';
    const locationKey = await sha256(`location:network:${locationIp}`);
    await exhaustRateLimit(env.LOCATION_RATE_LIMITER, locationKey, 10);
    const locationResponse = await exports.default.fetch(
      new Request('https://example.com/api/locations/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': locationIp,
        },
        body: JSON.stringify({lat: 40.5, lng: -74}),
      }),
    );
    expect(locationResponse.status).toBe(429);
    expect(locationResponse.headers.get('Retry-After')).toBe('60');

    expect(await reportResponse.json()).toEqual({
      error: 'Too many requests. Try again shortly.',
    });

    const metricsIp = '192.0.2.13';
    const metricsKey = await sha256(`metrics:network:${metricsIp}`);
    await exhaustRateLimit(env.METRICS_RATE_LIMITER, metricsKey, 120);
    const metricsResponse = await exports.default.fetch(
      new Request('https://example.com/api/metrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': metricsIp,
        },
        body: JSON.stringify({event: 'app_loaded'}),
      }),
    );
    expect(metricsResponse.status).toBe(429);
    expect(metricsResponse.headers.get('Retry-After')).toBe('60');
  });

  it('serves an approved random pet and increments its pet count', async () => {
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET expires_at = 0 WHERE status = 'approved'",
    ).run();
    const {petId} = await insertPet();

    const randomResponse = await exports.default.fetch(
      new Request('https://example.com/api/pets/random'),
    );
    expect(randomResponse.status).toBe(200);
    expect(await randomResponse.json()).toEqual({
      pet: {
        id: petId,
        nickname: 'Mochi',
        bio: 'Professional blanket inspector.',
        imageUrl: `/api/pets/${petId}/image`,
        petCount: 0,
        expiresAt: expect.any(String),
        location: null,
      },
    });

    const imageResponse = await exports.default.fetch(
      new Request(`https://example.com/api/pets/${petId}/image`),
    );
    expect(imageResponse.status).toBe(200);
    expect(imageResponse.headers.get('Content-Type')).toBe('image/webp');
    expect(new Uint8Array(await imageResponse.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3, 4]),
    );

    const clickResponse = await exports.default.fetch(
      clickRequest({...clickPayload(), petId}),
    );
    expect(clickResponse.status).toBe(200);
    expect(await clickResponse.json()).toMatchObject({petClicks: 1});
  });

  it('serves public pet details and share image metadata only while approved', async () => {
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET expires_at = 0 WHERE status = 'approved'",
    ).run();
    const {petId} = await insertPet();

    const detail = await exports.default.fetch(
      new Request(`https://example.com/api/pets/${petId}`),
    );
    expect(detail.status).toBe(200);
    expect(detail.headers.get('Cache-Control')).toBe('no-store');
    expect(await detail.json()).toMatchObject({
      pet: {
        id: petId,
        nickname: 'Mochi',
        imageUrl: `/api/pets/${petId}/image`,
      },
    });

    const detailHead = await exports.default.fetch(
      new Request(`https://example.com/api/pets/${petId}`, {method: 'HEAD'}),
    );
    expect(detailHead.status).toBe(200);
    expect(await detailHead.text()).toBe('');

    const shareImageHead = await exports.default.fetch(
      new Request(`https://example.com/api/pets/${petId}/share-image`, {
        method: 'HEAD',
      }),
    );
    expect(shareImageHead.status).toBe(200);
    expect(shareImageHead.headers.get('Content-Type')).toBe('image/jpeg');
    expect(shareImageHead.headers.get('Cache-Control')).toBe('no-store');

    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'review' WHERE id = ?",
    )
      .bind(petId)
      .run();
    for (const path of [
      `/api/pets/${petId}`,
      `/api/pets/${petId}/image`,
      `/api/pets/${petId}/share-image`,
    ]) {
      const response = await exports.default.fetch(
        new Request(`https://example.com${path}`),
      );
      expect(response.status).toBe(404);
    }
  });

  it('builds safe noindex metadata for public and unavailable pet pages', async () => {
    const publicMetadata = petPageMetadata('https://example.com', {
      id: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      nickname: 'Mochi <script>"',
      bio: 'A pet.',
      imageUrl:
        '/api/pets/659407d6-a2d6-44b6-bf86-86d86b8c8161/image',
      petCount: 4,
      expiresAt: '2026-08-30T00:00:00.000Z',
      location: null,
    });
    expect(publicMetadata).toEqual({
      title: 'Meet Mochi <script>" on Pet Clicker',
      description: 'Send Mochi <script>" a little affection on Pet Clicker.',
      robots: 'noindex,follow',
      canonicalUrl:
        'https://example.com/pet/659407d6-a2d6-44b6-bf86-86d86b8c8161/',
      imageUrl:
        'https://example.com/api/pets/659407d6-a2d6-44b6-bf86-86d86b8c8161/share-image',
      imageAlt: 'Mochi <script>", a community pet',
      imageType: 'image/jpeg',
    });

    expect(petPageMetadata('https://example.com', null)).toMatchObject({
      title: 'Pet unavailable — Pet Clicker',
      robots: 'noindex,nofollow',
      canonicalUrl: 'https://example.com/',
      imageType: 'image/png',
    });

    const rewritten = rewritePetPage(
      new Response(
        '<html><head><title>Default</title><meta property="og:title" content="Default"></head></html>',
        {headers: {'Content-Type': 'text/html'}},
      ),
      publicMetadata,
    );
    const html = await rewritten.text();
    expect(html).toContain('Meet Mochi &lt;script&gt;" on Pet Clicker');
    expect(html).toContain(
      'content="Meet Mochi <script>&quot; on Pet Clicker"',
    );
    expect(html).not.toContain(
      'content="Meet Mochi <script>" on Pet Clicker"><script>',
    );
  });

  it('resolves only coarse coordinates and exposes located pets through the map', async () => {
    const exact = await exports.default.fetch(
      new Request('https://example.com/api/locations/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({lat: 40.7128, lng: -74.006}),
      }),
    );
    expect(exact.status).toBe(400);
    expect(await exact.json()).toEqual({
      error: 'Location must use the privacy-preserving 0.5° grid',
    });

    const resolved = await exports.default.fetch(
      new Request('https://example.com/api/locations/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({lat: 40.5, lng: -74}),
      }),
    );
    expect(resolved.status).toBe(200);
    const resolvedBody = (await resolved.json()) as {
      location: PublicPetLocation;
    };
    expect(resolvedBody.location).toMatchObject({
      id: expect.any(String),
      city: 'New York City',
      countryCode: 'US',
      lat: expect.any(Number),
      lng: expect.any(Number),
    });

    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET expires_at = 0 WHERE status = 'approved'",
    ).run();
    const {petId} = await insertPet({location: resolvedBody.location});

    const mapResponse = await exports.default.fetch(
      new Request('https://example.com/api/pets/map'),
    );
    expect(mapResponse.status).toBe(200);
    expect(await mapResponse.json()).toEqual({
      locations: [
        {
          ...resolvedBody.location,
          petCount: 1,
          totalAffection: 0,
        },
      ],
      truncated: false,
    });

    const nearbyPet = await exports.default.fetch(
      new Request(
        `https://example.com/api/pets/random?location=${resolvedBody.location.id}`,
      ),
    );
    expect(nearbyPet.status).toBe(200);
    expect(await nearbyPet.json()).toMatchObject({
      pet: {id: petId, location: resolvedBody.location},
    });
  });

  it('broadcasts a located pet click at the public city point', async () => {
    const location: PublicPetLocation = {
      id: 'test-city',
      label: 'Test City, Test Region, Test Country',
      city: 'Test City',
      region: 'Test Region',
      countryCode: 'TC',
      lat: 12.5,
      lng: -45.5,
    };
    const {petId} = await insertPet({location});
    const response = await exports.default.fetch(
      new Request('https://example.com/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    const socket = response.webSocket;
    if (!socket) throw new Error('Missing WebSocket on upgrade response');
    socket.accept();
    await nextSocketMessage<InitialStateEvent>(socket);

    const message = nextSocketMessage<ClickEvent>(socket);
    const clickResponse = await exports.default.fetch(
      clickRequest({...clickPayload(), petId}),
    );
    expect(clickResponse.status).toBe(200);
    expect(await message).toMatchObject({
      type: 'click',
      petId,
      locationId: location.id,
      lat: location.lat,
      lng: location.lng,
    });
    socket.close(1000, 'Test complete');
  });

  it('authenticates an anonymous owner and permanently deletes their pet', async () => {
    const {ownerToken, petId, imageKey} = await insertPet();
    const headers = {Authorization: `Bearer ${ownerToken}`};

    const mine = await exports.default.fetch(
      new Request('https://example.com/api/my-pet', {headers}),
    );
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({
      pet: {id: petId, status: 'approved', nickname: 'Mochi'},
    });

    const deletion = await exports.default.fetch(
      new Request('https://example.com/api/my-pet', {
        method: 'DELETE',
        headers,
      }),
    );
    expect(deletion.status).toBe(204);
    expect(await env.PET_IMAGES.get(imageKey)).toBeNull();
    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM pets WHERE id = ?')
        .bind(petId)
        .first(),
    ).toBeNull();
  });

  it('uses a one-time review token to publish a pending pet', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const caseId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(caseId, petId, await sha256(token), now, now + 60_000)
      .run();

    const sessionRequest = () =>
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      });
    const session = await exports.default.fetch(sessionRequest());
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      pet: {id: petId, nickname: 'Mochi'},
      caseKind: 'upload',
    });

    const resolution = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, decision: 'approve'}),
      }),
    );
    expect(resolution.status).toBe(200);
    expect(
      await env.COMMUNITY_DB.prepare('SELECT status FROM pets WHERE id = ?')
        .bind(petId)
        .first<{status: string}>(),
    ).toEqual({status: 'approved'});

    const reused = await exports.default.fetch(sessionRequest());
    expect(reused.status).toBe(401);
  });

  it('invalidates a review link when its submission has been replaced', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        petId,
        await sha256(token),
        now,
        now + 60_000,
      )
      .run();
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'deleted', deleted_at = ? WHERE id = ?",
    )
      .bind(now, petId)
      .run();

    const response = await exports.default.fetch(
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      }),
    );
    expect(response.status).toBe(401);
  });
});
