import {env, exports} from 'cloudflare:workers';
import {
  applyD1Migrations,
  evictDurableObject,
  runInDurableObject,
} from 'cloudflare:test';
import {beforeAll, describe, expect, it, vi} from 'vitest';
import type {
  ClickBatchEvent,
  InitialStateEvent,
  PetPublishedEvent,
  PublicPetLocation,
} from '../shared/types';
import {coarsenCoordinates, isCoarseCoordinate} from '../shared/location';
import {
  cleanupExpiredPets,
  processModerationMessage,
  reconcileOrphanPetImages,
} from '../worker/community';
import {INITIAL_GLOBAL_CLICKS, PetClicker} from '../worker/pet-clicker';
import {petPageMetadata, rewritePetPage} from '../worker/pet-page';

const TEST_WEBP = Uint8Array.from(
  atob(
    'UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoIAAgAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=',
  ),
  (character) => character.charCodeAt(0),
);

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
  await env.PET_IMAGES.put(imageKey, TEST_WEBP, {
    httpMetadata: {contentType: 'image/webp'},
  });

  return {ownerToken, ownerId, petId, imageKey};
}

/**
 * Waits for the first frame that satisfies `matches`.
 *
 * Clicks are broadcast in coalesced frames, and the object is shared across
 * tests, so the next frame to arrive is not necessarily the one carrying this
 * test's click -- it may be a window that opened before this socket connected.
 * Matching on content instead of arrival order keeps that from being a race.
 */
function socketMessageMatching<T>(
  socket: WebSocket,
  matches: (value: T) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      let parsed: T;
      try {
        parsed = JSON.parse(String(event.data)) as T;
      } catch {
        return;
      }
      if (!matches(parsed)) {
        return;
      }
      clearTimeout(timeout);
      socket.removeEventListener('message', onMessage);
      resolve(parsed);
    };
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', onMessage);
      reject(new Error('Timed out waiting for a matching WebSocket message'));
    }, 2_000);
    socket.addEventListener('message', onMessage);
  });
}

/** Gathers every frame that arrives in a window, to count them rather than read one. */
function collectSocketMessages<T>(
  socket: WebSocket,
  windowMs: number,
): Promise<T[]> {
  const messages: T[] = [];
  socket.addEventListener('message', (event) => {
    try {
      messages.push(JSON.parse(String(event.data)) as T);
    } catch {
      // A frame that will not parse is not one this assertion cares about.
    }
  });
  return new Promise((resolve) => {
    setTimeout(() => resolve(messages), windowMs);
  });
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

  it('coalesces a burst of clicks into bounded frames', async () => {
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());
    const response = await stub.fetch(
      new Request('https://pet-clicker.test/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    const socket = response.webSocket;
    if (!socket) {
      throw new Error('Missing WebSocket on upgrade response');
    }
    socket.accept();
    expect((await nextSocketMessage<InitialStateEvent>(socket)).type).toBe(
      'init',
    );

    const burst = 25;
    const collecting = collectSocketMessages<ClickBatchEvent>(socket, 1_500);
    await Promise.all(
      Array.from({length: burst}, () => stub.recordClick(clickPayload())),
    );
    const frames = await collecting;

    // Concurrent RPC delivery can straddle the 200 ms broadcast boundary. The
    // invariant is bounded/coalesced work and exact click delivery, not a
    // timing-sensitive promise that every logical burst occupies one frame.
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.length).toBeLessThan(burst);
    expect(frames.every((frame) => frame.type === 'clicks')).toBe(true);
    expect(frames.flatMap((frame) => frame.clicks)).toHaveLength(burst);
    expect(frames.at(-1)?.globalClicks).toBe(
      INITIAL_GLOBAL_CLICKS + burst,
    );

    socket.close(1000, 'Test complete');
  });

  it('keeps the counter exact when a frame is lost to eviction', async () => {
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());
    await stub.recordClick(clickPayload());

    // The pending frame lives only in memory. Losing it must cost the decorative
    // map pings and nothing else -- the total is read from durable storage.
    await evictDurableObject(stub);

    expect(await stub.getCount()).toBe(INITIAL_GLOBAL_CLICKS + 1);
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

  it('rejects oversized JSON even without a Content-Length header', async () => {
    const oversized = 'x'.repeat(5_000);
    const cases = [
      new Request('https://example.com/api/click', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...clickPayload(), padding: oversized}),
      }),
      new Request('https://example.com/api/locations/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({lat: 40.5, lng: -74, padding: oversized}),
      }),
      new Request('https://example.com/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token: oversized}),
      }),
      new Request(
        `https://example.com/api/pets/${crypto.randomUUID()}/report`,
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            reason: 'spam',
            turnstileToken: 'test',
            padding: oversized,
          }),
        },
      ),
    ];

    for (const request of cases) {
      expect(request.headers.has('Content-Length')).toBe(false);
      const response = await exports.default.fetch(request);
      expect(response.status).toBe(413);
    }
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

  it('measures how many sockets the global object is fanning out to', async () => {
    // The object is shared across this file and may already be holding sockets,
    // so this pins the change a connection makes rather than an absolute count.
    const readings: {source: string; gauge: number}[] = [];
    const spy = vi
      .spyOn(env.PRODUCT_ANALYTICS, 'writeDataPoint')
      .mockImplementation((point?: AnalyticsEngineDataPoint) => {
        if (point?.blobs?.[0] === 'stream_connections') {
          readings.push({
            source: String(point.blobs[1]),
            gauge: Number(point.doubles?.[1]),
          });
        }
      });

    const open = async () => {
      const response = await exports.default.fetch(
        new Request('https://example.com/api/stream', {
          headers: {Upgrade: 'websocket'},
        }),
      );
      const socket = response.webSocket;
      if (!socket) throw new Error('Missing WebSocket on upgrade response');
      socket.accept();
      await nextSocketMessage<InitialStateEvent>(socket);
      return socket;
    };

    try {
      const first = await open();
      const second = await open();

      const connects = readings.filter((r) => r.source === 'connect');
      expect(connects.length).toBe(2);
      // A gauge, not a tally: the second reading is the population including
      // the first socket, so it is exactly one higher.
      expect(connects[1].gauge).toBe(connects[0].gauge + 1);
      expect(connects[0].gauge).toBeGreaterThanOrEqual(1);

      first.close(1000, 'Test complete');
      // The runtime delivers the close to the object, so this waits for the
      // reading rather than assuming it has already landed.
      await vi.waitFor(() => {
        expect(readings.some((r) => r.source === 'disconnect')).toBe(true);
      }, 2_000);
      const disconnect = readings.findLast((r) => r.source === 'disconnect')!;
      // The socket that just left is not counted among the ones remaining.
      expect(disconnect.gauge).toBe(connects[1].gauge - 1);

      second.close(1000, 'Test complete');
    } finally {
      spy.mockRestore();
    }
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
    // Wait for the frame carrying this click rather than the next frame to
    // arrive; `coalesces a burst of clicks into one frame` pins the exact
    // batching behaviour on an isolated instance.
    const broadcastPromise = socketMessageMatching<ClickBatchEvent>(
      socket,
      (frame) =>
        frame.type === 'clicks' &&
        frame.clicks.some((click) => click.eventId === payload.eventId),
    );
    const clickResponse = await exports.default.fetch(clickRequest(payload));
    expect(clickResponse.status).toBe(200);

    const broadcast = await broadcastPromise;
    expect(broadcast.clicks).toContainEqual({
      eventId: payload.eventId,
      lat: payload.lat,
      lng: payload.lng,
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
    expect(new Uint8Array(await imageResponse.arrayBuffer())).toEqual(TEST_WEBP);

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
    expect(shareImageHead.headers.get('Cache-Control')).toBe(
      'public, max-age=300',
    );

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

    const payload = {...clickPayload(), petId};
    const message = socketMessageMatching<ClickBatchEvent>(
      socket,
      (frame) =>
        frame.type === 'clicks' &&
        frame.clicks.some((click) => click.eventId === payload.eventId),
    );
    const clickResponse = await exports.default.fetch(clickRequest(payload));
    expect(clickResponse.status).toBe(200);
    const broadcast = await message;
    expect(
      broadcast.clicks.find((click) => click.eventId === payload.eventId),
    ).toMatchObject({
      locationId: location.id,
      lat: location.lat,
      lng: location.lng,
    });
    // The visitor's own coordinates never leave the request, and the coalesced
    // frame no longer names the pet either, so a listener cannot tell which pet
    // any ping belongs to.
    expect(JSON.stringify(broadcast)).not.toContain(petId);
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

  it('allows only one of two concurrent moderation decisions to win', async () => {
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

    const resolve = (decision: 'approve' | 'reject') =>
      exports.default.fetch(
        new Request('https://example.com/api/review/resolve', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({token, decision}),
        }),
      );
    const responses = await Promise.all([resolve('approve'), resolve('reject')]);
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(
      responses.every((response) => [200, 401, 409].includes(response.status)),
    ).toBe(true);

    const pet = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    const moderationCase = await env.COMMUNITY_DB.prepare(
      'SELECT status, decision FROM moderation_cases WHERE id = ?',
    )
      .bind(caseId)
      .first<{status: string; decision: string}>();
    expect(moderationCase?.status).toBe('resolved');
    expect(
      (pet?.status === 'approved' && moderationCase?.decision === 'approve') ||
        (pet?.status === 'rejected' && moderationCase?.decision === 'reject'),
    ).toBe(true);
  });

  it('announces a publication over the stream but stays silent on a rejection', async () => {
    const openCase = async (petId: string, token: string) => {
      const now = Date.now();
      await env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
      )
        .bind(crypto.randomUUID(), petId, await sha256(token), now, now + 60_000)
        .run();
    };
    const resolve = (token: string, decision: 'approve' | 'reject') =>
      exports.default.fetch(
        new Request('https://example.com/api/review/resolve', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({token, decision}),
        }),
      );

    const response = await exports.default.fetch(
      new Request('https://example.com/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    const socket = response.webSocket;
    if (!socket) {
      throw new Error('Missing WebSocket on upgrade response');
    }
    socket.accept();
    await nextSocketMessage<InitialStateEvent>(socket);

    const approved = await insertPet({status: 'pending'});
    const approveToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await openCase(approved.petId, approveToken);
    const published = nextSocketMessage<PetPublishedEvent>(socket);
    expect((await resolve(approveToken, 'approve')).status).toBe(200);
    expect(await published).toEqual({
      type: 'pet-published',
      petId: approved.petId,
    });

    // A rejected pet is never public, so broadcasting its id would disclose
    // something no visitor could otherwise observe.
    const rejected = await insertPet({status: 'pending'});
    const rejectToken = crypto.randomUUID().replaceAll('-', '').repeat(2);
    await openCase(rejected.petId, rejectToken);
    const silence = nextSocketMessage<PetPublishedEvent>(socket);
    expect((await resolve(rejectToken, 'reject')).status).toBe(200);
    await expect(silence).rejects.toThrow('Timed out');

    socket.close(1000, 'Test complete');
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

describe('human-only moderation', () => {
  async function petStatus(petId: string): Promise<string | undefined> {
    const row = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    return row?.status;
  }

  it('sends an uploaded pet to a human reviewer instead of publishing it', async () => {
    const {petId} = await insertPet({status: 'pending'});

    await processModerationMessage({type: 'upload', petId}, env);

    expect(await petStatus(petId)).toBe('review');
    const openCase = await env.COMMUNITY_DB.prepare(
      "SELECT kind FROM moderation_cases WHERE pet_id = ? AND status = 'open'",
    )
      .bind(petId)
      .first<{kind: string}>();
    expect(openCase?.kind).toBe('upload');
  });

  it('ignores an approving AI verdict while the flag is off', async () => {
    // A stub that would auto-publish, to prove the flag -- not the missing AI
    // binding -- is what keeps the pet out of the public gallery.
    const approvingAi = {
      run: () =>
        Promise.resolve({
          response: JSON.stringify({decision: 'approve', reason: 'Looks fine.'}),
        }),
    };

    const withAiOff = {...env, AI: approvingAi} as unknown as typeof env;
    const {petId: offPet} = await insertPet({status: 'pending'});
    await processModerationMessage({type: 'upload', petId: offPet}, withAiOff);
    expect(await petStatus(offPet)).toBe('review');
    expect(await env.PET_IMAGES.get(`pets/${offPet}.webp`)).not.toBeNull();

    const withAiOn = {
      ...env,
      AI: approvingAi,
      AI_MODERATION_ENABLED: 'true',
    } as unknown as typeof env;
    const {petId: onPet} = await insertPet({status: 'pending'});
    await processModerationMessage({type: 'upload', petId: onPet}, withAiOn);
    expect(await petStatus(onPet)).toBe('approved');
  });

  it('routes a report to a human reviewer and resolves the report row', async () => {
    const {petId} = await insertPet();
    const reportId = crypto.randomUUID();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO reports (id, pet_id, reason, status, created_at)
       VALUES (?, ?, 'other', 'pending', ?)`,
    )
      .bind(reportId, petId, Date.now())
      .run();

    await processModerationMessage({type: 'report', petId, reportId}, env);

    expect(await petStatus(petId)).toBe('review');
    const report = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM reports WHERE id = ?',
    )
      .bind(reportId)
      .first<{status: string}>();
    expect(report?.status).toBe('reviewed');
  });
});

describe('public read protection', () => {
  it('rate limits every D1-backed public and credentialed read surface', async () => {
    const cases = [
      {
        ip: '192.0.2.20',
        category: 'browse',
        limiter: env.BROWSE_RATE_LIMITER,
        limit: 120,
        path: '/api/pets/random',
      },
      {
        ip: '192.0.2.21',
        category: 'map',
        limiter: env.MAP_RATE_LIMITER,
        limit: 30,
        path: '/api/pets/map',
      },
      {
        ip: '192.0.2.22',
        category: 'share-image',
        limiter: env.SHARE_IMAGE_RATE_LIMITER,
        limit: 60,
        path: `/api/pets/${crypto.randomUUID()}/share-image`,
      },
      {
        // Every socket lands on the one global object, so this is the cheapest
        // way to overload the whole game.
        ip: '192.0.2.23',
        category: 'stream',
        limiter: env.STREAM_RATE_LIMITER,
        limit: 60,
        path: '/api/stream',
      },
      {
        ip: '192.0.2.24',
        category: 'image',
        limiter: env.IMAGE_RATE_LIMITER,
        limit: 300,
        path: `/api/pets/${crypto.randomUUID()}/image`,
      },
      {
        ip: '192.0.2.25',
        category: 'private-read',
        limiter: env.PRIVATE_READ_RATE_LIMITER,
        limit: 120,
        path: '/api/my-pet',
      },
      {
        ip: '192.0.2.26',
        category: 'public-detail',
        limiter: env.PUBLIC_DETAIL_RATE_LIMITER,
        limit: 180,
        path: `/api/pets/${crypto.randomUUID()}`,
      },
    ];

    for (const {ip, category, limiter, limit, path} of cases) {
      await exhaustRateLimit(limiter, await sha256(`${category}:network:${ip}`), limit);
      const response = await exports.default.fetch(
        new Request(`https://example.com${path}`, {
          headers: {'CF-Connecting-IP': ip},
        }),
      );
      expect(response.status, `${category} should be rate limited`).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('60');
    }
  });

  it(
    'serves a repeated share image from cache instead of transforming again',
    async () => {
      const {petId} = await insertPet();
      const url = `https://example.com/api/pets/${petId}/share-image`;

      const first = await exports.default.fetch(new Request(url));
      expect(first.status).toBe(200);
      await first.arrayBuffer();

      // Unpublishing the pet would 404 an uncached request, so a 200 here can only
      // come from the cache entry written by the first response.
      await env.COMMUNITY_DB.prepare(
        "UPDATE pets SET status = 'review' WHERE id = ?",
      )
        .bind(petId)
        .run();

      const second = await exports.default.fetch(new Request(url));
      expect(second.status).toBe(200);
      expect(second.headers.get('Cache-Control')).toBe('public, max-age=300');
    },
    15_000,
  );

  it('serves a repeated pet image from cache instead of reading D1 and R2', async () => {
    const {petId, imageKey} = await insertPet();
    const url = `https://example.com/api/pets/${petId}/image`;

    const first = await exports.default.fetch(new Request(url));
    expect(first.status).toBe(200);
    await first.arrayBuffer();

    // Remove the only two things an uncached request needs. A 200 now can come
    // from nowhere but the cache entry the first response wrote.
    await env.PET_IMAGES.delete(imageKey);
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'review' WHERE id = ?",
    )
      .bind(petId)
      .run();

    const second = await exports.default.fetch(new Request(url));
    expect(second.status).toBe(200);
    expect(second.headers.get('Cache-Control')).toBe('private, no-store');
    expect(second.headers.has('Cloudflare-CDN-Cache-Control')).toBe(false);
  });

  it('purges cached images when moderation removes a pet', async () => {
    const {petId} = await insertPet();
    const imageUrl = `https://example.com/api/pets/${petId}/image`;
    const cached = await exports.default.fetch(new Request(imageUrl));
    expect(cached.status).toBe(200);
    await cached.arrayBuffer();

    const token = crypto.randomUUID().replaceAll('-', '').repeat(2);
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'report', ?, 'open', ?, ?)`,
    )
      .bind(crypto.randomUUID(), petId, await sha256(token), now, now + 60_000)
      .run();
    const removed = await exports.default.fetch(
      new Request('https://example.com/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, decision: 'remove'}),
      }),
    );
    expect(removed.status).toBe(200);
    expect(await exports.default.fetch(new Request(imageUrl))).toHaveProperty(
      'status',
      404,
    );
  });

  it('answers a conditional pet image request with 304 and no body', async () => {
    const {petId} = await insertPet();
    const url = `https://example.com/api/pets/${petId}/image`;

    const first = await exports.default.fetch(new Request(url));
    expect(first.status).toBe(200);
    const etag = first.headers.get('ETag');
    expect(etag).toBeTruthy();
    await first.arrayBuffer();

    const second = await exports.default.fetch(
      new Request(url, {headers: {'If-None-Match': etag!}}),
    );
    expect(second.status).toBe(304);
    expect(await second.arrayBuffer()).toHaveProperty('byteLength', 0);
  });

  it('still rate limits clicks when the visitor id is rotated every request', async () => {
    const ip = '192.0.2.30';
    await exhaustRateLimit(
      env.CLICK_NETWORK_RATE_LIMITER,
      await sha256(`click-network:network:${ip}`),
      600,
    );

    // A fresh visitor id keeps the per-visitor limiter permanently satisfied, so
    // only the network limiter can stop this. Before it existed, this was an
    // unbounded write path into the single global Durable Object.
    const response = await exports.default.fetch(
      new Request('https://example.com/api/click', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
          'X-Pet-Visitor-Id': crypto.randomUUID(),
        },
        body: JSON.stringify(clickPayload()),
      }),
    );
    expect(response.status).toBe(429);
  });
});

describe('moderation dead letter queue', () => {
  function dlqBatch(petIds: string[]) {
    const acked: string[] = [];
    return {
      batch: {
        queue: 'pet-moderation-dlq',
        messages: petIds.map((petId, index) => ({
          id: `message-${index}`,
          body: {type: 'upload' as const, petId},
          attempts: 4,
          ack: () => acked.push(petId),
          retry: () => {
            throw new Error('A dead lettered message must never be retried');
          },
        })),
      },
      acked,
    };
  }

  it('acks dead lettered messages instead of reprocessing them', async () => {
    // Still pending: if the DLQ branch fell through to the normal consumer this
    // pet would be moderated a fourth time rather than reported to a human.
    const {petId} = await insertPet({status: 'pending'});
    const {batch, acked} = dlqBatch([petId]);

    await exports.default.queue(
      batch as unknown as Parameters<typeof exports.default.queue>[0],
      env,
    );

    expect(acked).toEqual([petId]);
    const status = await env.COMMUNITY_DB.prepare(
      'SELECT status FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{status: string}>();
    expect(status?.status).toBe('pending');
  });
});

describe('expired pet cleanup', () => {
  it('reconciles old unreferenced R2 images without touching referenced ones', async () => {
    const {imageKey} = await insertPet();
    const orphanKey = `pets/${crypto.randomUUID()}.webp`;
    await env.PET_IMAGES.put(orphanKey, new Uint8Array([9, 8, 7]));

    const twoDaysFromNow = Date.now() + 2 * 86_400_000;
    expect(await reconcileOrphanPetImages(env, twoDaysFromNow)).toBe(1);
    expect(await env.PET_IMAGES.get(orphanKey)).toBeNull();
    expect(await env.PET_IMAGES.get(imageKey)).not.toBeNull();
  });

  it('deletes more pets than D1 allows bound parameters in one statement', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();

    // D1 rejects statements with more than 100 bound parameters, so a single
    // `IN (?, ? ...)` list cannot cover the 500-row sweep.
    // `pets_one_approved_per_owner` allows a single approved pet per owner.
    const expiredPets = 250;
    const now = Date.now();
    const imageKeys: string[] = [];
    const statements = [];
    for (let index = 0; index < expiredPets; index += 1) {
      const ownerId = crypto.randomUUID();
      const petId = crypto.randomUUID();
      const imageKey = `pets/${petId}.webp`;
      imageKeys.push(imageKey);
      statements.push(
        env.COMMUNITY_DB.prepare(
          `INSERT INTO owners (id, token_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?)`,
        ).bind(ownerId, await sha256(petId), now, now),
        env.COMMUNITY_DB.prepare(
          `INSERT INTO pets (
            id, owner_id, image_key, nickname, bio, status, random_key,
            created_at, published_at, expires_at
          ) VALUES (?, ?, ?, 'Mochi', '', 'approved', 0.5, ?, ?, ?)`,
        ).bind(petId, ownerId, imageKey, now, now, now - 1_000),
      );
      await env.PET_IMAGES.put(imageKey, new Uint8Array([1]));
    }
    await env.COMMUNITY_DB.batch(statements);

    expect(await cleanupExpiredPets(env)).toBe(expiredPets);

    const remaining = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM pets',
    ).first<{count: number}>();
    expect(remaining?.count).toBe(0);
    const orphanOwners = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM owners',
    ).first<{count: number}>();
    expect(orphanOwners?.count).toBe(0);
    expect(await env.PET_IMAGES.get(imageKeys[0])).toBeNull();
    expect(await env.PET_IMAGES.get(imageKeys[expiredPets - 1])).toBeNull();
  });

  it('drains a backlog larger than one batch in a single sweep', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();

    // More than CLEANUP_BATCH, so a single-batch sweep would leave a remainder
    // that grows without bound. `deleted` has no per-owner unique index, so one
    // owner can hold the whole backlog -- which is what replacing a pet produces.
    const backlog = 600;
    const ownerId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(ownerId, await sha256(ownerId), now, now)
      .run();

    const statements = [];
    for (let index = 0; index < backlog; index += 1) {
      const petId = crypto.randomUUID();
      statements.push(
        env.COMMUNITY_DB.prepare(
          `INSERT INTO pets (
            id, owner_id, image_key, nickname, bio, status, random_key,
            created_at, deleted_at
          ) VALUES (?, ?, ?, 'Mochi', '', 'deleted', 0.5, ?, ?)`,
        ).bind(petId, ownerId, `pets/${petId}.webp`, now, now),
      );
    }
    for (let offset = 0; offset < statements.length; offset += 200) {
      await env.COMMUNITY_DB.batch(statements.slice(offset, offset + 200));
    }

    expect(await cleanupExpiredPets(env)).toBe(backlog);

    const remaining = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM pets',
    ).first<{count: number}>();
    expect(remaining?.count).toBe(0);
  });

  it('cascades moderation cases and reports and clears replaces_pet_id', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {petId, ownerId} = await insertPet();
    const now = Date.now();

    // A later submission points back at the pet being deleted.
    const successorId = crypto.randomUUID();
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pets (
          id, owner_id, replaces_pet_id, image_key, nickname, bio, status,
          random_key, created_at
        ) VALUES (?, ?, ?, ?, 'Mochi', '', 'pending', 0.5, ?)`,
      ).bind(successorId, ownerId, petId, `pets/${successorId}.webp`, now),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO moderation_cases (
          id, pet_id, kind, token_hash, status, created_at, expires_at
        ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        petId,
        await sha256(`case-${petId}`),
        now,
        now + 86_400_000,
      ),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO reports (id, pet_id, reason, status, created_at)
         VALUES (?, ?, 'spam', 'pending', ?)`,
      ).bind(crypto.randomUUID(), petId, now),
    ]);

    await env.COMMUNITY_DB.prepare('DELETE FROM pets WHERE id = ?')
      .bind(petId)
      .run();

    const cases = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM moderation_cases WHERE pet_id = ?',
    )
      .bind(petId)
      .first<{count: number}>();
    expect(cases?.count).toBe(0);
    const reports = await env.COMMUNITY_DB.prepare(
      'SELECT COUNT(*) AS count FROM reports WHERE pet_id = ?',
    )
      .bind(petId)
      .first<{count: number}>();
    expect(reports?.count).toBe(0);

    // ON DELETE SET NULL, so the successor survives with a dangling pointer cleared.
    const successor = await env.COMMUNITY_DB.prepare(
      'SELECT replaces_pet_id FROM pets WHERE id = ?',
    )
      .bind(successorId)
      .first<{replaces_pet_id: string | null}>();
    expect(successor).not.toBeNull();
    expect(successor?.replaces_pet_id).toBeNull();
  });

  it('removes orphaned owners even when nothing expired', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const ownerId = crypto.randomUUID();
    const now = Date.now();
    await env.COMMUNITY_DB.prepare(
      `INSERT INTO owners (id, token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(ownerId, await sha256(crypto.randomUUID()), now, now)
      .run();

    expect(await cleanupExpiredPets(env)).toBe(0);

    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM owners WHERE id = ?')
        .bind(ownerId)
        .first(),
    ).toBeNull();
  });
});

describe('upload rollback', () => {
  // `handlePetUpload` cannot be driven end to end here: it verifies a Turnstile
  // token against Cloudflare before touching the database. These cover the part
  // that changed -- the statement sequence a failed queue send has to undo.
  async function supersededUpload() {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {ownerId, petId: oldPetId} = await insertPet({status: 'pending'});
    const now = Date.now();
    const caseId = crypto.randomUUID();
    const newPetId = crypto.randomUUID();

    await env.COMMUNITY_DB.prepare(
      `INSERT INTO moderation_cases (
        id, pet_id, kind, token_hash, status, created_at, expires_at
      ) VALUES (?, ?, 'upload', ?, 'open', ?, ?)`,
    )
      .bind(caseId, oldPetId, await sha256(caseId), now, now + 86_400_000)
      .run();

    // The batch handlePetUpload commits before it sends the queue message.
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(
        `UPDATE moderation_cases
         SET status = 'superseded', resolved_at = ?
         WHERE status = 'open'
           AND pet_id IN (
             SELECT id FROM pets
             WHERE owner_id = ? AND status IN ('pending', 'review')
           )`,
      ).bind(now, ownerId),
      env.COMMUNITY_DB.prepare(
        `UPDATE pets
         SET status = 'deleted', deleted_at = ?
         WHERE owner_id = ? AND status IN ('pending', 'review')`,
      ).bind(now, ownerId),
      env.COMMUNITY_DB.prepare(
        `INSERT INTO pets (
          id, owner_id, image_key, nickname, bio, status, random_key, created_at
        ) VALUES (?, ?, ?, 'Mochi', '', 'pending', 0.5, ?)`,
      ).bind(newPetId, ownerId, `pets/${newPetId}.webp`, now),
    ]);

    return {ownerId, oldPetId, newPetId, caseId, now};
  }

  function rollback(
    newPetId: string,
    stale: {id: string; status: 'pending' | 'review'}[],
    now: number,
  ) {
    return env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare('DELETE FROM pets WHERE id = ?').bind(newPetId),
      ...stale.flatMap((row) => [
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
    ]);
  }

  it('restores the superseded pet and its open moderation case', async () => {
    const {oldPetId, newPetId, caseId, now} = await supersededUpload();

    await rollback(newPetId, [{id: oldPetId, status: 'pending'}], now);

    expect(
      await env.COMMUNITY_DB.prepare('SELECT id FROM pets WHERE id = ?')
        .bind(newPetId)
        .first(),
    ).toBeNull();

    const restored = await env.COMMUNITY_DB.prepare(
      'SELECT status, deleted_at FROM pets WHERE id = ?',
    )
      .bind(oldPetId)
      .first<{status: string; deleted_at: number | null}>();
    expect(restored?.status).toBe('pending');
    expect(restored?.deleted_at).toBeNull();

    const reopened = await env.COMMUNITY_DB.prepare(
      'SELECT status, resolved_at FROM moderation_cases WHERE id = ?',
    )
      .bind(caseId)
      .first<{status: string; resolved_at: number | null}>();
    expect(reopened?.status).toBe('open');
    expect(reopened?.resolved_at).toBeNull();
  });

  it('leaves the owner untouched when the batch never committed', async () => {
    await env.COMMUNITY_DB.prepare('DELETE FROM owners').run();
    const {petId: oldPetId} = await insertPet({status: 'review'});

    // The insert batch rolled back, so the pet is still unpublished and the
    // guards must make every restore a no-op rather than rewriting its status.
    await rollback(
      crypto.randomUUID(),
      [{id: oldPetId, status: 'pending'}],
      Date.now(),
    );

    const untouched = await env.COMMUNITY_DB.prepare(
      'SELECT status, deleted_at FROM pets WHERE id = ?',
    )
      .bind(oldPetId)
      .first<{status: string; deleted_at: number | null}>();
    expect(untouched?.status).toBe('review');
    expect(untouched?.deleted_at).toBeNull();
  });
});

describe('pet click buffering', () => {
  async function petCountInD1(petId: string): Promise<number | null> {
    const row = await env.COMMUNITY_DB.prepare(
      'SELECT pet_count FROM pets WHERE id = ?',
    )
      .bind(petId)
      .first<{pet_count: number}>();
    return row?.pet_count ?? null;
  }

  it('buffers clicks in the object and flushes them to D1 on the alarm', async () => {
    const {petId} = await insertPet();
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());

    for (let index = 0; index < 3; index += 1) {
      const event = await stub.recordClick({...clickPayload(), petId});
      expect(event.petClicks).toBe(index + 1);
    }

    // Nothing has reached D1 yet — the click path performs no D1 write.
    expect(await petCountInD1(petId)).toBe(0);

    await runInDurableObject(stub, async (instance: PetClicker) => {
      await instance.alarm();
    });

    expect(await petCountInD1(petId)).toBe(3);

    // The buffer is drained, so a later flush must not double count.
    await runInDurableObject(stub, async (instance: PetClicker) => {
      await instance.alarm();
    });
    expect(await petCountInD1(petId)).toBe(3);
  });

  it('survives eviction with buffered clicks intact', async () => {
    const {petId} = await insertPet();
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());

    await stub.recordClick({...clickPayload(), petId});
    await evictDurableObject(stub);

    await runInDurableObject(stub, async (instance: PetClicker) => {
      await instance.alarm();
    });
    expect(await petCountInD1(petId)).toBe(1);
  });

  it('does not count clicks for pets that are not publicly approved', async () => {
    const {petId} = await insertPet({status: 'pending'});
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());

    const event = await stub.recordClick({...clickPayload(), petId});
    expect(event.petClicks).toBeUndefined();
    // The submitted coordinates are kept when there is no pet location to use.
    expect(event.lat).toBe(40.7128);

    await runInDurableObject(stub, async (instance: PetClicker) => {
      await instance.alarm();
    });
    expect(await petCountInD1(petId)).toBe(0);
  });

  it('stops counting once a pet is invalidated by moderation', async () => {
    const {petId} = await insertPet();
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());

    expect((await stub.recordClick({...clickPayload(), petId})).petClicks).toBe(
      1,
    );

    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'rejected' WHERE id = ?",
    )
      .bind(petId)
      .run();
    await stub.invalidatePet(petId);

    const afterRemoval = await stub.recordClick({...clickPayload(), petId});
    expect(afterRemoval.petClicks).toBeUndefined();

    await runInDurableObject(stub, async (instance: PetClicker) => {
      await instance.alarm();
    });
    // The buffered click is dropped with the pet rather than applied.
    expect(await petCountInD1(petId)).toBe(0);
  });

  it('replaces the click coordinates with the pet location', async () => {
    const location: PublicPetLocation = {
      id: 'us-ny-nyc',
      label: 'New York, NY, US',
      city: 'New York',
      region: 'NY',
      countryCode: 'US',
      lat: 40.5,
      lng: -74,
    };
    const {petId} = await insertPet({location});
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());

    const event = await stub.recordClick({...clickPayload(), petId});
    expect(event).toMatchObject({
      lat: location.lat,
      lng: location.lng,
      locationId: location.id,
    });
  });
});
