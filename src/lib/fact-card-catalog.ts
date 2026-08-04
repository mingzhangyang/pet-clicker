export const FACT_CARD_STORAGE_KEY = 'pet-clicker-fact-card-collection';

export type FactCardId =
  | 'cat-slow-blink'
  | 'dog-follow-point'
  | 'cat-knows-name'
  | 'dog-owner-voice'
  | 'dog-human-faces'
  | 'cat-directed-speech'
  | 'human-reads-dog'
  | 'goat-happy-faces'
  | 'dog-matches-emotions'
  | 'cat-owner-voice'
  | 'horse-remembers-expression'
  | 'dog-gaze-oxytocin';

export interface FactCardCatalogEntry {
  id: FactCardId;
  unlockLevel: number;
  category: 'cat' | 'dog' | 'other';
  icon: string;
}

/** Kept tiny because the unlock state is part of the homepage's initial JS. */
export const FACT_CARD_CATALOG: readonly FactCardCatalogEntry[] = [
  {id: 'cat-slow-blink', unlockLevel: 2, category: 'cat', icon: '😺'},
  {id: 'dog-follow-point', unlockLevel: 3, category: 'dog', icon: '🐶'},
  {id: 'cat-knows-name', unlockLevel: 4, category: 'cat', icon: '🐱'},
  {id: 'dog-owner-voice', unlockLevel: 5, category: 'dog', icon: '🐕'},
  {id: 'dog-human-faces', unlockLevel: 6, category: 'dog', icon: '🐶'},
  {id: 'cat-directed-speech', unlockLevel: 7, category: 'cat', icon: '😸'},
  {id: 'human-reads-dog', unlockLevel: 8, category: 'dog', icon: '👀'},
  {id: 'goat-happy-faces', unlockLevel: 9, category: 'other', icon: '🐐'},
  {id: 'dog-matches-emotions', unlockLevel: 10, category: 'dog', icon: '🎭'},
  {id: 'cat-owner-voice', unlockLevel: 11, category: 'cat', icon: '👂'},
  {
    id: 'horse-remembers-expression',
    unlockLevel: 12,
    category: 'other',
    icon: '🐴',
  },
  {id: 'dog-gaze-oxytocin', unlockLevel: 13, category: 'dog', icon: '💞'},
];

export interface FactCardCollectionV1 {
  version: 1;
  unlockedIds: FactCardId[];
  announcedIds: FactCardId[];
}

const FACT_CARD_IDS = new Set<FactCardId>(
  FACT_CARD_CATALOG.map((card) => card.id),
);

export function isFactCardId(value: unknown): value is FactCardId {
  return typeof value === 'string' && FACT_CARD_IDS.has(value as FactCardId);
}

function validIds(value: unknown): FactCardId[] {
  if (!Array.isArray(value)) return [];
  const found = new Set(value.filter(isFactCardId));
  return FACT_CARD_CATALOG.filter((card) => found.has(card.id)).map(
    (card) => card.id,
  );
}

function normalizedLevel(level: number): number {
  return Number.isInteger(level) && level >= 1 ? level : 1;
}

export interface ReconciledFactCards {
  collection: FactCardCollectionV1;
  previewId: FactCardId | null;
  addedIds: FactCardId[];
}

/**
 * Level is the source of truth. Stored IDs remember what has been announced;
 * reconciliation also backfills browsers already above Level 1 at launch.
 */
export function reconcileFactCardCollection(
  value: unknown,
  level: number,
): ReconciledFactCards {
  const record =
    typeof value === 'object' && value !== null
      ? (value as {
          version?: unknown;
          unlockedIds?: unknown;
          announcedIds?: unknown;
        })
      : null;
  const supported = record?.version === 1;
  const previousUnlocked = supported ? validIds(record.unlockedIds) : [];
  const previousAnnounced = supported ? validIds(record.announcedIds) : [];
  const eligible = FACT_CARD_CATALOG.filter(
    (card) => card.unlockLevel <= normalizedLevel(level),
  ).map((card) => card.id);
  const eligibleSet = new Set(eligible);
  const previousUnlockedSet = new Set(
    previousUnlocked.filter((id) => eligibleSet.has(id)),
  );
  const previousAnnouncedSet = new Set(
    previousAnnounced.filter((id) => eligibleSet.has(id)),
  );
  const addedIds = eligible.filter((id) => !previousUnlockedSet.has(id));
  const unannounced = eligible.filter((id) => !previousAnnouncedSet.has(id));

  return {
    collection: {
      version: 1,
      unlockedIds: eligible,
      announcedIds: eligible,
    },
    previewId: unannounced.at(-1) ?? null,
    addedIds,
  };
}
