import type {OwnedPet, PetStatus} from '../../shared/types';

export const SEEN_MODERATION_KEY = 'pet-clicker-seen-moderation';

/**
 * The last moderation outcome the owner has actually looked at.
 *
 * The pet id is stored alongside the status so replacing a pet starts over
 * rather than inheriting the previous pet's read state.
 */
export interface SeenModeration {
  petId: string;
  status: PetStatus;
}

/**
 * Outcomes worth interrupting someone for. `pending` and `review` are not news:
 * the owner has just submitted and already saw that state on the page.
 */
const NOTIFIABLE: readonly PetStatus[] = ['approved', 'rejected'];

export function isNotifiableStatus(status: PetStatus): boolean {
  return NOTIFIABLE.includes(status);
}

export function parseSeenModeration(value: unknown): SeenModeration | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const candidate = value as {petId?: unknown; status?: unknown};
  if (
    typeof candidate.petId !== 'string' ||
    candidate.petId.length === 0 ||
    typeof candidate.status !== 'string'
  ) {
    return null;
  }
  return {
    petId: candidate.petId,
    status: candidate.status as PetStatus,
  };
}

/** Whether the owner has a moderation outcome they have not acknowledged. */
export function hasUnseenModeration(
  pet: OwnedPet | null,
  seen: SeenModeration | null,
): boolean {
  if (!pet || !isNotifiableStatus(pet.status)) {
    return false;
  }
  return seen === null || seen.petId !== pet.id || seen.status !== pet.status;
}

export function readSeenModeration(): SeenModeration | null {
  try {
    const raw = localStorage.getItem(SEEN_MODERATION_KEY);
    return raw ? parseSeenModeration(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeSeenModeration(pet: OwnedPet): void {
  try {
    localStorage.setItem(
      SEEN_MODERATION_KEY,
      JSON.stringify({petId: pet.id, status: pet.status}),
    );
  } catch {
    // The dot still clears for this page load.
  }
}
