import {describe, expect, it} from 'vitest';
import {
  FACT_CARD_CATALOG,
  reconcileFactCardCollection,
} from '../src/lib/fact-card-catalog';
import {FACT_CARDS} from '../src/lib/fact-cards';

const TIER_1_COUNT = 12;
const TOTAL_COUNT = 24;

describe('fact card catalog', () => {
  it('defines one sourced bilingual card for every catalog entry', () => {
    expect(FACT_CARDS).toHaveLength(TOTAL_COUNT);
    expect(
      FACT_CARDS.map(({id, tier, unlockLevel, category, icon}) => ({
        id,
        tier,
        unlockLevel,
        category,
        icon,
      })),
    ).toEqual(FACT_CARD_CATALOG);
    expect(new Set(FACT_CARDS.map((card) => card.id)).size).toBe(TOTAL_COUNT);

    for (const card of FACT_CARDS) {
      expect(card.sourceUrl).toMatch(/^https:\/\//u);
      expect(card.sourceTitle.length).toBeGreaterThan(10);
      for (const locale of ['en', 'zh'] as const) {
        expect(card.copy[locale].title.length).toBeGreaterThan(0);
        expect(card.copy[locale].teaser.length).toBeGreaterThan(0);
        expect(card.copy[locale].body.length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps tier 1 at levels 2-13 and tier 2 spaced increasingly further apart from 14 on', () => {
    const tier1 = FACT_CARDS.filter((card) => card.tier === 1);
    const tier2 = FACT_CARDS.filter((card) => card.tier === 2);

    expect(tier1).toHaveLength(TIER_1_COUNT);
    expect(tier2).toHaveLength(TOTAL_COUNT - TIER_1_COUNT);
    expect(tier1.map((card) => card.unlockLevel)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);

    const tier2Levels = tier2.map((card) => card.unlockLevel);
    expect(tier2Levels[0]).toBeGreaterThan(13);
    for (let i = 1; i < tier2Levels.length; i++) {
      const gap = tier2Levels[i] - tier2Levels[i - 1];
      const previousGap = tier2Levels[i - 1] - (tier2Levels[i - 2] ?? 13);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeGreaterThanOrEqual(previousGap);
    }
  });
});

describe('fact card collection reconciliation', () => {
  it('keeps Level 1 empty', () => {
    expect(reconcileFactCardCollection(null, 1)).toEqual({
      collection: {version: 1, unlockedIds: [], announcedIds: []},
      previewId: null,
      addedIds: [],
    });
  });

  it('backfills an existing level and previews only the newest earned card', () => {
    const result = reconcileFactCardCollection(null, 5);
    const expected = FACT_CARDS.slice(0, 4).map((card) => card.id);

    expect(result.collection.unlockedIds).toEqual(expected);
    expect(result.collection.announcedIds).toEqual(expected);
    expect(result.addedIds).toEqual(expected);
    expect(result.previewId).toBe(FACT_CARDS[3].id);
  });

  it('does not announce or add cards again after a reload', () => {
    const first = reconcileFactCardCollection(null, 5);
    const reload = reconcileFactCardCollection(first.collection, 5);

    expect(reload.collection).toEqual(first.collection);
    expect(reload.previewId).toBeNull();
    expect(reload.addedIds).toEqual([]);
  });

  it('filters corrupt IDs and restores every card earned by the level', () => {
    const result = reconcileFactCardCollection(
      {
        version: 1,
        unlockedIds: [
          FACT_CARDS[0].id,
          FACT_CARDS[0].id,
          'invented-card',
        ],
        announcedIds: [FACT_CARDS[0].id, 'invented-card'],
      },
      4,
    );

    expect(result.collection.unlockedIds).toEqual(
      FACT_CARDS.slice(0, 3).map((card) => card.id),
    );
    expect(result.addedIds).toEqual([
      FACT_CARDS[1].id,
      FACT_CARDS[2].id,
    ]);
    expect(result.previewId).toBe(FACT_CARDS[2].id);
  });

  it('caps tier 1 at twelve and does not spill into tier 2 before level 14', () => {
    const complete = reconcileFactCardCollection(null, 13);
    const stillTier1 = reconcileFactCardCollection(complete.collection, 13);

    expect(complete.collection.unlockedIds).toHaveLength(TIER_1_COUNT);
    expect(stillTier1.collection).toEqual(complete.collection);
    expect(stillTier1.addedIds).toEqual([]);
    expect(stillTier1.previewId).toBeNull();
  });

  it('backfills tier 2 cards for a player already above level 13 on first load', () => {
    // Simulates an existing player's stored tier-1-only collection meeting
    // this update for the first time already at a high level.
    const tier1Only = reconcileFactCardCollection(null, 13).collection;
    const result = reconcileFactCardCollection(tier1Only, 40);
    const expectedTier2SoFar = FACT_CARDS.filter(
      (card) => card.tier === 2 && card.unlockLevel <= 40,
    ).map((card) => card.id);

    expect(result.addedIds).toEqual(expectedTier2SoFar);
    expect(result.previewId).toBe(expectedTier2SoFar.at(-1));
    expect(result.collection.unlockedIds).toHaveLength(
      TIER_1_COUNT + expectedTier2SoFar.length,
    );
  });

  it('caps the whole collection at twenty-four and never cycles after completion', () => {
    const complete = reconcileFactCardCollection(null, 58);
    const later = reconcileFactCardCollection(complete.collection, 1000);

    expect(complete.collection.unlockedIds).toHaveLength(TOTAL_COUNT);
    expect(later.collection).toEqual(complete.collection);
    expect(later.addedIds).toEqual([]);
    expect(later.previewId).toBeNull();
  });

  it('treats unknown storage versions and invalid levels as clean state', () => {
    expect(
      reconcileFactCardCollection(
        {
          version: 99,
          unlockedIds: FACT_CARDS.map((card) => card.id),
          announcedIds: FACT_CARDS.map((card) => card.id),
        },
        Number.NaN,
      ),
    ).toEqual({
      collection: {version: 1, unlockedIds: [], announcedIds: []},
      previewId: null,
      addedIds: [],
    });
  });
});
