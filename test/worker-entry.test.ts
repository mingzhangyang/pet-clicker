import {env, exports} from 'cloudflare:workers';
import {beforeAll, describe, expect, it, vi} from 'vitest';
import type {ClickBatchEvent, InitialStateEvent} from '../shared/types';
import {coarsenCoordinates, isCoarseCoordinate} from '../shared/location';
import {INITIAL_GLOBAL_CLICKS} from '../worker/pet-clicker';
import {applyCommunityMigrations} from './support/community';
import {clickPayload, clickRequest, exhaustRateLimit} from './support/requests';
import {
  nextSocketMessage,
  socketMessageMatching,
} from './support/websocket';
import {sha256} from './support/community';

beforeAll(applyCommunityMigrations);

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

  it('streams multipart uploads without Content-Length and rejects oversized streams with 413', async () => {
    const boundary = '----pet-clicker-stream-test';
    const smallPayload = new TextEncoder().encode(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="nickname"\r\n\r\n` +
        `Mochi\r\n` +
        `--${boundary}--\r\n`,
    );
    const smallStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(smallPayload);
        controller.close();
      },
    });
    const smallRequest = new Request('https://example.com/api/pets', {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'CF-Connecting-IP': '192.0.2.81',
      },
      body: smallStream,
    });
    expect(smallRequest.headers.has('Content-Length')).toBe(false);
    const smallResponse = await exports.default.fetch(smallRequest);
    expect(smallResponse.status).toBe(400);

    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= 11) {
          controller.close();
          return;
        }
        sent += 1;
        controller.enqueue(chunk);
      },
    });
    const oversizedRequest = new Request('https://example.com/api/pets', {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'CF-Connecting-IP': '192.0.2.82',
      },
      body: oversizedStream,
    });
    expect(oversizedRequest.headers.has('Content-Length')).toBe(false);
    const oversizedResponse = await exports.default.fetch(oversizedRequest);
    expect(oversizedResponse.status).toBe(413);
    expect(await oversizedResponse.json()).toEqual({
      error: 'Upload must be smaller than 10 MB',
    });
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


});
