import {useCallback, useEffect, useRef, useState} from 'react';
import {
  FACT_CARD_STORAGE_KEY,
  reconcileFactCardCollection,
  type FactCardCollectionV1,
  type FactCardId,
} from '../lib/fact-card-catalog';

const PERSIST_DELAY_MS = 500;

function storedCollection(level: number, streakDays: number) {
  let value: unknown = null;
  try {
    const stored = localStorage.getItem(FACT_CARD_STORAGE_KEY);
    value = stored ? JSON.parse(stored) : null;
  } catch {
    // A clean reconciliation gives this page a usable in-memory collection.
  }
  return reconcileFactCardCollection(value, level, streakDays);
}

function persist(collection: FactCardCollectionV1): void {
  try {
    localStorage.setItem(FACT_CARD_STORAGE_KEY, JSON.stringify(collection));
  } catch {
    // The collection remains available for this page load.
  }
}

export default function useFactCards(initialLevel: number, initialStreakDays = 0) {
  const [initial] = useState(() => storedCollection(initialLevel, initialStreakDays));
  const [collection, setCollection] = useState(initial.collection);
  const [previewId, setPreviewId] = useState<FactCardId | null>(
    initial.previewId,
  );
  const collectionRef = useRef(collection);

  useEffect(() => {
    collectionRef.current = collection;
    const timer = window.setTimeout(
      () => persist(collection),
      PERSIST_DELAY_MS,
    );
    const flush = () => persist(collectionRef.current);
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
  }, [collection]);

  const unlockForLevel = useCallback(
    (level: number, streakDays = 0): FactCardId | null => {
      const reconciled = reconcileFactCardCollection(
        collectionRef.current,
        level,
        streakDays,
      );
      collectionRef.current = reconciled.collection;
      setCollection(reconciled.collection);
      setPreviewId(reconciled.previewId);
      const unlockedId = reconciled.addedIds.at(-1);
      return unlockedId ?? null;
    },
    [],
  );

  return {
    collection,
    previewId,
    unlockForLevel,
    dismissPreview: () => setPreviewId(null),
  };
}
