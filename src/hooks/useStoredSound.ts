import {
  useCallback,
  useEffect,
  useState,
  type SetStateAction,
} from 'react';

const SOUND_STORAGE_KEY = 'pet-clicker-sound-enabled';
const SOUND_PROMPT_STORAGE_KEY = 'pet-clicker-sound-prompt-seen';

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

function storedSoundPromptSeen(): boolean {
  try {
    return localStorage.getItem(SOUND_PROMPT_STORAGE_KEY) === 'true';
  } catch {
    return false;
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
  const [soundPromptSeen, setSoundPromptSeen] = useState(
    () => storedSoundPromptSeen() || storedSoundPreferenceSet(),
  );
  const [soundPromptOpen, setSoundPromptOpen] = useState(false);

  const markPromptSeen = useCallback(() => {
    setSoundPromptSeen(true);
    try {
      localStorage.setItem(SOUND_PROMPT_STORAGE_KEY, 'true');
    } catch {
      // The prompt still remains one-time for this page load.
    }
  }, []);

  useEffect(() => {
    if (!soundPreferenceSet) return;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // The preference still applies for this page load.
    }
  }, [soundEnabled, soundPreferenceSet]);

  const setSoundEnabled = useCallback(
    (next: SetStateAction<boolean>) => {
      setSoundEnabledState(next);
      setSoundPreferenceSet(true);
      markPromptSeen();
      setSoundPromptOpen(false);
    },
    [markPromptSeen],
  );

  const promptForSound = useCallback(() => {
    if (soundEnabled || soundPromptSeen) return;
    markPromptSeen();
    setSoundPromptOpen(true);
  }, [markPromptSeen, soundEnabled, soundPromptSeen]);

  const dismissSoundPrompt = useCallback(() => {
    setSoundEnabled(false);
  }, [setSoundEnabled]);

  return {
    soundEnabled,
    setSoundEnabled,
    promptForSound,
    soundPromptOpen,
    dismissSoundPrompt,
  };
}
