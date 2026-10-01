/** Shared interactions, not people, donations or real-world pet care. */
export const GLOBAL_MILESTONES = [
  1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000,
] as const;

export function reachedGlobalMilestone(count: number | null): number | null {
  if (count === null || !Number.isSafeInteger(count) || count < 0) return null;
  return (
    [...GLOBAL_MILESTONES].reverse().find((threshold) => count >= threshold) ??
    null
  );
}

export const GLOBAL_MILESTONE_DISMISSED_KEY =
  'pet-clicker-global-milestone-dismissed';
export const GLOBAL_MILESTONE_VIEWED_KEY = 'pet-clicker-global-milestone-viewed';

/** The highest milestone recorded under `key`, or 0 when none is stored. */
export function readStoredMilestone(key: string): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function writeStoredMilestone(key: string, milestone: number): void {
  try {
    localStorage.setItem(key, String(milestone));
  } catch {
    // Still applies for this page load.
  }
}
