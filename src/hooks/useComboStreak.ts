import {useCallback, useEffect, useRef, useState} from 'react';
import {
  INITIAL_COMBO_STATE,
  nextCombo,
  type ComboState,
} from '../lib/pet-tricks';

/**
 * Rewards rapid-fire clicking with a bigger flourish every `COMBO_EVERY`th
 * click in an unbroken streak, on top of the per-click trick/sound/text a
 * single slow pet already gets.
 *
 * Reduced-motion visitors still build a streak (the count is harmless), but
 * `registerClick` never reports a hit for them -- there is no particle burst
 * to gate, so the caller doesn't need its own reduced-motion branch.
 */
export default function useComboStreak() {
  const stateRef = useRef<ComboState>(INITIAL_COMBO_STATE);
  const [milestone, setMilestone] = useState<number | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const registerClick = useCallback((): boolean => {
    const result = nextCombo(stateRef.current, Date.now());
    stateRef.current = result.state;
    if (result.milestone !== null) {
      setMilestone(result.milestone);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setMilestone(null), 4_000);
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return result.comboHit;
  }, []);

  return {registerClick, milestone};
}
