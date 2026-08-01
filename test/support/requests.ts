import {expect} from 'vitest';

export function clickPayload() {
  return {
    eventId: crypto.randomUUID(),
    count: 1 as const,
    lat: 40.7128,
    lng: -74.006,
  };
}

export function clickRequest(payload: unknown = clickPayload()): Request {
  return new Request('https://example.com/api/click', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
}

export async function exhaustRateLimit(
  limiter: RateLimit,
  key: string,
  limit: number,
): Promise<void> {
  for (let attempt = 0; attempt < limit; attempt += 1) {
    expect(await limiter.limit({key})).toEqual({success: true});
  }
}
