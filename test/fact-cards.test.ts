import {describe, expect, it} from 'vitest';
import {
  FACT_CARD_CATALOG,
  reconcileFactCardCollection,
} from '../src/lib/fact-card-catalog';
import {FACT_CARDS} from '../src/lib/fact-cards';

describe('fact card catalog', () => {
  it('defines one sourced bilingual card for each level from 2 through 13', () => {
    expect(FACT_CARDS).toHaveLength(12);
    expect(
      FACT_CARDS.map(({id, unlockLevel, category, icon}) => ({
        id,
        unlockLevel,
        category,
        icon,
      })),
    ).toEqual(FACT_CARD_CATALOG);
    expect(new Set(FACT_CARDS.map((card) => card.id)).size).toBe(12);
    expect(FACT_CARDS.map((card) => card.unlockLevel)).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);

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

  it('caps the collection at twelve and never cycles after completion', () => {
    const complete = reconcileFactCardCollection(null, 13);
    const later = reconcileFactCardCollection(complete.collection, 50);

    expect(complete.collection.unlockedIds).toHaveLength(12);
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
