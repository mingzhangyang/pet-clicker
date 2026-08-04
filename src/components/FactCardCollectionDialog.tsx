import {
  ArrowLeft,
  ExternalLink,
  LibraryBig,
  LockKeyhole,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  FACT_CARDS,
  factCardById,
  type FactCardId,
} from '../lib/fact-cards';
import {useI18n, type TranslationKey} from '../lib/i18n';
import AppDialog from './AppDialog';

interface FactCardCollectionDialogProps {
  open: boolean;
  unlockedIds: readonly FactCardId[];
  initialCardId: FactCardId | null;
  onClose: () => void;
  onSourceOpen: () => void;
}

const CATEGORY_STYLE = {
  cat: 'border-accent-line bg-surface-sunken text-accent-ink',
  dog: 'border-info-line bg-info-surface text-info-ink',
  other: 'border-success-line bg-success-surface text-success-ink',
} as const;

function categoryKey(
  category: 'cat' | 'dog' | 'other',
): TranslationKey {
  switch (category) {
    case 'cat':
      return 'facts.category.cat';
    case 'dog':
      return 'facts.category.dog';
    case 'other':
      return 'facts.category.other';
  }
}

export default function FactCardCollectionDialog({
  open,
  unlockedIds,
  initialCardId,
  onClose,
  onSourceOpen,
}: FactCardCollectionDialogProps) {
  const {locale, t} = useI18n();
  const unlocked = new Set(unlockedIds);
  const [selectedId, setSelectedId] = useState<FactCardId | null>(() =>
    initialCardId && unlocked.has(initialCardId) ? initialCardId : null,
  );
  const lastSelectedRef = useRef<FactCardId | null>(null);
  const cardButtonsRef = useRef(new Map<FactCardId, HTMLButtonElement>());

  useEffect(() => {
    if (!open) return;
    const initial =
      initialCardId && unlocked.has(initialCardId) ? initialCardId : null;
    lastSelectedRef.current = initial;
    setSelectedId(initial);
  }, [initialCardId, open]);

  const selected =
    selectedId && unlocked.has(selectedId) ? factCardById(selectedId) : null;

  const showCard = (id: FactCardId) => {
    lastSelectedRef.current = id;
    setSelectedId(id);
  };

  const showCollection = () => {
    const previous = lastSelectedRef.current;
    setSelectedId(null);
    window.requestAnimationFrame(() => {
      if (previous) cardButtonsRef.current.get(previous)?.focus();
    });
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('facts.dialogTitle')}
      className="max-w-2xl"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <LibraryBig className="h-6 w-6 text-accent-icon" aria-hidden="true" />
            <h2 className="mt-3 text-2xl font-black text-ink">
              {t('facts.dialogTitle')}
            </h2>
            <p className="mt-1 text-sm font-bold text-ink-muted">
              {unlockedIds.length === FACT_CARDS.length
                ? t('facts.collectionComplete', {
                    current: unlockedIds.length,
                    total: FACT_CARDS.length,
                  })
                : t('facts.collectionCount', {
                    current: unlockedIds.length,
                    total: FACT_CARDS.length,
                  })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-control -mr-2 -mt-2 shrink-0"
            aria-label={t('facts.close')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {selected ? (
          <article className="mt-6">
            <button
              type="button"
              onClick={showCollection}
              className="button-secondary"
              data-dialog-autofocus
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('facts.back')}
            </button>
            <div
              className={`mt-5 rounded-3xl border p-5 sm:p-6 ${CATEGORY_STYLE[selected.category]}`}
            >
              <div className="flex items-start gap-4">
                <span
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-surface text-4xl shadow-sm"
                  aria-hidden="true"
                >
                  {selected.icon}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase tracking-[0.14em]">
                    {t(categoryKey(selected.category))}
                  </p>
                  <h3 className="mt-1 break-words text-2xl font-black text-ink">
                    {selected.copy[locale].title}
                  </h3>
                  <p className="mt-1 text-xs font-bold text-ink-muted">
                    {t('facts.unlockedAt', {level: selected.unlockLevel})}
                  </p>
                </div>
              </div>
              <p className="mt-5 text-base font-bold leading-7 text-ink-body">
                {selected.copy[locale].teaser}
              </p>
              <p className="mt-3 text-sm leading-7 text-ink-muted">
                {selected.copy[locale].body}
              </p>
            </div>
            <div className="mt-5 rounded-2xl border border-hairline bg-surface-sunken p-4">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-ink-subtle">
                {t('facts.source')}
              </p>
              <p className="mt-2 break-words text-sm leading-6 text-ink-muted">
                {selected.sourceTitle}
              </p>
              <a
                href={selected.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onSourceOpen}
                className="button-secondary mt-4 border-info-line bg-info-surface text-info-ink"
              >
                {t('facts.readSource')}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </article>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FACT_CARDS.map((card, index) =>
              unlocked.has(card.id) ? (
                <button
                  key={card.id}
                  type="button"
                  ref={(node) => {
                    if (node) cardButtonsRef.current.set(card.id, node);
                    else cardButtonsRef.current.delete(card.id);
                  }}
                  onClick={() => showCard(card.id)}
                  className={`min-h-32 rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${CATEGORY_STYLE[card.category]}`}
                >
                  <span className="text-3xl" aria-hidden="true">
                    {card.icon}
                  </span>
                  <span className="mt-3 block text-xs font-black uppercase tracking-[0.12em]">
                    {t(categoryKey(card.category))}
                  </span>
                  <span className="mt-1 block text-lg font-black text-ink">
                    {card.copy[locale].title}
                  </span>
                </button>
              ) : (
                <div
                  key={card.id}
                  role="img"
                  aria-label={t('facts.lockedCard', {number: index + 1})}
                  className="flex min-h-32 items-center gap-4 rounded-2xl border border-hairline bg-surface-sunken p-4 text-ink-subtle"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface">
                    <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-black tabular-nums">#{index + 1}</span>
                </div>
              ),
            )}
          </div>
        )}

        <p className="mt-6 border-t border-hairline pt-4 text-xs leading-5 text-ink-subtle">
          {t('facts.disclaimer')}
        </p>
      </section>
    </AppDialog>
  );
}
