import type {
  CommunityConfig,
  PetSummary,
  PublicPetLocation,
} from '../../shared/types';

export function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isPublicPetLocation(
  value: unknown,
): value is PublicPetLocation {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.city === 'string' &&
    (value.region === null || typeof value.region === 'string') &&
    typeof value.countryCode === 'string' &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  );
}

export function isPetSummary(value: unknown): value is PetSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nickname === 'string' &&
    typeof value.bio === 'string' &&
    typeof value.imageUrl === 'string' &&
    typeof value.petCount === 'number' &&
    Number.isFinite(value.petCount) &&
    (value.expiresAt === null || typeof value.expiresAt === 'string') &&
    (value.location === null || isPublicPetLocation(value.location))
  );
}

export function isCommunityConfig(value: unknown): value is CommunityConfig {
  return (
    isRecord(value) &&
    typeof value.communityEnabled === 'boolean' &&
    typeof value.petLocationsEnabled === 'boolean' &&
    typeof value.turnstileSiteKey === 'string'
  );
}
