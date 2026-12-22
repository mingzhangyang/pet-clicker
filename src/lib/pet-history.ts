import type {PetSummary} from '../../shared/types';
import {isPetSummary} from './pet-guards';

export const PET_HISTORY_STORAGE_KEY = 'pet-clicker-recent-pets';
export const MAX_PET_HISTORY = 15;

export function parsePetHistory(value: unknown): PetSummary[] {
  if (!Array.isArray(value)) return [];
  const valid: PetSummary[] = [];
  for (const entry of value) {
    if (!isPetSummary(entry)) continue;
    if (valid.at(-1)?.id === entry.id) continue;
    valid.push(entry);
  }
  return valid.slice(-MAX_PET_HISTORY);
}

export function pushPetHistory(
  history: readonly PetSummary[],
  pet: PetSummary,
): PetSummary[] {
  if (history.at(-1)?.id === pet.id) {
    return [...history.slice(0, -1), pet];
  }
  return [...history, pet].slice(-MAX_PET_HISTORY);
}

export function popPetHistory(history: readonly PetSummary[]): {
  pet: PetSummary | null;
  rest: PetSummary[];
} {
  if (history.length === 0) {
    return {pet: null, rest: []};
  }
  return {
    pet: history[history.length - 1],
    rest: history.slice(0, -1),
  };
}

export function readPetHistory(): PetSummary[] {
  try {
    const raw = sessionStorage.getItem(PET_HISTORY_STORAGE_KEY);
    return raw ? parsePetHistory(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function writePetHistory(history: readonly PetSummary[]): void {
  try {
    sessionStorage.setItem(PET_HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Session history stays in memory for this visit.
  }
}
