import {env, exports} from 'cloudflare:workers';
import {evictDurableObject, runInDurableObject} from 'cloudflare:test';
import {describe, expect, it} from 'vitest';
import type {ClickEvent, InitialStateEvent} from '../shared/types';
import {INITIAL_GLOBAL_CLICKS, PetClicker} from '../worker/pet-clicker';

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
});
