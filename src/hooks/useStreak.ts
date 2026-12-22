import {useCallback, useEffect, useRef, useState} from 'react';
import {
  INITIAL_STREAK,
  STREAK_MILESTONES,
  STREAK_STORAGE_KEY,
  activeStreakCount,
  parseStreak,
  reconcileStreak,
  todayLocalDate,
  type StreakStateV1,
} from '../lib/streak';

const PERSIST_DELAY_MS = 500;

// A defensive parse only, not a reconciliation against today -- see the
// comment on `parseStreak`. Reconciling here would silently consume the
// "visited a new day" transition on page load, before `recordVisit()` (tied
// to an actual interaction) ever got a chance to notice and offer a
// milestone reveal for it.
function storedStreak(): StreakStateV1 {
  try {
    const value = localStorage.getItem(STREAK_STORAGE_KEY);
    return value ? parseStreak(JSON.parse(value)) : INITIAL_STREAK;
  } catch {
    return INITIAL_STREAK;
  }
}

function persist(state: StreakStateV1): void {
  try {
    localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Streak state remains available for this page load.
  }
}

/**
 * Same persistence shape as `useGameProgress`/`useFactCards`: a debounced
 * write with a `pagehide`/`visibilitychange` flush so a closed tab doesn't
 * lose today's visit.
 */
export default function useStreak() {
  const [streak, setStreak] = useState<StreakStateV1>(storedStreak);
  const streakRef = useRef(streak);
  const [milestone, setMilestone] = useState<number | null>(null);

  useEffect(() => {
    streakRef.current = streak;
    const timer = window.setTimeout(() => persist(streak), PERSIST_DELAY_MS);
    const flush = () => persist(streakRef.current);
    const flushOnHide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flushOnHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flushOnHide);
    };
  }, [streak]);

  /**
   * Call once per visit (the caller gates repeats, same as the
   * `first_pet_interaction` metric does) -- reconciling is cheap, but a
   * fresh object every click would re-render for no visible change since
   * the same-day branch is already a no-op in value, not just in effect.
   *
   * Returns the reconciled state synchronously, not just via the `streak`
   * it also schedules a re-render with -- a caller that needs the fresh
   * count *this same click* (e.g. to check a streak-gated fact-card unlock)
   * would otherwise read one render behind.
   */
  const recordVisit = useCallback((): StreakStateV1 => {
    const previousCount = streakRef.current.count;
    const reconciled = reconcileStreak(streakRef.current, todayLocalDate());
    streakRef.current = reconciled.state;
    setStreak(reconciled.state);
    if (
      reconciled.isNewDay &&
      reconciled.state.count !== previousCount &&
      STREAK_MILESTONES.includes(reconciled.state.count)
    ) {
      setMilestone(reconciled.state.count);
    }
    return reconciled.state;
  }, []);

  const displayCount = activeStreakCount(streak, todayLocalDate());

  return {
    streak,
    displayCount,
    milestone,
    recordVisit,
    dismissMilestone: () => setMilestone(null),
  };
}
