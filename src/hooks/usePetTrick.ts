import {useCallback, useEffect, useRef, useState} from 'react';
import {
  INITIAL_TRICK_STATE,
  TRICK_DURATION_MS,
  nextTrick,
  type PetTrick,
  type TrickState,
} from '../lib/pet-tricks';

export default function usePetTrick() {
  const [trick, setTrick] = useState<PetTrick | null>(null);
  const stateRef = useRef<TrickState>(INITIAL_TRICK_STATE);
  const activeRef = useRef<PetTrick | null>(null);
  const timerRef = useRef(0);

  useEffect(() => {
    return () => window.clearTimeout(timerRef.current);
  }, []);

  const rollTrick = useCallback((): PetTrick | null => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return null;
    }
    // A trick already on screen wins: restarting it mid-flight on a fast
    // clicker would read as a twitch rather than a somersault.
    if (activeRef.current) {
      return null;
    }

    const result = nextTrick(stateRef.current);
    stateRef.current = result.state;
    if (!result.trick) {
      return null;
    }

    activeRef.current = result.trick;
    setTrick(result.trick);
    timerRef.current = window.setTimeout(() => {
      activeRef.current = null;
      setTrick(null);
    }, TRICK_DURATION_MS[result.trick]);

    return result.trick;
  }, []);

  return {trick, rollTrick};
}
