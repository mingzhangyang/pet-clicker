import {env, exports} from 'cloudflare:workers';
import {beforeAll, describe, expect, it, vi} from 'vitest';
import type {ClickBatchEvent, InitialStateEvent, PublicPetLocation} from '../shared/types';
import {applyCommunityMigrations, insertPet, sha256, TEST_WEBP} from './support/community';
import {clickPayload, clickRequest, exhaustRateLimit} from './support/requests';
import {
  nextSocketMessage,
  socketMessageMatching,
} from './support/websocket';

beforeAll(applyCommunityMigrations);

describe('Community public API', () => {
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

  it('normalizes image and share-image cache keys across query strings and purges them on takedown', async () => {
    const {petId, imageKey} = await insertPet();
    const baseImageUrl = `https://example.com/api/pets/${petId}/image`;
    const baseShareUrl = `https://example.com/api/pets/${petId}/share-image`;

    // Populate caches using query-string URLs.
    const firstImage = await exports.default.fetch(
      new Request(`${baseImageUrl}?bust=1`),
    );
    expect(firstImage.status).toBe(200);
    await firstImage.arrayBuffer();

    const firstShare = await exports.default.fetch(
      new Request(`${baseShareUrl}?bust=1`),
    );
    expect(firstShare.status).toBe(200);
    await firstShare.arrayBuffer();

    // Remove the backing R2 object and unpublish in D1 directly so a 200 on a
    // different query string proves both hit the same normalized cache entry.
    await env.PET_IMAGES.delete(imageKey);
    await env.COMMUNITY_DB.prepare(
      "UPDATE pets SET status = 'review' WHERE id = ?",
    )
      .bind(petId)
      .run();

    const secondImage = await exports.default.fetch(
      new Request(`${baseImageUrl}?bust=2`),
    );
    expect(secondImage.status).toBe(200);
    await secondImage.arrayBuffer();

    const secondShare = await exports.default.fetch(
      new Request(`${baseShareUrl}?bust=2`),
    );
    expect(secondShare.status).toBe(200);
    await secondShare.arrayBuffer();

    // Resolving a moderation removal must purge the normalized entries so even
    // the query-string URLs stop serving immediately.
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

    expect(
      await exports.default.fetch(new Request(`${baseImageUrl}?bust=1`)),
    ).toHaveProperty('status', 404);
    expect(
      await exports.default.fetch(new Request(`${baseShareUrl}?bust=1`)),
    ).toHaveProperty('status', 404);
  }, 15_000);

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



