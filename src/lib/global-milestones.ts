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
