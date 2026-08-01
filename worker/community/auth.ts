import {randomHexToken, sha256Hex} from '../crypto';
import type {OwnerRow} from './types';

interface TurnstileResponse {
  success: boolean;
}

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

export async function verifyTurnstile(
  token: string,
  env: Pick<Env, 'TURNSTILE_SECRET'>,
): Promise<boolean> {
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET) return false;
  const body = new FormData();
  body.set('secret', env.TURNSTILE_SECRET);
  body.set('response', token);
  body.set('idempotency_key', crypto.randomUUID());
  const response = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {method: 'POST', body},
  );
  if (!response.ok) return false;
  const result: unknown = await response.json();
  return (
    typeof result === 'object' &&
    result !== null &&
    (result as TurnstileResponse).success === true
  );
}
