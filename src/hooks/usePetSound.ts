import {useCallback, useEffect, useRef} from 'react';

const PET_SOUND_COOLDOWN_MS = 70;

export default function usePetSound(enabled: boolean) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastPetSoundAtRef = useRef(0);

  useEffect(() => {
    return () => {
      if (audioContextRef.current) {
        void audioContextRef.current.close();
      }
    };
  }, []);

  return useCallback(
    (kind: 'pet' | 'milestone') => {
      if (!enabled) return;

      const now = performance.now();
      if (
        kind === 'pet' &&
        now - lastPetSoundAtRef.current < PET_SOUND_COOLDOWN_MS
      ) {
        return;
      }
      lastPetSoundAtRef.current = now;

      try {
        const context = audioContextRef.current ?? new AudioContext();
        audioContextRef.current = context;

        const play = () => {
          const start = context.currentTime;
          const notes =
            kind === 'milestone'
              ? [
                  {frequency: 523.25, offset: 0},
                  {frequency: 659.25, offset: 0.07},
                  {frequency: 783.99, offset: 0.14},
                ]
              : [{frequency: 280 + Math.random() * 70, offset: 0}];

          for (const note of notes) {
            const noteStart = start + note.offset;
            const duration = kind === 'milestone' ? 0.18 : 0.13;
            const oscillator = context.createOscillator();
            const gain = context.createGain();

            oscillator.type = kind === 'milestone' ? 'sine' : 'triangle';
            oscillator.frequency.setValueAtTime(note.frequency, noteStart);
            oscillator.frequency.exponentialRampToValueAtTime(
              note.frequency * (kind === 'milestone' ? 1.04 : 1.35),
              noteStart + duration,
            );
            gain.gain.setValueAtTime(0.0001, noteStart);
            gain.gain.exponentialRampToValueAtTime(
              kind === 'milestone' ? 0.075 : 0.055,
              noteStart + 0.01,
            );
            gain.gain.exponentialRampToValueAtTime(
              0.0001,
              noteStart + duration,
            );

            oscillator.connect(gain).connect(context.destination);
            // Petting builds a handful of nodes a second. The graph is meant to
            // release them once a source finishes, but unhooking them here is
            // what makes that true on every engine rather than most.
            oscillator.addEventListener('ended', () => {
              oscillator.disconnect();
              gain.disconnect();
            });
            oscillator.start(noteStart);
            oscillator.stop(noteStart + duration + 0.02);
          }
        };

        if (context.state === 'suspended') {
          void context.resume().then(play).catch(() => undefined);
        } else {
          play();
        }
      } catch (error) {
        console.warn('Audio error', error);
      }
    },
    [enabled],
  );
}
