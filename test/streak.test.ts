import {describe, expect, it} from 'vitest';
import {
  INITIAL_STREAK,
  STREAK_MILESTONES,
  activeStreakCount,
  nextStreakMilestone,
  reconcileStreak,
  todayLocalDate,
} from '../src/lib/streak';

describe('todayLocalDate', () => {
  it('formats as YYYY-MM-DD from local date parts, not UTC', () => {
    // A date picked away from midnight so a UTC-vs-local slip would show up
    // as a different calendar day rather than an identical string.
    const noon = new Date(2026, 0, 5, 12, 0, 0);
    expect(todayLocalDate(noon)).toBe('2026-01-05');
  });
});

describe('reconcileStreak', () => {
  it('starts a first-ever visit at a streak of one', () => {
    const result = reconcileStreak(null, '2026-01-05');
    expect(result.isNewDay).toBe(true);
    expect(result.state).toEqual({
      version: 1,
      count: 1,
      longestCount: 1,
      lastActiveDate: '2026-01-05',
    });
  });

  it('is a no-op the second time the same day is reconciled', () => {
    const first = reconcileStreak(null, '2026-01-05');
    const second = reconcileStreak(first.state, '2026-01-05');
    expect(second.isNewDay).toBe(false);
    expect(second.state).toEqual(first.state);
  });

  it('extends the streak on a visit the very next day', () => {
    const day1 = reconcileStreak(null, '2026-01-05');
    const day2 = reconcileStreak(day1.state, '2026-01-06');
    expect(day2.isNewDay).toBe(true);
    expect(day2.state.count).toBe(2);
    expect(day2.state.longestCount).toBe(2);
  });

  it('forgives exactly one missed day instead of resetting', () => {
    const day1 = reconcileStreak(null, '2026-01-05'); // count 1
    const day2 = reconcileStreak(day1.state, '2026-01-06'); // count 2
    // 2026-01-07 skipped entirely.
    const day3 = reconcileStreak(day2.state, '2026-01-08');
    expect(day3.isNewDay).toBe(true);
    expect(day3.state.count).toBe(2); // carried forward, not reset, not bumped
    expect(day3.state.longestCount).toBe(2);
  });

  it('resets to one once the gap is longer than the grace window', () => {
    const day1 = reconcileStreak(null, '2026-01-05'); // count 1
    const day2 = reconcileStreak(day1.state, '2026-01-06'); // count 2
    // Two full days skipped (07 and 08).
    const day3 = reconcileStreak(day2.state, '2026-01-09');
    expect(day3.state.count).toBe(1);
    expect(day3.state.longestCount).toBe(2); // the earlier best is kept
  });

  it('never lets longestCount fall below a personal best already reached', () => {
    const day1 = reconcileStreak(null, '2026-01-01');
    let state = day1.state;
    for (const date of ['2026-01-02', '2026-01-03', '2026-01-04']) {
      state = reconcileStreak(state, date).state;
    }
    expect(state.count).toBe(4);
    expect(state.longestCount).toBe(4);

    // A long gap resets count but must not erase the earlier best.
    const afterReset = reconcileStreak(state, '2026-02-01');
    expect(afterReset.state.count).toBe(1);
    expect(afterReset.state.longestCount).toBe(4);
  });

  it('treats a clock that moved backwards as a fresh start, not a crash', () => {
    const ahead = reconcileStreak(null, '2026-06-01');
    const behind = reconcileStreak(ahead.state, '2026-05-20');
    expect(behind.state.count).toBe(1);
    expect(behind.state.lastActiveDate).toBe('2026-05-20');
  });

  it('treats a corrupt or unversioned stored value as a clean first visit', () => {
    const result = reconcileStreak({garbage: true}, '2026-01-05');
    expect(result.state).toEqual({...INITIAL_STREAK, count: 1, longestCount: 1, lastActiveDate: '2026-01-05'});
  });

  it('defines milestones as an ascending list a reveal moment can check against', () => {
    expect(STREAK_MILESTONES).toEqual([...STREAK_MILESTONES].sort((a, b) => a - b));
    expect(STREAK_MILESTONES.every((n) => Number.isInteger(n) && n > 0)).toBe(true);
  });
});

describe('activeStreakCount', () => {
  it('returns zero for an empty streak', () => {
    expect(activeStreakCount(INITIAL_STREAK, '2026-01-05')).toBe(0);
  });

  it('keeps the streak visible on the same day, the next day, and inside the grace window', () => {
    const state = {
      version: 1 as const,
      count: 7,
      longestCount: 7,
      lastActiveDate: '2026-01-05',
    };
    expect(activeStreakCount(state, '2026-01-05')).toBe(7);
    expect(activeStreakCount(state, '2026-01-06')).toBe(7);
    expect(activeStreakCount(state, '2026-01-07')).toBe(7);
  });

  it('hides a lapsed streak before the next visit resets it', () => {
    const state = {
      version: 1 as const,
      count: 14,
      longestCount: 14,
      lastActiveDate: '2026-01-05',
    };
    expect(activeStreakCount(state, '2026-01-08')).toBe(0);
    expect(activeStreakCount(state, '2026-02-01')).toBe(0);
  });

  it('returns zero if the clock moved backwards or the stored date is malformed', () => {
    expect(
      activeStreakCount(
        {
          version: 1,
          count: 5,
          longestCount: 5,
          lastActiveDate: '2026-06-01',
        },
        '2026-05-20',
      ),
    ).toBe(0);
    expect(
      activeStreakCount(
        {
          version: 1,
          count: 5,
          longestCount: 5,
          lastActiveDate: 'not-a-date',
        },
        '2026-05-20',
      ),
    ).toBe(0);
  });
});

describe('nextStreakMilestone', () => {
  it('returns the next milestone strictly above the current count', () => {
    expect(nextStreakMilestone(0)).toBe(3);
    expect(nextStreakMilestone(2)).toBe(3);
    expect(nextStreakMilestone(3)).toBe(7);
    expect(nextStreakMilestone(14)).toBe(30);
    expect(nextStreakMilestone(99)).toBe(100);
    expect(nextStreakMilestone(100)).toBeNull();
    expect(nextStreakMilestone(150)).toBeNull();
  });
});
