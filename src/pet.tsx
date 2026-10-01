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
import type {
  ClickResponse,
  CommunityConfig,
  PetSummary,
  ClickBatchEvent,
  InitialStateEvent,
} from '../shared/types';
import AffectionCounter from './components/AffectionCounter';
import Brand from './components/Brand';
import ComboSparks from './components/ComboSparks';
import ComboCelebration from './components/ComboCelebration';
import GlobalMilestone from './components/GlobalMilestone';
import GameProgress from './components/GameProgress';
import PresenceIndicator from './components/PresenceIndicator';
import SettingsMenu from './components/SettingsMenu';
import PetReportDialog from './components/PetReportDialog';
import PetShareButton from './components/PetShareButton';
import SiteFooter from './components/SiteFooter';
import useComboStreak from './hooks/useComboStreak';
import useGameProgress from './hooks/useGameProgress';
import useStreak from './hooks/useStreak';
import usePetSound from './hooks/usePetSound';
import usePetTrick from './hooks/usePetTrick';
import useStoredSound from './hooks/useStoredSound';
import type {FeedbackItem} from './types';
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
import {reconnectDelay} from './lib/reconnect';
import {browserVisitorId} from './lib/visitor';
import './index.css';

const PET_PATH_PATTERN =
  /^\/pet\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i;
// Matches the `.pet-feedback` animation. Past that the element is fully
// transparent, so keeping it is keeping a node nobody can see.
const FEEDBACK_LIFETIME_MS = 700;
// How soon a sweep that cleared nothing tries again. See the sweep effect.
const FEEDBACK_SWEEP_RETRY_MS = 16;
// A ceiling for the pathological case -- a held-down mouse, a script -- so the
// list cannot outgrow what a screen could show even if a sweep is delayed.
const MAX_FLOATING_TEXTS = 30;
const StreakMilestoneReveal = lazy(
  () => import('./components/StreakMilestoneReveal'),
);

function petIdFromPath(): string | null {
  return window.location.pathname.match(PET_PATH_PATTERN)?.[1] ?? null;
}

function isClickResponse(value: unknown): value is ClickResponse {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks)
  );
}

/**
 * The share page only tracks the global counter, so this deliberately narrows
 * to the counter-bearing events and ignores the rest of the stream.
 */
function isCounterEvent(
  value: unknown,
): value is ClickBatchEvent | InitialStateEvent {
  return (
    isRecord(value) &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks) &&
    (value.type === 'init' || value.type === 'clicks')
  );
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
    milestone: streakMilestone,
    recordVisit: recordStreakVisit,
    dismissMilestone: dismissStreakMilestone,
  } = useStreak();
  const {trick, rollTrick} = usePetTrick();
  const {registerClick, milestone: comboMilestone} = useComboStreak();
  const [globalClicks, setGlobalClicks] = useState<number | null>(null);
  const [presence, setPresence] = useState<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [floating, setFloating] = useState<FeedbackItem[]>([]);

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
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let retryAttempt = 0;
    let disposed = false;
    const connect = () => {
      const streamUrl = new URL('/api/stream', window.location.href);
      streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(streamUrl);
      socket.addEventListener('open', () => {
        retryAttempt = 0;
      });
      socket.addEventListener('message', (event) => {
        try {
          const data: unknown = JSON.parse(String(event.data));
          if (isCounterEvent(data)) {
            setGlobalClicks((current) =>
          current === null
            ? data.globalClicks
            : Math.max(current, data.globalClicks),
        );
            if (typeof data.presence === 'number' && Number.isFinite(data.presence)) {
              setPresence(data.presence);
            }
          }
        } catch {
          // Ignore malformed broadcast messages.
        }
      });
      socket.addEventListener('close', () => {
        if (!disposed) {
          retryTimer = window.setTimeout(connect, reconnectDelay(retryAttempt++));
        }
      });
      socket.addEventListener('error', () => socket?.close());
    };
    connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, []);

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

  // Aimed at the oldest entry rather than restarted on every change. Petting is
  // the one thing a visitor does continuously, and a timer that resets on each
  // new label never fired at all under a steady click -- the finished
  // animations just accumulated. Entries are appended in order, so the head is
  // always the next to go, and one sweep clears everything already due.
  //
  // A sweep that clears nothing re-arms itself. A timeout can run a hair before
  // the deadline it was handed -- the clock the scheduler works from is not the
  // one `Date.now()` reads -- and then the filter drops no entry, which leaves
  // the head, and so this effect's dependency, exactly as it was. Without the
  // retry no later timer would ever be scheduled and the labels would pile up
  // for the life of the tab.
  const nextFeedbackExpiry = floating[0]?.expiresAt;
  useEffect(() => {
    if (nextFeedbackExpiry === undefined) return;
    let timer = 0;
    const sweep = () => {
      const now = Date.now();
      setFloating((items) => items.filter((item) => item.expiresAt > now));
      timer = window.setTimeout(sweep, FEEDBACK_SWEEP_RETRY_MS);
    };
    timer = window.setTimeout(
      sweep,
      Math.max(0, nextFeedbackExpiry - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [nextFeedbackExpiry]);

  const recordImpression = () => {
    if (!pet || impressionRecorded.current) return;
    impressionRecorded.current = true;
    recordProductMetric({
      event: 'pet_impression',
      petId: pet.id,
      source: 'shared_link',
    });
  };

  const handlePet = (event: MouseEvent<HTMLButtonElement>) => {
    if (!pet) return;
    const advancement = advance();
    const petTrick = rollTrick();
    const comboHit = registerClick();
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    if (!firstInteractionRecorded.current) {
      firstInteractionRecorded.current = true;
      recordProductMetric({event: 'first_pet_interaction'});
      recordStreakVisit();
    }
    if (advancement.leveledUp) {
      recordProductMetric({event: 'level_completed'});
      setMessage(t('game.levelUp', {level: advancement.progress.level}));
      fireLevelUpConfetti();
    }
    const eventId = crypto.randomUUID();
    const origin = petFeedbackOrigin(event);
    setFloating((items) =>
      [
        ...items,
        {
          id: eventId,
          x: origin.x,
          y: origin.y - 30,
          text: t(pickFeedbackTextKey(petTrick)),
          expiresAt: Date.now() + FEEDBACK_LIFETIME_MS,
          ...(comboHit ? {variant: 'combo' as const} : {}),
        },
      ].slice(-MAX_FLOATING_TEXTS),
    );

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
            current ? {...current, petCount: data.petClicks!} : current,
          );
        }
        setGlobalClicks((current) =>
          current === null
            ? data.globalClicks
            : Math.max(current, data.globalClicks),
        );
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
    <div className="flex min-h-screen flex-col bg-canvas text-ink-strong">
      <header className="border-b border-hairline px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
          <Brand compact />
          <div className="flex items-center gap-1.5">
            <AffectionCounter count={globalClicks} />
            <PresenceIndicator count={presence} />
            <SettingsMenu
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((enabled) => !enabled)}
            />
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-10 sm:py-16">
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-glow blur-[120px]" />
        {floating.map((item) => (
            <div
              key={item.id}
              className="pet-feedback text-lg font-black text-accent-ink"
              style={{
                '--feedback-x': `${item.x}px`,
                '--feedback-y': `${item.y}px`,
              } as CSSProperties}
              aria-hidden="true"
            >
              {item.text}
              {item.variant === 'combo' && <ComboSparks />}
            </div>
          ))}

        {loading ? (
          <div className="relative flex items-center gap-3 text-sm font-bold text-ink-muted">
            <RefreshCw className="h-5 w-5 animate-spin text-info" />
            {t('game.loadingPet')}
          </div>
        ) : unavailable || (!pet && !message) ? (
          <section className="relative max-w-lg text-center">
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
          <article className="relative w-full max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-info">
              {t('petPage.eyebrow')}
            </p>
            <button
              type="button"
              onClick={handlePet}
              data-trick={trick ?? undefined}
              className="pet-button mx-auto mt-6 block h-56 w-56 overflow-hidden rounded-full border-4 border-avatar-ring bg-surface shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-focus sm:h-72 sm:w-72"
              aria-label={t('game.petNamed', {name: pet.nickname})}
            >
              <img
                // Same reason as the game page: a cached photo is done before
                // React attaches `onLoad`, and the impression would go
                // unrecorded for exactly the visitors who came back a second
                // time. `recordImpression` already fires at most once.
                ref={(node) => {
                  if (node?.complete) recordImpression();
                }}
                src={pet.imageUrl}
                alt={t('game.imageAlt', {name: pet.nickname})}
                onLoad={recordImpression}
                className="h-full w-full object-cover"
                draggable={false}
                decoding="async"
                fetchPriority="high"
              />
            </button>

            <div className="mx-auto mt-6 max-w-md">
              <GameProgress progress={progress} streakCount={streak.count} />
              <ComboCelebration count={comboMilestone} />
              <GlobalMilestone count={globalClicks} />
              {streakMilestone !== null && (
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
            </div>

            <div className="mt-5 rounded-3xl border border-hairline bg-surface-translucent p-6 shadow-xl">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 shrink-0 text-accent-icon" />
                <h1 className="min-w-0 break-words text-3xl font-black text-ink">
                  {pet.nickname}
                </h1>
              </div>
              {pet.bio && (
                <p className="mx-auto mt-3 max-w-md break-words leading-7 text-ink-muted">
                  {pet.bio}
                </p>
              )}
              {pet.location && (
                <p className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full border border-info-line bg-info-surface px-3 py-1.5 text-xs font-bold text-info-ink">
                  <MapPin className="h-3.5 w-3.5" />
                  {t('game.near', {location: pet.location.label})}
                </p>
              )}
              <p className="mt-4 text-sm font-bold text-accent-ink">
                {t('game.timesPetted', {count: formatNumber(pet.petCount)})}
              </p>
              <p className="mt-2 text-xs text-ink-muted">
                {t('petPage.tapHint')}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <PetShareButton
                pet={pet}
                source="pet_page"
                className="flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-black text-on-accent transition hover:bg-accent-hover"
              />
              {config?.communityEnabled && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-hairline px-4 py-2.5 text-sm font-bold text-ink-muted hover:bg-surface-hover hover:text-warn"
                >
                  <Flag className="h-4 w-4" />
                  {t('game.report')}
                </button>
              )}
              <a
                href="/"
                className="flex min-h-11 items-center gap-2 rounded-full border border-hairline px-4 py-2.5 text-sm font-bold text-ink-muted hover:bg-surface-hover hover:text-info"
              >
                {t('petPage.more')} <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <div className="mx-auto mt-7 flex max-w-md items-start gap-2 text-left text-xs leading-5 text-ink-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {t('petPage.privacy')}
            </div>
            <p className="mt-4 min-h-5 text-sm font-semibold text-ink-muted" role="status">
              {message}
            </p>
          </article>
        ) : (
          <section className="relative max-w-lg text-center">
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
      </main>

      <PetReportDialog
        pet={reportOpen ? pet : null}
        siteKey={config?.turnstileSiteKey ?? ''}
        onClose={() => setReportOpen(false)}
      />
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
