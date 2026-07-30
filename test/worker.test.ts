import {env, exports} from 'cloudflare:workers';
import {
  applyD1Migrations,
  evictDurableObject,
  runInDurableObject,
} from 'cloudflare:test';
import {beforeAll, describe, expect, it} from 'vitest';
import type {ClickEvent, InitialStateEvent} from '../shared/types';
import {INITIAL_GLOBAL_CLICKS, PetClicker} from '../worker/pet-clicker';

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
        created_at, published_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      turnstileSiteKey: '1x00000000000000000000AA',
    });
    expect(JSON.stringify(body)).not.toContain('test-only');
  });

  it('rate limits clicks, uploads, and reports before protected work begins', async () => {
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

    expect(await reportResponse.json()).toEqual({
      error: 'Too many requests. Try again shortly.',
    });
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
