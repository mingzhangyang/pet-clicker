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
  | 'dog-gaze-oxytocin'
  | 'cat-prefers-people'
  | 'dog-praise-over-treats'
  | 'rat-tickle-laughter'
  | 'cat-secure-base'
  | 'dog-yawn-contagion'
  | 'horse-heart-sync'
  | 'cat-welcome-back'
  | 'dog-cortisol-mirror'
  | 'rabbit-gentle-hands'
  | 'cat-knows-your-scent'
  | 'dog-guilty-look-myth'
  | 'dog-comforts-crying';

export interface FactCardCatalogEntry {
  id: FactCardId;
  /** Which edition this card ships in. Tier 2 is the level-14+ set that gives
   *  long-time players something new past the original 12-card cap. */
  tier: 1 | 2;
  unlockLevel: number;
  /**
   * Alternate unlock path for a handful of tier-2 cards: reachable by visit
   * streak instead of level, so a returning-but-not-grinding player can still
   * earn them. Unused by tier 1. Wired up once `useStreak` exists.
   */
  unlockStreakDays?: number;
  category: 'cat' | 'dog' | 'other';
  icon: string;
}

/** Kept tiny because the unlock state is part of the homepage's initial JS. */
export const FACT_CARD_CATALOG: readonly FactCardCatalogEntry[] = [
  {id: 'cat-slow-blink', tier: 1, unlockLevel: 2, category: 'cat', icon: '😺'},
  {id: 'dog-follow-point', tier: 1, unlockLevel: 3, category: 'dog', icon: '🐶'},
  {id: 'cat-knows-name', tier: 1, unlockLevel: 4, category: 'cat', icon: '🐱'},
  {id: 'dog-owner-voice', tier: 1, unlockLevel: 5, category: 'dog', icon: '🐕'},
  {id: 'dog-human-faces', tier: 1, unlockLevel: 6, category: 'dog', icon: '🐶'},
  {id: 'cat-directed-speech', tier: 1, unlockLevel: 7, category: 'cat', icon: '😸'},
  {id: 'human-reads-dog', tier: 1, unlockLevel: 8, category: 'dog', icon: '👀'},
  {id: 'goat-happy-faces', tier: 1, unlockLevel: 9, category: 'other', icon: '🐐'},
  {id: 'dog-matches-emotions', tier: 1, unlockLevel: 10, category: 'dog', icon: '🎭'},
  {id: 'cat-owner-voice', tier: 1, unlockLevel: 11, category: 'cat', icon: '👂'},
  {
    id: 'horse-remembers-expression',
    tier: 1,
    unlockLevel: 12,
    category: 'other',
    icon: '🐴',
  },
  {id: 'dog-gaze-oxytocin', tier: 1, unlockLevel: 13, category: 'dog', icon: '💞'},
  // Tier 2 -- unlock levels are spaced increasingly further apart on purpose
  // (14 -> 58), so this set reads as a long-tail set of milestones rather
  // than something a first session can grind through.
  {id: 'cat-prefers-people', tier: 2, unlockLevel: 14, category: 'cat', icon: '🐈'},
  {id: 'dog-praise-over-treats', tier: 2, unlockLevel: 16, category: 'dog', icon: '🐾'},
  {id: 'rat-tickle-laughter', tier: 2, unlockLevel: 18, category: 'other', icon: '🐀'},
  {id: 'cat-secure-base', tier: 2, unlockLevel: 21, category: 'cat', icon: '🧸'},
  {id: 'dog-yawn-contagion', tier: 2, unlockLevel: 24, category: 'dog', icon: '🥱'},
  {id: 'horse-heart-sync', tier: 2, unlockLevel: 27, category: 'other', icon: '💓'},
  {id: 'cat-welcome-back', tier: 2, unlockLevel: 31, category: 'cat', icon: '🚪'},
  {id: 'dog-cortisol-mirror', tier: 2, unlockLevel: 35, category: 'dog', icon: '🔗'},
  {id: 'rabbit-gentle-hands', tier: 2, unlockLevel: 40, category: 'other', icon: '🐇'},
  {id: 'cat-knows-your-scent', tier: 2, unlockLevel: 45, category: 'cat', icon: '👃'},
  {id: 'dog-guilty-look-myth', tier: 2, unlockLevel: 51, category: 'dog', icon: '😬'},
  {id: 'dog-comforts-crying', tier: 2, unlockLevel: 58, category: 'dog', icon: '🫂'},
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
