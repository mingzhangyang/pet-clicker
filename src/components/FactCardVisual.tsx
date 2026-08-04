import type {FactCardCatalogEntry, FactCardId} from '../lib/fact-card-catalog';
import {FACT_CARD_CATALOG} from '../lib/fact-card-catalog';

export type FactCardCategory = FactCardCatalogEntry['category'];

export const FACT_CATEGORY_CLASS: Record<FactCardCategory, string> = {
  cat: 'fact-theme-cat',
  dog: 'fact-theme-dog',
  other: 'fact-theme-companion',
};

export function factCardPosition(cardId: FactCardId): {
  current: number;
  total: number;
  label: string;
} {
  const current = FACT_CARD_CATALOG.findIndex(({id}) => id === cardId) + 1;
  const total = FACT_CARD_CATALOG.length;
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
