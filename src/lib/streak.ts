export const STREAK_STORAGE_KEY = 'pet-clicker-streak';

export interface StreakStateV1 {
  version: 1;
  /** Consecutive days visited, counting today. */
  count: number;
  /** The best `count` this browser has ever reached -- a gentler thing to
   *  celebrate than a number that can go down. */
  longestCount: number;
  /** Local `YYYY-MM-DD` of the last day this was reconciled against. Not UTC:
   *  a visitor's "today" is their own calendar day, not Greenwich's. */
  lastActiveDate: string;
}

export const INITIAL_STREAK: StreakStateV1 = {
  version: 1,
  count: 0,
  longestCount: 0,
  lastActiveDate: '',
};

/** Milestones that trigger a reveal card. Deliberately not a currency/shop --
 *  just a reason to notice you've kept coming back. */
export const STREAK_MILESTONES: readonly number[] = [3, 7, 14, 30, 60, 100];

/** Next milestone strictly above `count`, or `null` once every milestone is passed. */
export function nextStreakMilestone(count: number): number | null {
  return STREAK_MILESTONES.find((milestone) => milestone > count) ?? null;
}

/**
 * A missed day this recent still forgives the streak instead of resetting
 * it -- one calendar day of slack, matching the "gentle, no shaming" tone
 * the rest of the game already has. Only a longer gap starts over.
 */
const GRACE_DAYS = 1;

/** Local (not UTC) `YYYY-MM-DD` for "today" as this browser sees it. */
export function todayLocalDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Whole calendar days between two `YYYY-MM-DD` strings, or `null` if either
 *  is malformed. Built from local Y/M/D components (not `Date.parse`, which
 *  reads a bare `YYYY-MM-DD` as UTC midnight) so this agrees with
 *  `todayLocalDate()` about what day it is. */
function daysBetween(from: string, to: string): number | null {
  if (!DATE_PATTERN.test(from) || !DATE_PATTERN.test(to)) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const fromMs = new Date(fy, fm - 1, fd).getTime();
  const toMs = new Date(ty, tm - 1, td).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Defensive parse only -- does not compare against "today." Deliberately
 * separate from `reconcileStreak` so loading stored state (e.g. on mount)
 * doesn't itself consume a day transition; only an actual call to
 * `reconcileStreak` with today's date should ever do that, which is why
 * `useStreak` calls this for its initial state and saves `reconcileStreak`
 * for `recordVisit()`.
 */
export function parseStreak(value: unknown): StreakStateV1 {
  if (typeof value !== 'object' || value === null) return INITIAL_STREAK;
  const candidate = value as {
    version?: unknown;
    count?: unknown;
    longestCount?: unknown;
    lastActiveDate?: unknown;
  };
  if (candidate.version !== 1) return INITIAL_STREAK;
  const count =
    typeof candidate.count === 'number' &&
    Number.isInteger(candidate.count) &&
    candidate.count >= 0
      ? candidate.count
      : 0;
  const longestCount =
    typeof candidate.longestCount === 'number' &&
    Number.isInteger(candidate.longestCount) &&
    candidate.longestCount >= 0
      ? Math.max(candidate.longestCount, count)
      : count;
  const lastActiveDate =
    typeof candidate.lastActiveDate === 'string' &&
    DATE_PATTERN.test(candidate.lastActiveDate)
      ? candidate.lastActiveDate
      : '';
  return {version: 1, count, longestCount, lastActiveDate};
}

export interface ReconciledStreak {
  state: StreakStateV1;
  /** `true` only the first time a given calendar day is reconciled -- a
   *  second call the same day (e.g. a second click) is a no-op, not a
   *  reason to re-check milestones. */
  isNewDay: boolean;
}

/**
 * The streak count still live as of `today`, without mutating stored state.
 *
 * Used on render before `recordVisit()` runs so a visitor returning after more
 * than the grace window doesn't briefly see an old streak badge that drops to
 * 1 on their first tap.
 */
export function activeStreakCount(state: StreakStateV1, today: string): number {
  if (state.count <= 0) return 0;
  const gap = daysBetween(state.lastActiveDate, today);
  if (gap === null || gap < 0 || gap > 1 + GRACE_DAYS) {
    return 0;
  }
  return state.count;
}

/**
 * Today's local date is the source of truth, the same way level is for fact
 * cards: this recomputes the streak from stored state plus "what day is it
 * now," rather than trusting a delta the caller worked out itself.
 */
export function reconcileStreak(
  value: unknown,
  today: string,
): ReconciledStreak {
  const stored = parseStreak(value);

  if (stored.lastActiveDate === today) {
    return {state: stored, isNewDay: false};
  }

  const gap = daysBetween(stored.lastActiveDate, today);
  let count: number;
  if (gap === 1) {
    // Visited yesterday: the streak continues.
    count = stored.count + 1;
  } else if (gap !== null && gap >= 2 && gap <= 1 + GRACE_DAYS) {
    // Missed a day, but still inside the grace window: neither punished nor
    // credited, just carried forward as-is.
    count = stored.count;
  } else {
    // No prior date, a gap too large to forgive, or a clock that moved
    // backwards -- all read the same way: a fresh start, not a "broken"
    // streak worth announcing as a loss.
    count = 1;
  }

  return {
    state: {
      version: 1,
      count,
      longestCount: Math.max(stored.longestCount, count),
      lastActiveDate: today,
    },
    isNewDay: true,
  };
}
