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
    level:
      remaining.find((card) => card.unlockLevel > level)?.unlockLevel ?? null,
    streakDays:
      remaining
        .map((card) => card.unlockStreakDays)
        .filter(
          (days): days is number => days !== undefined && days > streakDays,
        )
        .sort((a, b) => a - b)[0] ?? null,
  };
}
