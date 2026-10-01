import {
  useCallback,
  useEffect,
  useState,
  type SetStateAction,
} from 'react';

const SOUND_STORAGE_KEY = 'pet-clicker-sound-enabled';

function storedSoundPreference(): boolean {
  try {
    // New visitors get the intended default. An explicit opt-out remains
    // sticky across visits, while the first tap is still a valid user gesture
    // for the Web Audio context.
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function storedSoundPreferenceSet(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export default function useStoredSound() {
  const [soundEnabled, setSoundEnabledState] = useState(storedSoundPreference);
  const [soundPreferenceSet, setSoundPreferenceSet] = useState(
    storedSoundPreferenceSet,
  );

  useEffect(() => {
    if (!soundPreferenceSet) return;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // The preference still applies for this page load.
    }
  }, [soundEnabled, soundPreferenceSet]);

  const setSoundEnabled = useCallback((next: SetStateAction<boolean>) => {
    setSoundEnabledState(next);
    setSoundPreferenceSet(true);
  }, []);

  return {soundEnabled, setSoundEnabled};
}
