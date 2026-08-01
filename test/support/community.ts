import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {PublicPetLocation} from '../../shared/types';

export const TEST_WEBP = Uint8Array.from(
  atob(
    'UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoIAAgAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=',
  ),
  (character) => character.charCodeAt(0),
);

export async function applyCommunityMigrations(): Promise<void> {
  const testEnv = env as typeof env & {
    TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
  };
  await applyD1Migrations(env.COMMUNITY_DB, testEnv.TEST_MIGRATIONS);
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function insertPet(options?: {
  ownerToken?: string;
  status?: 'pending' | 'approved' | 'review';
  location?: PublicPetLocation;
}) {
  const ownerToken =
    options?.ownerToken ?? crypto.randomUUID().replaceAll('-', '').repeat(2);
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
