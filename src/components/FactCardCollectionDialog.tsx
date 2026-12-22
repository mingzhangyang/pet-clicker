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
import {
  FACT_CARDS,
  factCardById,
  type FactCardId,
} from '../lib/fact-cards';
import {useI18n, type TranslationKey} from '../lib/i18n';
import AppDialog from './AppDialog';
import ShareLinkButton from './ShareLinkButton';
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

  const dialogProps = {open, onClose, title: t('facts.dialogTitle')};
  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      className="icon-control -mr-2 shrink-0"
      aria-label={t('facts.close')}
    >
      <X className="h-5 w-5" aria-hidden="true" />
    </button>
  );
  const disclaimer = (
    <p className="mt-6 border-t border-hairline pt-4 text-xs leading-5 text-ink-subtle">
      {t('facts.disclaimer')}
    </p>
  );

  if (selected) {
    const position = factCardPosition(selected.id);
    const copy = selected.copy[locale];
    return (
      <AppDialog {...dialogProps} className="max-w-xl">
        <article
          data-tier={selected.tier}
          className={`dialog-panel fact-detail ${FACT_CATEGORY_CLASS[selected.category]}`}
        >
          <div className="-mt-2 flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={showCollection}
              className="flex min-h-11 items-center gap-2 text-sm font-bold text-ink-muted hover:text-ink"
              autoFocus
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('facts.back')}
            </button>
            {closeButton}
          </div>

          <header className="mt-5 flex items-center gap-4">
            <FactCardEmblem cardId={selected.id} size="large" />
            <div className="min-w-0">
              <p className="fact-overline flex flex-wrap items-center gap-x-2">
                <span className="text-[var(--fact-category-ink)]">
                  {t(categoryKey(selected.category))}
                </span>
                <span>{t(selected.tier === 1 ? 'facts.tier1Label' : 'facts.tier2Label')}</span>
                <span
                  className="fact-card-number"
                  aria-label={t('facts.cardPosition', position)}
                >
                  {position.label}
                </span>
              </p>
              <h2 className="mt-1 break-words text-2xl font-black text-ink">
                {copy.title}
              </h2>
            </div>
          </header>

          <p className="mt-6 text-lg font-bold leading-7 text-ink">{copy.teaser}</p>
          <p className="mt-3 leading-7 text-ink-body">{copy.body}</p>

          <footer className="mt-6 border-t border-hairline pt-4">
            <p className="fact-overline">{t('facts.source')}</p>
            <p className="mt-1 break-words text-sm leading-6 text-ink-muted">
              {selected.sourceTitle}
            </p>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
              <a
                href={selected.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onSourceOpen}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-info-ink underline underline-offset-4"
              >
                {t('facts.readSource')}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
              <ShareLinkButton
                url={`${window.location.origin}/`}
                title={copy.title}
                text={t('facts.shareText', {
                  title: copy.title,
                  teaser: copy.teaser,
                })}
                clipboardText={`${t('facts.shareText', {
                  title: copy.title,
                  teaser: copy.teaser,
                })}\n${window.location.origin}/`}
                label={t('facts.share')}
                className="button-secondary"
                onStart={() => undefined}
                onComplete={() => undefined}
              />
            </div>
          </footer>
          {disclaimer}
        </article>
      </AppDialog>
    );
  }

  return (
    <AppDialog {...dialogProps} className="max-w-2xl">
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
          <div className="-mt-2">{closeButton}</div>
        </div>

        <div className="mt-5 flex items-start gap-3">
          <div className="flex-1" aria-hidden="true">
            <div className="fact-collection-tier">
              <p className="fact-collection-tier-label">{t('facts.tier1Label')}</p>
              <div
                className="fact-collection-progress"
                style={{'--fact-collection-columns': tier1Cards.length} as CSSProperties}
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
                <p className="fact-collection-tier-label">{t('facts.tier2Label')}</p>
                <div
                  className="fact-collection-progress"
                  style={{'--fact-collection-columns': tier2Cards.length} as CSSProperties}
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

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FACT_CARDS.map((card, index) => {
            const position = factCardPosition(card.id);
            const startsTier2 = card.tier === 2 && FACT_CARDS[index - 1]?.tier === 1;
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
                <FactCardEmblem cardId={card.id} size="small" />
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
                    {t('facts.unlockedAt', {level: card.unlockLevel})}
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
                  tier: t(card.tier === 1 ? 'facts.tier1Label' : 'facts.tier2Label'),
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
                  <span className="fact-overline">{t('facts.undiscovered')}</span>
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

        {disclaimer}
      </section>
    </AppDialog>
  );
}
