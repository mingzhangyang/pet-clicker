import {describe, expect, it} from 'vitest';
import {
  FACT_CARD_CATALOG,
  reconcileFactCardCollection,
} from '../src/lib/fact-card-catalog';
import {nextRewardGoals} from '../src/lib/reward-goals';
import {reachedGlobalMilestone} from '../src/lib/global-milestones';
import {
  INITIAL_COMBO_STATE,
  nextCombo,
  COMBO_WINDOW_MS,
} from '../src/lib/pet-tricks';

describe('reward goals', () => {
  it('shows the next level and the separate return path', () => {
    expect(nextRewardGoals([], 1, 0)).toEqual({level: 2, streakDays: 7});
    const earned = reconcileFactCardCollection(null, 14, 7).collection
      .unlockedIds;
    expect(nextRewardGoals(earned, 14, 7)).toEqual({level: 16, streakDays: 14});
  });
  it('does not advertise already-earned cards after a missed visit', () => {
    const earned = reconcileFactCardCollection(null, 14, 14).collection
      .unlockedIds;
    expect(nextRewardGoals(earned, 14, 1).streakDays).toBe(21);
    expect(
      nextRewardGoals(
        FACT_CARD_CATALOG.map((card) => card.id),
        58,
        0,
      ),
    ).toEqual({level: null, streakDays: null});
  });
});

describe('global milestones', () => {
  it('requires a real nonnegative integer total and a reached threshold', () => {
    for (const count of [null, NaN, Infinity, -1, 999, 1_000.5]) {
      expect(reachedGlobalMilestone(count)).toBeNull();
    }
    expect(reachedGlobalMilestone(1_000)).toBe(1_000);
    expect(reachedGlobalMilestone(1_000_123)).toBe(1_000_000);
  });
});

describe('combo celebrations', () => {
  it('celebrates 50 and 100 once each without changing ordinary feedback', () => {
    let state = INITIAL_COMBO_STATE;
    const milestones: number[] = [];
    for (let i = 1; i <= 110; i += 1) {
      const result = nextCombo(state, 1_000 + i * 200);
      state = result.state;
      if (result.milestone !== null) milestones.push(result.milestone);
      expect(result.comboHit).toBe(i % 5 === 0);
    }
    expect(milestones).toEqual([50, 100]);
    const reset = nextCombo(state, state.lastClickAt + COMBO_WINDOW_MS);
    expect(reset.state.streak).toBe(1);
    expect(reset.milestone).toBeNull();
  });
});
