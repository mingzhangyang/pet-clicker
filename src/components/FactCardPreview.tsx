import {BookOpen, Sparkles, X} from 'lucide-react';
import {factCardById} from '../lib/fact-cards';
import type {FactCardId} from '../lib/fact-card-catalog';
import {useI18n} from '../lib/i18n';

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

  return (
    <aside className="fact-card-reveal w-full rounded-2xl border border-accent-line bg-surface-translucent p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-accent-line bg-surface-sunken text-2xl"
          aria-hidden="true"
        >
          {card.icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.14em] text-accent-ink">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t('facts.newUnlocked')}
          </p>
          <h2 className="mt-1 break-words text-lg font-black text-ink">
            {copy.title}
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-muted">
            {copy.teaser}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="icon-control -mr-2 -mt-2 shrink-0"
          aria-label={t('facts.dismiss')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={onView} className="button-primary">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          {t('facts.viewCard')}
        </button>
      </div>
    </aside>
  );
}
