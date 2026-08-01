import type {
  OwnedPet,
  PetSummary,
  PublicPetLocation,
} from '../../shared/types';
import type {PetRow} from './types';

function timestampToIso(timestamp: number | null): string | null {
  return timestamp === null ? null : new Date(timestamp).toISOString();
}

function publicImageUrl(petId: string): string {
  return `/api/pets/${encodeURIComponent(petId)}/image`;
}

export function rowLocation(row: PetRow): PublicPetLocation | null {
  return row.location_id &&
    row.location_label &&
    row.location_city &&
    row.location_country_code &&
    row.location_lat !== null &&
    row.location_lng !== null
    ? {
        id: row.location_id,
        label: row.location_label,
        city: row.location_city,
        region: row.location_region,
        countryCode: row.location_country_code,
        lat: row.location_lat,
        lng: row.location_lng,
      }
    : null;
}

export function petSummary(row: PetRow): PetSummary {
  return {
    id: row.id,
    nickname: row.nickname,
    bio: row.bio,
    imageUrl: publicImageUrl(row.id),
    petCount: row.pet_count,
    expiresAt: timestampToIso(row.expires_at),
    location: rowLocation(row),
  };
}

export function ownedPet(row: PetRow): OwnedPet {
  return {
    ...petSummary(row),
    imageUrl: '/api/my-pet/image',
    status: row.status === 'deleted' ? 'expired' : row.status,
    moderationMessage: row.moderation_message,
  };
}

export async function publicPetRow(
  petId: string,
  env: Pick<Env, 'COMMUNITY_DB'>,
): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare(
    `SELECT *
     FROM pets
     WHERE id = ? AND status = 'approved' AND expires_at > ?`,
  )
    .bind(petId, Date.now())
    .first<PetRow>();
}

export async function publicPetSummary(
  petId: string,
  env: Pick<Env, 'COMMUNITY_DB'>,
): Promise<PetSummary | null> {
  const pet = await publicPetRow(petId, env);
  return pet ? petSummary(pet) : null;
}

export async function currentOwnedPet(
  ownerId: string,
  env: Pick<Env, 'COMMUNITY_DB'>,
): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare(
    `SELECT *
     FROM pets
     WHERE owner_id = ?
       AND status IN ('pending', 'review', 'approved', 'rejected')
     ORDER BY created_at DESC
     LIMIT 1`,
  )
    .bind(ownerId)
    .first<PetRow>();
}

export async function petById(
  petId: string,
  env: Pick<Env, 'COMMUNITY_DB'>,
): Promise<PetRow | null> {
  return env.COMMUNITY_DB.prepare('SELECT * FROM pets WHERE id = ?')
    .bind(petId)
    .first<PetRow>();
}
