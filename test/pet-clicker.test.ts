import {env} from 'cloudflare:workers';
import {evictDurableObject, runInDurableObject} from 'cloudflare:test';
import {beforeAll, describe, expect, it} from 'vitest';
import type {ClickBatchEvent, InitialStateEvent} from '../shared/types';
import {INITIAL_GLOBAL_CLICKS, PetClicker} from '../worker/pet-clicker';
import {applyCommunityMigrations, insertPet} from './support/community';
import {clickPayload} from './support/requests';
import {
  collectSocketMessages,
  nextSocketMessage,
} from './support/websocket';

beforeAll(applyCommunityMigrations);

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
    const init = await nextSocketMessage<InitialStateEvent>(socket);
    expect(init.type).toBe('init');
    // The connection that just sent this frame is itself already counted.
    expect(init.presence).toBe(1);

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
    expect(frames.every((frame) => frame.presence === 1)).toBe(true);

    socket.close(1000, 'Test complete');
  });

  it('reports the live connection count in the presence field, not just to analytics', async () => {
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());
    const connect = async () => {
      const response = await stub.fetch(
        new Request('https://pet-clicker.test/api/stream', {
          headers: {Upgrade: 'websocket'},
        }),
      );
      const socket = response.webSocket;
      if (!socket) throw new Error('Missing WebSocket on upgrade response');
      socket.accept();
      return socket;
    };

    const first = await connect();
    expect((await nextSocketMessage<InitialStateEvent>(first)).presence).toBe(
      1,
    );

    const second = await connect();
    expect(
      (await nextSocketMessage<InitialStateEvent>(second)).presence,
    ).toBe(2);

    const collecting = collectSocketMessages<ClickBatchEvent>(first, 1_000);
    await stub.recordClick(clickPayload());
    const [frame] = await collecting;
    expect(frame?.presence).toBe(2);

    first.close(1000, 'Test complete');
    second.close(1000, 'Test complete');
  });

  it('drops a socket that died without a close frame', async () => {
    const stub = env.PET_CLICKER.getByName(crypto.randomUUID());
    const response = await stub.fetch(
      new Request('https://pet-clicker.test/api/stream', {
        headers: {Upgrade: 'websocket'},
      }),
    );
    response.webSocket?.accept();

    await runInDurableObject(stub, (instance: PetClicker, state) => {
      const [server] = state.getWebSockets();
      expect(server).toBeDefined();

      // 1006 is synthesised locally when the connection drops -- a phone leaving
      // a tunnel. Echoing it back would throw and leave the socket in the
      // broadcast set forever.
      expect(() => {
        instance.webSocketClose(server, 1006, '', false);
      }).not.toThrow();

      expect(server.readyState).not.toBe(WebSocket.OPEN);
    });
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
