import {sha256Hex} from './crypto';
import {jsonError} from './http';
import {isUuid} from './validation';

const VISITOR_HEADER = 'X-Pet-Visitor-Id';

export type RateLimitCategory =
  | 'click'
  | 'click-network'
  | 'upload'
  | 'report'
  | 'location'
  | 'metrics'
  | 'browse'
  | 'map'
  | 'share-image'
  | 'stream'
  | 'image'
  | 'private-read'
  | 'public-detail';

async function rateLimitKey(
  request: Request,
  category: RateLimitCategory,
): Promise<string | null> {
  const visitorId = request.headers.get(VISITOR_HEADER);
  if (category === 'click' && visitorId && !isUuid(visitorId)) return null;
  const identity =
    category === 'click' && visitorId
      ? `visitor:${visitorId}`
      : `network:${request.headers.get('CF-Connecting-IP') ?? 'unknown'}`;
  return sha256Hex(`${category}:${identity}`);
}

export async function enforceRateLimit(
  request: Request,
  limiter: RateLimit,
  category: RateLimitCategory,
  retryAfter: 10 | 60,
): Promise<Response | null> {
  const key = await rateLimitKey(request, category);
  if (!key) return jsonError('Invalid visitor identity', 400);

  try {
    const {success} = await limiter.limit({key});
    if (success) return null;
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      message: 'rate_limiter_failed',
      category,
      error: error instanceof Error ? error.message : String(error),
    }));
    return jsonError('Request protection is temporarily unavailable', 503, {
      'Retry-After': String(retryAfter),
    });
  }

  console.warn(JSON.stringify({
    level: 'warn',
    message: 'request_rate_limited',
    category,
  }));
  return jsonError('Too many requests. Try again shortly.', 429, {
    'Retry-After': String(retryAfter),
  });
}
