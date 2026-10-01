import {FACT_CARD_CATALOG, type FactCardId} from './fact-card-catalog';

/** Already-earned cards stay earned even if a visit streak later lapses. */
export function nextRewardGoals(
  unlockedIds: readonly FactCardId[],
  level: number,
  streakDays: number,
) {
  const earned = new Set(unlockedIds);
  const remaining = FACT_CARD_CATALOG.filter((card) => !earned.has(card.id));
  return {
    // Takes the minimum rather than the first match so the answer does not
    // depend on the catalog staying sorted by level.
    level:
      remaining
        .map((card) => card.unlockLevel)
        .filter((unlockLevel) => unlockLevel > level)
        .sort((a, b) => a - b)[0] ?? null,
    streakDays:
      remaining
        .map((card) => card.unlockStreakDays)
        .filter(
          (days): days is number => days !== undefined && days > streakDays,
        )
        .sort((a, b) => a - b)[0] ?? null,
  };
}
