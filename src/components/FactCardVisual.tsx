import type {FactCardCatalogEntry, FactCardId} from '../lib/fact-card-catalog';
import {FACT_CARD_CATALOG} from '../lib/fact-card-catalog';

export type FactCardCategory = FactCardCatalogEntry['category'];

export const FACT_CATEGORY_CLASS: Record<FactCardCategory, string> = {
  cat: 'fact-theme-cat',
  dog: 'fact-theme-dog',
  other: 'fact-theme-companion',
};

/**
 * Position within the card's own tier (e.g. "03 / 12"), not the combined
 * catalog -- each tier reads as its own complete set rather than one long
 * number that keeps climbing as new tiers ship.
 */
export function factCardPosition(cardId: FactCardId): {
  current: number;
  total: number;
  label: string;
} {
  const card = FACT_CARD_CATALOG.find(({id}) => id === cardId);
  const tier = card?.tier ?? 1;
  const inTier = FACT_CARD_CATALOG.filter((entry) => entry.tier === tier);
  const current = inTier.findIndex(({id}) => id === cardId) + 1;
  const total = inTier.length;
  return {
    current,
    total,
    label: `${String(current).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
  };
}

interface FactCardEmblemProps {
  icon: string;
  size?: 'small' | 'medium' | 'large';
}

export function FactCardEmblem({
  icon,
  size = 'medium',
}: FactCardEmblemProps) {
  return (
    <span
      className={`fact-card-emblem fact-card-emblem-${size}`}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

export function FactCategoryMark({
  category,
  className = '',
}: {
  category: FactCardCategory;
  className?: string;
}) {
  return (
    <span
      className={`fact-category-mark fact-category-mark-${category} ${className}`}
      aria-hidden="true"
    />
  );
}
