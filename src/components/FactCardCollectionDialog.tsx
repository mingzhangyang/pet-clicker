import {
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  LibraryBig,
  LockKeyhole,
  X,
} from 'lucide-react';
import {Fragment, useEffect, useRef, useState, type CSSProperties} from 'react';
import {FACT_CARDS, factCardById, type FactCardId} from '../lib/fact-cards';
import {useI18n, type TranslationKey} from '../lib/i18n';
import AppDialog from './AppDialog';
import type {FactCardCatalogEntry} from '../lib/fact-card-catalog';
import {
  FACT_CATEGORY_CLASS,
  FactCardEmblem,
  FactCategoryMark,
  factCardPosition,
  type FactCardCategory,
} from './FactCardVisual';

interface FactCardCollectionDialogProps {
  open: boolean;
  unlockedIds: readonly FactCardId[];
  initialCardId: FactCardId | null;
  onClose: () => void;
  onSourceOpen: () => void;
}

function categoryKey(category: FactCardCategory): TranslationKey {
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
  const unlockRequirement = (card: FactCardCatalogEntry) =>
    card.unlockStreakDays === undefined
      ? t('facts.unlockLevel', {level: card.unlockLevel})
      : t('facts.unlockEither', {
          level: card.unlockLevel,
          days: card.unlockStreakDays,
        });
  const unlocked = new Set(unlockedIds);
  const complete = unlockedIds.length === FACT_CARDS.length;
  const tier1Cards = FACT_CARDS.filter((card) => card.tier === 1);
  const tier2Cards = FACT_CARDS.filter((card) => card.tier === 2);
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

  const selectedPosition = selected ? factCardPosition(selected.id) : null;

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('facts.dialogTitle')}
      className="max-w-2xl"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="fact-collection-heading-icon" aria-hidden="true">
              <LibraryBig className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="fact-overline">{t('facts.fieldNote')}</p>
              <h2 className="mt-1 text-2xl font-black text-ink">
                {t('facts.dialogTitle')}
              </h2>
              <p className="mt-1 text-sm font-bold text-ink-muted">
                {complete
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

        <div className="mt-5 flex items-start gap-3">
          <div className="flex-1" aria-hidden="true">
            <div className="fact-collection-tier">
              <p className="fact-collection-tier-label">
                {t('facts.tier1Label')}
              </p>
              <div
                className="fact-collection-progress"
                style={
                  {
                    '--fact-collection-columns': tier1Cards.length,
                  } as CSSProperties
                }
              >
                {tier1Cards.map((card) => (
                  <span
                    key={card.id}
                    className={`${FACT_CATEGORY_CLASS[card.category]} ${
                      unlocked.has(card.id) ? 'is-found' : ''
                    }`}
                  />
                ))}
              </div>
            </div>
            {tier2Cards.length > 0 && (
              <div className="fact-collection-tier">
                <p className="fact-collection-tier-label">
                  {t('facts.tier2Label')}
                </p>
                <div
                  className="fact-collection-progress"
                  style={
                    {
                      '--fact-collection-columns': tier2Cards.length,
                    } as CSSProperties
                  }
                >
                  {tier2Cards.map((card) => (
                    <span
                      key={card.id}
                      className={`${FACT_CATEGORY_CLASS[card.category]} ${
                        unlocked.has(card.id) ? 'is-found' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          {complete && (
            <span className="flex shrink-0 flex-col items-center gap-1.5">
              <img
                src="/motifs/badge-paw.webp"
                alt=""
                className="fact-tier2-badge"
                loading="lazy"
              />
              <span className="fact-complete-stamp">
                <Check className="h-3 w-3" aria-hidden="true" />
                {t('facts.completeStamp')}
              </span>
            </span>
          )}
        </div>

        {selected && selectedPosition ? (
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

            <section
              data-tier={selected.tier}
              className={`fact-paper fact-detail-card mt-5 ${FACT_CATEGORY_CLASS[selected.category]}`}
            >
              <FactCategoryMark
                category={selected.category}
                className="fact-detail-mark"
              />
              <div className="relative flex items-center justify-between gap-3 border-b border-[var(--fact-rule)] pb-3">
                <p className="fact-overline text-[var(--fact-category-ink)]">
                  {t(categoryKey(selected.category))}
                </p>
                <span
                  className="fact-card-number"
                  aria-label={t('facts.cardPosition', selectedPosition)}
                >
                  {selectedPosition.label}
                </span>
              </div>

              <div className="relative mt-5 flex items-start gap-4">
                <FactCardEmblem icon={selected.icon} size="large" />
                <div className="min-w-0 flex-1">
                  <span className="fact-discovered-badge">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {t('facts.discovered')}
                  </span>
                  <h3 className="mt-2 break-words text-2xl font-black text-ink">
                    {selected.copy[locale].title}
                  </h3>
                  <p className="mt-1 text-xs font-bold text-ink-muted">
                    {unlockRequirement(selected)}
                  </p>
                </div>
              </div>

              <div className="relative mt-5 border-t border-[var(--fact-rule)] pt-5">
                <p className="text-base font-bold leading-7 text-ink-body">
                  {selected.copy[locale].teaser}
                </p>
                <p className="mt-3 text-sm leading-7 text-ink-muted">
                  {selected.copy[locale].body}
                </p>
              </div>

              <footer className="fact-source-note relative mt-5">
                <p className="fact-overline">{t('facts.source')}</p>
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
              </footer>
            </section>
          </article>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FACT_CARDS.map((card, index) => {
              const position = factCardPosition(card.id);
              const startsTier2 =
                card.tier === 2 && FACT_CARDS[index - 1]?.tier === 1;
              const cardElement = unlocked.has(card.id) ? (
                <button
                  key={card.id}
                  type="button"
                  data-tier={card.tier}
                  ref={(node) => {
                    if (node) cardButtonsRef.current.set(card.id, node);
                    else cardButtonsRef.current.delete(card.id);
                  }}
                  onClick={() => showCard(card.id)}
                  className={`fact-paper fact-collection-card group ${FACT_CATEGORY_CLASS[card.category]}`}
                >
                  <FactCategoryMark
                    category={card.category}
                    className="fact-list-mark"
                  />
                  <span className="fact-card-rail" aria-hidden="true">
                    {String(position.current).padStart(2, '0')}
                  </span>
                  <FactCardEmblem icon={card.icon} size="small" />
                  <span className="relative min-w-0 flex-1">
                    <span className="fact-overline flex flex-wrap items-center gap-x-1.5 text-[var(--fact-category-ink)]">
                      {t(categoryKey(card.category))}
                      <span aria-hidden="true">·</span>
                      {t('facts.discovered')}
                    </span>
                    <span className="mt-1 block break-words text-lg font-black text-ink">
                      {card.copy[locale].title}
                    </span>
                    <span className="mt-1 block text-xs font-bold text-ink-muted">
                      {unlockRequirement(card)}
                    </span>
                  </span>
                  <ChevronRight
                    className="relative h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div
                  key={card.id}
                  role="img"
                  aria-label={`${t('facts.lockedCard', {
                    number: position.current,
                    // Locked-card numbering restarts at 1 within each tier
                    // (matching the unlocked cards' own "01/12" labelling),
                    // so the tier has to be part of the spoken name too --
                    // otherwise a screen reader's rotor would list two
                    // unrelated cards under the identical name "Undiscovered
                    // card 5."
                    tier: t(
                      card.tier === 1 ? 'facts.tier1Label' : 'facts.tier2Label',
                    ),
                  })}. ${unlockRequirement(card)}`}
                  className="fact-collection-card fact-card-locked"
                >
                  <span className="fact-card-rail" aria-hidden="true">
                    {String(position.current).padStart(2, '0')}
                  </span>
                  <span className="fact-locked-emblem" aria-hidden="true">
                    <LockKeyhole className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="fact-overline">
                      {t('facts.undiscovered')}
                    </span>
                    <span className="fact-locked-rule mt-3 block" />
                    <span className="mt-2 block text-xs font-bold leading-5 text-ink-muted">
                      {unlockRequirement(card)}
                    </span>
                  </span>
                </div>
              );

              if (!startsTier2) return cardElement;
              return (
                <Fragment key={`${card.id}-tier2-group`}>
                  <div className="col-span-full mt-2">
                    <p className="fact-overline">{t('facts.tier2Label')}</p>
                    <p className="mt-1 text-xs font-bold text-ink-subtle">
                      {t('facts.tier2Intro')}
                    </p>
                  </div>
                  {cardElement}
                </Fragment>
              );
            })}
          </div>
        )}

        <p className="mt-6 border-t border-hairline pt-4 text-xs leading-5 text-ink-subtle">
          {t('facts.disclaimer')}
        </p>
      </section>
    </AppDialog>
  );
}
