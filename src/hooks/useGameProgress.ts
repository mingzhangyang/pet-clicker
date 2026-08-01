import {useCallback, useEffect, useRef, useState} from 'react';

export interface GameProgress {
  version: 1;
  level: number;
  affection: number;
}

const PROGRESS_STORAGE_KEY = 'pet-clicker-game-progress';
const AFFECTION_PER_INTERACTION = 5;
const AFFECTION_PER_LEVEL = 100;
const PERSIST_DELAY_MS = 500;

const INITIAL_PROGRESS: GameProgress = {
  version: 1,
  level: 1,
  affection: 0,
};

export function parseGameProgress(value: unknown): GameProgress {
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as {version?: unknown}).version !== 1
  ) {
    return INITIAL_PROGRESS;
  }
  const candidate = value as {level?: unknown; affection?: unknown};
  const level =
    typeof candidate.level === 'number' &&
    Number.isInteger(candidate.level) &&
    candidate.level >= 1 &&
    candidate.level <= 1_000_000
      ? candidate.level
      : 1;
  const affection =
    typeof candidate.affection === 'number' &&
    Number.isFinite(candidate.affection)
      ? Math.min(
          95,
          Math.max(
            0,
            Math.floor(candidate.affection / AFFECTION_PER_INTERACTION) *
              AFFECTION_PER_INTERACTION,
          ),
        )
      : 0;
  return {version: 1, level, affection};
}

function storedProgress(): GameProgress {
  try {
    const value = localStorage.getItem(PROGRESS_STORAGE_KEY);
    return value ? parseGameProgress(JSON.parse(value)) : INITIAL_PROGRESS;
  } catch {
    return INITIAL_PROGRESS;
  }
}

function persist(progress: GameProgress): void {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Progress remains available for this page load.
  }
}

export default function useGameProgress() {
  const [progress, setProgress] = useState<GameProgress>(storedProgress);
  const progressRef = useRef(progress);

  // `localStorage` is synchronous, and petting is a held-down-thumb activity,
  // so writing on every interaction put a blocking serialize on the click path.
  // The trailing write is paired with one on the way out, so a visitor who
  // closes the tab mid-burst still keeps the level they just earned.
  useEffect(() => {
    progressRef.current = progress;
    const timer = window.setTimeout(() => persist(progress), PERSIST_DELAY_MS);
    const flush = () => persist(progressRef.current);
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
  }, [progress]);

  const advance = useCallback(() => {
    const current = progressRef.current;
    const total = current.affection + AFFECTION_PER_INTERACTION;
    const leveledUp = total >= AFFECTION_PER_LEVEL;
    const next: GameProgress = {
      version: 1,
      level: current.level + (leveledUp ? 1 : 0),
      affection: leveledUp ? total - AFFECTION_PER_LEVEL : total,
    };
    progressRef.current = next;
    setProgress(next);
    return {leveledUp, progress: next};
  }, []);

  return {
    progress,
    advance,
    affectionPerInteraction: AFFECTION_PER_INTERACTION,
  };
}
