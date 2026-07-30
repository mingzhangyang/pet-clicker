import {useEffect, useState} from 'react';

const SOUND_STORAGE_KEY = 'pet-clicker-sound-enabled';

function storedSoundPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export default function useStoredSound() {
  const [soundEnabled, setSoundEnabled] = useState(storedSoundPreference);
  useEffect(() => {
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // The preference still applies for this page load.
    }
  }, [soundEnabled]);
  return {soundEnabled, setSoundEnabled};
}
