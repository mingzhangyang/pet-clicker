import {randomHexToken, sha256Hex} from '../crypto';
import type {OwnerRow} from './types';

interface TurnstileResponse {
  success: boolean;
  hostname?: string;
  action?: string;
}

export type TurnstileAction = 'upload' | 'report';

const TURNSTILE_TIMEOUT_MS = 10_000;
// Cloudflare's official dummy secret and the local test secret return synthetic
// hostnames/actions, so hostname and action pinning only applies to real keys.
const TEST_TURNSTILE_SECRETS = new Set([
  '1x0000000000000000000000000000000AA',
  'test-only',
]);

export const randomToken = randomHexToken;
export const hashToken = sha256Hex;

export function bearerToken(request: Request): string | null {
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const token = authorization.slice('Bearer '.length);
  return /^[0-9a-f]{64}$/u.test(token) ? token : null;
}

export async function ownerFromRequest(
  request: Request,
  env: Pick<Env, 'COMMUNITY_DB'>,
): Promise<OwnerRow | null> {
  const token = bearerToken(request);
  if (!token) return null;
  return env.COMMUNITY_DB.prepare(
    'SELECT id, token_hash FROM owners WHERE token_hash = ?',
  )
    .bind(await hashToken(token))
    .first<OwnerRow>();
}

function expectedTurnstileHostname(publicBaseUrl?: string): string | null {
  if (!publicBaseUrl) return null;
  try {
    return new URL(publicBaseUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function verifyTurnstile(
  token: string,
  env: Pick<Env, 'TURNSTILE_SECRET'> & Partial<Pick<Env, 'PUBLIC_BASE_URL'>>,
  options?: {
    remoteIp?: string | null;
    expectedAction?: TurnstileAction;
    fetcher?: typeof fetch;
  },
): Promise<boolean> {
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET) return false;
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET,
    response: token,
    idempotency_key: crypto.randomUUID(),
  });
  if (options?.remoteIp) {
    body.set('remoteip', options.remoteIp);
  }

  let result: unknown;
  try {
    const fetcher = options?.fetcher ?? fetch;
    const response = await fetcher(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
        body,
      },
    );
    if (!response.ok) return false;
    result = await response.json();
  } catch {
    return false;
  }

  if (
    typeof result !== 'object' ||
    result === null ||
    (result as TurnstileResponse).success !== true
  ) {
    return false;
  }

  if (TEST_TURNSTILE_SECRETS.has(env.TURNSTILE_SECRET)) {
    return true;
  }

  const parsed = result as TurnstileResponse;
  const expectedHost = expectedTurnstileHostname(env.PUBLIC_BASE_URL);
  if (
    expectedHost &&
    (typeof parsed.hostname !== 'string' ||
      parsed.hostname.toLowerCase() !== expectedHost)
  ) {
    return false;
  }
  if (options?.expectedAction && parsed.action !== options.expectedAction) {
    return false;
  }
  return true;
}
