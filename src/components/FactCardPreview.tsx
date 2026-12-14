import {BookOpen, Sparkles, X} from 'lucide-react';
import {factCardById} from '../lib/fact-cards';
import type {FactCardId} from '../lib/fact-card-catalog';
import {useI18n} from '../lib/i18n';
import {
  FACT_CATEGORY_CLASS,
  FactCardEmblem,
  FactCategoryMark,
  factCardPosition,
} from './FactCardVisual';

interface FactCardPreviewProps {
  cardId: FactCardId;
  onView: () => void;
  onDismiss: () => void;
}

export default function FactCardPreview({
  cardId,
  onView,
  onDismiss,
}: FactCardPreviewProps) {
  const {locale, t} = useI18n();
  const card = factCardById(cardId);
  const copy = card.copy[locale];
  const position = factCardPosition(cardId);

  return (
    <aside
      data-tier={card.tier}
      className={`fact-card-reveal fact-paper fact-preview-card w-full ${FACT_CATEGORY_CLASS[card.category]}`}
    >
      <FactCategoryMark category={card.category} className="fact-preview-mark" />
      <div className="relative flex items-center justify-between gap-3 border-b border-[var(--fact-rule)] pb-3">
        <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.14em] text-[var(--fact-category-ink)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t('facts.newUnlocked')}
        </p>
        <span
          className="fact-card-number"
          aria-label={t('facts.cardPosition', position)}
        >
          {position.label}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          className="icon-control -mr-3 -my-2 shrink-0"
          aria-label={t('facts.dismiss')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="relative mt-4 flex items-start gap-3.5">
        <FactCardEmblem cardId={card.id} />
        <div className="min-w-0 flex-1">
          <p className="fact-overline">{t('facts.fieldNote')}</p>
          <h2 className="mt-1 break-words text-xl font-black text-ink">
            {copy.title}
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-ink-muted">
            {copy.teaser}
          </p>
        </div>
      </div>
      <div className="relative mt-4 flex justify-end border-t border-[var(--fact-rule)] pt-4">
        <button type="button" onClick={onView} className="button-primary">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          {t('facts.viewCard')}
        </button>
      </div>
    </aside>
  );
}
