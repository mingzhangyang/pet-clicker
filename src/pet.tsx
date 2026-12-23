import {
  lazy,
  StrictMode,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import {createRoot} from 'react-dom/client';
import {
  ArrowRight,
  Flag,
  MapPin,
  PawPrint,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  petShareLandingSourceFromSearch,
  type PetImpressionSource,
} from '../shared/product-analytics';
import type {
  CommunityConfig,
  PetSummary,
} from '../shared/types';
import AffectionCounter from './components/AffectionCounter';
import Brand from './components/Brand';
import ComboSparks from './components/ComboSparks';
import ComboCelebration from './components/ComboCelebration';
import GlobalMilestone from './components/GlobalMilestone';
import GameProgress from './components/GameProgress';
import PresenceIndicator from './components/PresenceIndicator';
import SettingsMenu from './components/SettingsMenu';
import PetShareButton from './components/PetShareButton';
import SiteFooter from './components/SiteFooter';
import useComboStreak from './hooks/useComboStreak';
import useFactCards from './hooks/useFactCards';
import useFloatingFeedback from './hooks/useFloatingFeedback';
import useLiveStream from './hooks/useLiveStream';
import useGameProgress from './hooks/useGameProgress';
import useStreak from './hooks/useStreak';
import usePetSound from './hooks/usePetSound';
import useStoredSound from './hooks/useStoredSound';
import {
  FACT_CARD_CATALOG,
  type FactCardId,
} from './lib/fact-card-catalog';
import {
  isCommunityConfig,
  isPetSummary,
  isRecord,
} from './lib/pet-guards';
import {fireLevelUpConfetti} from './lib/confetti';
import {recordProductMetric} from './lib/product-metrics';
import {LocaleProvider, useI18n} from './lib/i18n';
import {petFeedbackOrigin} from './lib/pet-feedback';
import {pickFeedbackTextKey} from './lib/pet-tricks';
import {isClickResponse} from './lib/stream-guards';
import {browserVisitorId} from './lib/visitor';
import './index.css';

const PET_PATH_PATTERN =
  /^\/pet\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i;
const FactCardPreview = lazy(() => import('./components/FactCardPreview'));
const FactCardCollectionDialog = lazy(
  () => import('./components/FactCardCollectionDialog'),
);
const PetReportDialog = lazy(() => import('./components/PetReportDialog'));
const StreakMilestoneReveal = lazy(
  () => import('./components/StreakMilestoneReveal'),
);
const StreakDetailsDialog = lazy(
  () => import('./components/StreakDetailsDialog'),
);

function petIdFromPath(): string | null {
  return window.location.pathname.match(PET_PATH_PATTERN)?.[1] ?? null;
}

function PetPage() {
  const {t, formatNumber, locale} = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [pet, setPet] = useState<PetSummary | null>(null);
  const [config, setConfig] = useState<CommunityConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [message, setMessage] = useState('');
  const {soundEnabled, setSoundEnabled} = useStoredSound();
  const {progress, advance} = useGameProgress();
  const {
    streak,
    displayCount: streakDisplayCount,
    milestone: streakMilestone,
    recordVisit: recordStreakVisit,
    dismissMilestone: dismissStreakMilestone,
  } = useStreak();
  const {
    collection: factCardCollection,
    previewId: factCardPreviewId,
    unlockForLevel: unlockFactCardForLevel,
    dismissPreview: dismissFactCardPreview,
  } = useFactCards(progress.level, streakDisplayCount);
  const {registerClick, milestone: comboMilestone} = useComboStreak();
  const {globalClicks, presence, recordClicks} = useLiveStream({
    trackMapEvents: false,
  });
  const [reportOpen, setReportOpen] = useState(false);
  const [streakDetailsOpen, setStreakDetailsOpen] = useState(false);
  const [factCollectionOpen, setFactCollectionOpen] = useState(false);
  const [initialFactCardId, setInitialFactCardId] =
    useState<FactCardId | null>(null);
  const factCollectionRecordedRef = useRef(false);
  const factSourceRecordedRef = useRef(false);
  const {items: floating, add: addFloatingFeedback} = useFloatingFeedback();

  useEffect(() => {
    if (streakMilestone !== null) {
      recordProductMetric({event: 'streak_milestone_reached'});
    }
  }, [streakMilestone]);
  const [visitorId] = useState(browserVisitorId);
  // Lazily: a `useRef` argument is evaluated on every render, and this one is
  // only ever read from the first.
  const [displayLocation] = useState(() => ({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  }));
  const impressionRecorded = useRef(false);
  const firstInteractionRecorded = useRef(false);
  const shareLandingSource = petShareLandingSourceFromSearch(
    window.location.search,
  );
  const petPageImpressionSource: PetImpressionSource = shareLandingSource
    ? 'shared_link'
    : 'pet_page';
  const triggerSound = usePetSound(soundEnabled);

  useEffect(() => {
    const petId = petIdFromPath();
    if (!petId) {
      setUnavailable(true);
      setLoading(false);
      return;
    }

    let disposed = false;
    void fetch(`/api/pets/${encodeURIComponent(petId)}`)
      .then(async (petResponse) => {
        const petData: unknown = await petResponse.json();
        if (petResponse.status === 404) {
          if (!disposed) setUnavailable(true);
          return;
        }
        if (
          !petResponse.ok ||
          !isRecord(petData) ||
          !isPetSummary(petData.pet)
        ) {
          throw new Error(tRef.current('game.loadFailed'));
        }
        if (!disposed) {
          setPet(petData.pet);
          recordProductMetric({
            event: 'pet_page_viewed',
            petId: petData.pet.id,
          });
          if (shareLandingSource) {
            recordProductMetric({
              event: 'pet_share_landing',
              petId: petData.pet.id,
              source: shareLandingSource,
            });
          }
        }
      })
      .catch((error) => {
        if (!disposed) {
          setMessage(
            error instanceof Error
              ? error.message
              : tRef.current('game.loadFailed'),
          );
        }
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });

    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    if (pet) {
      document.title = `${pet.nickname} — Pet Clicker`;
    }
  }, [locale, pet]);

  useEffect(() => {
    let disposed = false;
    void fetch('/api/config')
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok || !isCommunityConfig(data)) return;
        if (!disposed) setConfig(data);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, []);

  const openFactCollection = (cardId: FactCardId | null = null) => {
    setInitialFactCardId(cardId);
    setFactCollectionOpen(true);
    if (!factCollectionRecordedRef.current) {
      factCollectionRecordedRef.current = true;
      recordProductMetric({event: 'fact_collection_opened'});
    }
  };

  const recordFactSourceOpened = () => {
    if (factSourceRecordedRef.current) return;
    factSourceRecordedRef.current = true;
    recordProductMetric({event: 'fact_source_opened'});
  };

  const recordImpression = () => {
    if (!pet || impressionRecorded.current) return;
    impressionRecorded.current = true;
    recordProductMetric({
      event: 'pet_impression',
      petId: pet.id,
      source: petPageImpressionSource,
    });
  };

  const handlePet = (event: MouseEvent<HTMLButtonElement>) => {
    if (!pet) return;
    const advancement = advance();
    const comboHit = registerClick();
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    let currentStreakDays = streakDisplayCount;
    let streakJustRecorded = false;
    if (!firstInteractionRecorded.current) {
      firstInteractionRecorded.current = true;
      recordProductMetric({event: 'first_pet_interaction'});
      currentStreakDays = recordStreakVisit().count;
      streakJustRecorded = true;
    }
    if (advancement.leveledUp) {
      recordProductMetric({event: 'level_completed'});
      fireLevelUpConfetti();
    }
    if (advancement.leveledUp || streakJustRecorded) {
      const unlockedCardId = unlockFactCardForLevel(
        advancement.progress.level,
        currentStreakDays,
      );
      if (unlockedCardId) {
        recordProductMetric({event: 'fact_card_unlocked'});
        if (advancement.leveledUp) {
          void import('./lib/fact-cards')
            .then(({factCardById}) => {
              setMessage(
                t('facts.levelAnnouncement', {
                  level: advancement.progress.level,
                  title: factCardById(unlockedCardId).copy[locale].title,
                }),
              );
            })
            .catch(() => {
              setMessage(
                t('game.levelUp', {level: advancement.progress.level}),
              );
            });
        }
      } else if (advancement.leveledUp) {
        setMessage(t('game.levelUp', {level: advancement.progress.level}));
      }
    }
    const eventId = crypto.randomUUID();
    const origin = petFeedbackOrigin(event);
    addFloatingFeedback({
      id: eventId,
      x: origin.x,
      y: origin.y - 30,
      text: t(pickFeedbackTextKey(null)),
      ...(comboHit ? {variant: 'combo' as const} : {}),
    });

    const location = pet.location ?? displayLocation;
    void fetch('/api/click', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pet-Visitor-Id': visitorId,
      },
      body: JSON.stringify({
        eventId,
        count: 1,
        lat: location.lat,
        lng: location.lng,
        petId: pet.id,
      }),
    })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok || !isClickResponse(data)) {
          throw new Error(
            response.status === 429
              ? 'A short click limit was reached. Try again in 10 seconds.'
              : 'This interaction could not be synced.',
          );
        }
        if (typeof data.petClicks === 'number') {
          setPet((current) =>
            current
              ? {
                  ...current,
                  petCount: Math.max(current.petCount, data.petClicks!),
                }
              : current,
          );
        }
        recordClicks(data.globalClicks);
      })
      .catch((error) => {
        setMessage(
          error instanceof Error && error.message.includes('10 seconds')
            ? t('game.rateLimited')
            : t('game.syncFailed'),
        );
      });
  };

  return (
    <div className="canvas-atmosphere flex min-h-screen flex-col text-ink-strong">
      <header className="border-b border-hairline/80 bg-canvas-veil/80 px-4 py-4 backdrop-blur-sm sm:px-6">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Brand compact />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <SettingsMenu
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((enabled) => !enabled)}
            />
          </div>
          <div className="flex w-full shrink-0 items-center justify-center gap-1.5 sm:w-auto sm:ml-auto sm:gap-3">
            <AffectionCounter count={globalClicks} />
            <PresenceIndicator count={presence} />
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 overflow-hidden px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
        <div className="pointer-events-none absolute left-1/2 top-1/3 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-glow blur-[150px]" />
        {floating.map((item) => (
          <div
            key={item.id}
            className="pet-feedback"
            data-variant={item.variant}
            style={{
              '--feedback-x': item.x + 'px',
              '--feedback-y': item.y + 'px',
            } as CSSProperties}
            aria-hidden="true"
          >
            {item.text}
            {item.variant === 'combo' && <ComboSparks />}
          </div>
        ))}

        <div className="relative mx-auto flex w-full max-w-6xl items-center justify-center">
          {loading ? (
            <div className="flex items-center gap-3 text-sm font-bold text-ink-muted">
              <RefreshCw className="h-5 w-5 animate-spin text-info" />
              {t('game.loadingPet')}
            </div>
          ) : unavailable || (!pet && !message) ? (
            <section className="max-w-lg text-center">
              <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border border-hairline bg-surface text-6xl">
                🐾
              </div>
              <h1 className="mt-7 text-3xl font-black text-ink">
                {t('petPage.unavailableTitle')}
              </h1>
              <p className="mt-4 leading-7 text-ink-subtle">
                {t('petPage.unavailableBody')}
              </p>
              <a
                href="/"
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-info-fill px-5 py-3 font-black text-on-bright hover:bg-info-fill-hover"
              >
                {t('game.meetAnother')} <ArrowRight className="h-4 w-4" />
              </a>
            </section>
          ) : pet ? (
            <article data-testid="pet-profile" className="w-full min-w-0 [overflow-wrap:anywhere]">
              <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(22rem,0.92fr)] lg:gap-12">
                <section className="order-2 lg:order-1 lg:row-span-2">
                  <div
                    data-testid="pet-portrait-stage"
                    className="relative mx-auto w-full max-w-[36rem]"
                  >
                    <div className="pointer-events-none absolute -inset-5 overflow-hidden rounded-[2.4rem] opacity-70 blur-3xl sm:-inset-8">
                      <img
                        src={pet.imageUrl}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full scale-110 object-cover opacity-45"
                        draggable={false}
                      />
                    </div>
                    <div className="relative rounded-[2rem] border border-hairline bg-surface-translucent p-2.5 shadow-2xl backdrop-blur-xl sm:p-3">
                      <button
                        type="button"
                        onClick={handlePet}
                        data-testid="pet-profile-portrait"
                        className="pet-button group relative block aspect-square w-full overflow-hidden rounded-[1.55rem] bg-surface-sunken shadow-inner focus:outline-none focus-visible:ring-4 focus-visible:ring-focus"
                        aria-label={t('game.petNamed', {name: pet.nickname})}
                      >
                        <img
                          ref={(node) => {
                            if (node?.complete) recordImpression();
                          }}
                          src={pet.imageUrl}
                          alt={t('game.imageAlt', {name: pet.nickname})}
                          onLoad={recordImpression}
                          className="h-full w-full object-cover transition-transform duration-200 motion-safe:group-hover:scale-[1.01] motion-safe:group-active:scale-[0.995]"
                          draggable={false}
                          decoding="async"
                          fetchPriority="high"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-3 bottom-3 flex min-h-11 items-center justify-center gap-2 rounded-full border border-hairline bg-canvas-veil px-4 py-2 text-sm font-black text-ink shadow-lg backdrop-blur-md sm:inset-x-5 sm:bottom-5"
                        >
                          <PawPrint className="h-4 w-4 text-accent-icon" />
                          {t('petPage.tapHint')}
                        </span>
                      </button>
                    </div>
                  </div>
                </section>

                <section
                  data-testid="pet-profile-identity"
                  className="order-1 lg:order-2 lg:pt-4"
                >
                  <p className="text-xs font-black uppercase tracking-[0.24em] text-info">
                    {t('petPage.eyebrow', {name: pet.nickname})}
                  </p>
                  <h1 className="mt-3 text-4xl font-black leading-[0.95] tracking-[-0.04em] text-ink sm:text-5xl lg:text-6xl">
                    {pet.nickname}
                  </h1>
                  <p className="mt-4 max-w-xl text-base leading-7 text-ink-subtle sm:text-lg">
                    {t('petPage.intro', {name: pet.nickname})}
                  </p>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {pet.location && (
                      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-info-line bg-info-surface px-3.5 py-2 text-sm font-bold text-info-ink">
                        <MapPin className="h-4 w-4" />
                        {pet.location.label}
                      </span>
                    )}
                    <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-accent-line bg-surface-translucent px-3.5 py-2 text-sm font-bold text-accent-ink">
                      <PawPrint className="h-4 w-4" />
                      {t('petPage.pettedCount', {
                        count: formatNumber(pet.petCount),
                      })}
                    </span>
                  </div>

                </section>

                <section className="order-3 lg:order-3">
                  {pet.bio && (
                    <div
                      data-testid="pet-profile-story"
                      className="mb-6 rounded-3xl border border-hairline bg-surface-translucent p-5 text-left shadow-lg backdrop-blur-sm sm:p-6"
                    >
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-ink-subtle">
                        {t('petPage.storyLabel', {name: pet.nickname})}
                      </p>
                      <p className="mt-3 text-lg font-semibold leading-8 text-ink-body sm:text-xl">
                        {pet.bio}
                      </p>
                    </div>
                  )}

                  <div
                    data-testid="pet-profile-actions"
                    className="flex flex-wrap items-center gap-3"
                  >
                    <PetShareButton
                      pet={pet}
                      source="pet_page"
                      className="flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-black text-on-accent shadow-lg transition hover:bg-accent-hover"
                    />
                    <a
                      href="/"
                      className="flex min-h-12 items-center gap-2 rounded-full border border-hairline bg-surface-translucent px-5 py-3 text-sm font-black text-ink-muted transition hover:bg-surface-hover hover:text-info"
                    >
                      {t('petPage.more')} <ArrowRight className="h-4 w-4" />
                    </a>
                    {config?.communityEnabled && (
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        className="flex min-h-12 items-center gap-2 rounded-full px-3 py-3 text-sm font-bold text-ink-muted transition hover:bg-surface-hover hover:text-warn"
                      >
                        <Flag className="h-4 w-4" />
                        {t('game.report')}
                      </button>
                    )}
                  </div>

                  <div className="mt-5 flex max-w-xl items-start gap-2 rounded-2xl border border-hairline bg-surface-translucent p-4 text-left text-xs leading-5 text-ink-muted backdrop-blur-sm">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                    <span>{t('petPage.privacy')}</span>
                  </div>
                </section>
              </div>

              <section className="mx-auto mt-9 max-w-4xl rounded-3xl border border-hairline bg-surface-translucent p-5 shadow-xl backdrop-blur-sm sm:p-6 lg:mt-12">
                <div className="mb-5 max-w-2xl">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-accent-ink">
                    {t('petPage.visitEyebrow')}
                  </p>
                  <h2 className="mt-2 text-2xl font-black tracking-[-0.02em] text-ink sm:text-3xl">
                    {t('petPage.visitTitle', {name: pet.nickname})}
                  </h2>
                  <p className="mt-2 leading-7 text-ink-subtle">
                    {t('petPage.visitBody')}
                  </p>
                </div>

                <GameProgress
                  progress={progress}
                  unlockedFactCards={factCardCollection.unlockedIds.length}
                  totalFactCards={FACT_CARD_CATALOG.length}
                  onOpenFactCards={() => openFactCollection()}
                  streakCount={streakDisplayCount}
                  onOpenStreak={() => setStreakDetailsOpen(true)}
                  unlockedFactCardIds={factCardCollection.unlockedIds}
                />
                <ComboCelebration count={comboMilestone} />
                {factCardPreviewId && (
                  <div className="mt-3">
                    <Suspense fallback={null}>
                      <FactCardPreview
                        cardId={factCardPreviewId}
                        onView={() => openFactCollection(factCardPreviewId)}
                        onDismiss={dismissFactCardPreview}
                      />
                    </Suspense>
                  </div>
                )}
                <GlobalMilestone count={globalClicks} />
                {streakMilestone !== null && !factCardPreviewId && (
                  <div className="mt-3">
                    <Suspense fallback={null}>
                      <StreakMilestoneReveal
                        count={streakMilestone}
                        longestCount={streak.longestCount}
                        onDismiss={dismissStreakMilestone}
                      />
                    </Suspense>
                  </div>
                )}
              </section>

              <p
                className="mx-auto mt-5 min-h-5 max-w-2xl text-center text-sm font-semibold text-ink-muted"
                role="status"
              >
                {message}
              </p>
            </article>
          ) : (
            <section className="max-w-lg text-center">
              <h1 className="text-3xl font-black text-ink">
                {t('petPage.loadFailedTitle')}
              </h1>
              <p className="mt-4 text-ink-subtle">{message}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-7 rounded-full bg-info-fill px-5 py-3 font-black text-on-bright hover:bg-info-fill-hover"
              >
                {t('petPage.tryAgain')}
              </button>
            </section>
          )}
        </div>
      </main>

      {reportOpen && pet && (
        <Suspense fallback={null}>
          <PetReportDialog
            pet={pet}
            siteKey={config?.turnstileSiteKey ?? ''}
            onClose={() => setReportOpen(false)}
          />
        </Suspense>
      )}
      {factCollectionOpen && (
        <Suspense fallback={null}>
          <FactCardCollectionDialog
            open
            unlockedIds={factCardCollection.unlockedIds}
            initialCardId={initialFactCardId}
            onClose={() => setFactCollectionOpen(false)}
            onSourceOpen={recordFactSourceOpened}
          />
        </Suspense>
      )}
      {streakDetailsOpen && (
        <Suspense fallback={null}>
          <StreakDetailsDialog
            open
            count={streakDisplayCount}
            longestCount={streak.longestCount}
            level={progress.level}
            unlockedFactCardIds={factCardCollection.unlockedIds}
            onClose={() => setStreakDetailsOpen(false)}
          />
        </Suspense>
      )}
      <SiteFooter />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <PetPage />
    </LocaleProvider>
  </StrictMode>,
);
