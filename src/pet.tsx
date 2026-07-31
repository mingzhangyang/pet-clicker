import {
  StrictMode,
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
  Globe2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ClickResponse,
  CommunityConfig,
  PetSummary,
  ClickEvent,
  InitialStateEvent,
} from '../shared/types';
import Brand from './components/Brand';
import GameProgress from './components/GameProgress';
import LanguageToggle from './components/LanguageToggle';
import PetReportDialog from './components/PetReportDialog';
import PetShareButton from './components/PetShareButton';
import SiteFooter from './components/SiteFooter';
import useGameProgress from './hooks/useGameProgress';
import usePetSound from './hooks/usePetSound';
import useStoredSound from './hooks/useStoredSound';
import {
  isCommunityConfig,
  isPetSummary,
  isRecord,
} from './lib/pet-guards';
import {recordProductMetric} from './lib/product-metrics';
import {LocaleProvider, useI18n} from './lib/i18n';
import {petFeedbackOrigin} from './lib/pet-feedback';
import {browserVisitorId} from './lib/visitor';
import './index.css';

const PET_PATH_PATTERN =
  /^\/pet\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i;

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
): value is ClickEvent | InitialStateEvent {
  return (
    isRecord(value) &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks) &&
    (value.type === 'init' || value.type === 'click')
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
  const [globalClicks, setGlobalClicks] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [floating, setFloating] = useState<
    Array<{id: string; x: number; y: number; text: string}>
  >([]);
  const [visitorId] = useState(browserVisitorId);
  const displayLocation = useRef({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  });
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
    let disposed = false;
    const connect = () => {
      const streamUrl = new URL('/api/stream', window.location.href);
      streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(streamUrl);
      socket.addEventListener('message', (event) => {
        try {
          const data: unknown = JSON.parse(String(event.data));
          if (isCounterEvent(data)) {
            setGlobalClicks((current) => Math.max(current, data.globalClicks));
          }
        } catch {
          // Ignore malformed broadcast messages.
        }
      });
      socket.addEventListener('close', () => {
        if (!disposed) {
          retryTimer = window.setTimeout(connect, 3_000);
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

  useEffect(() => {
    if (!floating.length) return;
    const timer = window.setTimeout(
      () => setFloating((items) => items.slice(1)),
      900,
    );
    return () => window.clearTimeout(timer);
  }, [floating]);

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
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    if (!firstInteractionRecorded.current) {
      firstInteractionRecorded.current = true;
      recordProductMetric({event: 'first_pet_interaction'});
    }
    if (advancement.leveledUp) {
      recordProductMetric({event: 'level_completed'});
      setMessage(t('game.levelUp', {level: advancement.progress.level}));
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        void import('canvas-confetti').then(({default: confetti}) => {
          void confetti({
            particleCount: 100,
            spread: 70,
            origin: {y: 0.6},
            colors: ['#ffb7b2', '#ff9a9e', '#fecfef'],
          });
        });
      }
    }
    const eventId = crypto.randomUUID();
    const origin = petFeedbackOrigin(event);
    setFloating((items) => [
      ...items,
      {
        id: eventId,
        x: origin.x,
        y: origin.y - 30,
        text: t('game.affectionGain'),
      },
    ]);

    const location = pet.location ?? displayLocation.current;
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
        setGlobalClicks((current) => Math.max(current, data.globalClicks));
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
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
          <Brand compact />
          <div className="flex items-center gap-1.5">
            <div
              className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 sm:flex"
              aria-label={`${t('game.globalAffection')}: ${formatNumber(globalClicks)}`}
            >
              <Globe2 className="h-4 w-4 text-sky-300" aria-hidden="true" />
              {formatNumber(globalClicks)}
            </div>
            <LanguageToggle />
            <button
              type="button"
              onClick={() => setSoundEnabled((enabled) => !enabled)}
              className="icon-control"
              aria-label={soundEnabled ? t('sound.mute') : t('sound.enable')}
              aria-pressed={soundEnabled}
            >
              {soundEnabled ? (
                <Volume2 className="h-5 w-5" />
              ) : (
                <VolumeX className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-10 sm:py-16">
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-pink-500/10 blur-[120px]" />
        {floating.map((item) => (
            <div
              key={item.id}
              className="pet-feedback text-lg font-black text-pink-300"
              style={{
                '--feedback-x': `${item.x}px`,
                '--feedback-y': `${item.y}px`,
              } as CSSProperties}
              aria-hidden="true"
            >
              {item.text}
            </div>
          ))}

        {loading ? (
          <div className="relative flex items-center gap-3 text-sm font-bold text-slate-300">
            <RefreshCw className="h-5 w-5 animate-spin text-sky-400" />
            {t('game.loadingPet')}
          </div>
        ) : unavailable || (!pet && !message) ? (
          <section className="relative max-w-lg text-center">
            <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border border-white/10 bg-slate-900 text-6xl">
              🐾
            </div>
            <h1 className="mt-7 text-3xl font-black text-white">
              {t('petPage.unavailableTitle')}
            </h1>
            <p className="mt-4 leading-7 text-slate-400">
              {t('petPage.unavailableBody')}
            </p>
            <a
              href="/"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-3 font-black text-slate-950 hover:bg-sky-400"
            >
              {t('game.meetAnother')} <ArrowRight className="h-4 w-4" />
            </a>
          </section>
        ) : pet ? (
          <article className="relative w-full max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-400">
              {t('petPage.eyebrow')}
            </p>
            <button
              type="button"
              onClick={handlePet}
              className="pet-button mx-auto mt-6 block h-56 w-56 overflow-hidden rounded-full border-4 border-slate-700/60 bg-slate-900 shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-500 sm:h-72 sm:w-72"
              aria-label={t('game.petNamed', {name: pet.nickname})}
            >
              <img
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
              <GameProgress progress={progress} />
            </div>

            <div className="mt-5 rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-xl">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 shrink-0 text-pink-400" />
                <h1 className="min-w-0 break-words text-3xl font-black text-white">
                  {pet.nickname}
                </h1>
              </div>
              {pet.bio && (
                <p className="mx-auto mt-3 max-w-md break-words leading-7 text-slate-300">
                  {pet.bio}
                </p>
              )}
              {pet.location && (
                <p className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-bold text-sky-100">
                  <MapPin className="h-3.5 w-3.5" />
                  {t('game.near', {location: pet.location.label})}
                </p>
              )}
              <p className="mt-4 text-sm font-bold text-pink-300">
                {t('game.timesPetted', {count: formatNumber(pet.petCount)})}
              </p>
              <p className="mt-2 text-xs text-slate-300">
                {t('petPage.tapHint')}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <PetShareButton
                pet={pet}
                source="pet_page"
                className="flex min-h-11 items-center gap-2 rounded-full bg-pink-700 px-5 py-2.5 text-sm font-black text-white transition hover:bg-pink-600"
              />
              {config?.communityEnabled && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex min-h-11 items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-amber-300"
                >
                  <Flag className="h-4 w-4" />
                  {t('game.report')}
                </button>
              )}
              <a
                href="/"
                className="flex min-h-11 items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-sky-200"
              >
                {t('petPage.more')} <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <div className="mx-auto mt-7 flex max-w-md items-start gap-2 text-left text-xs leading-5 text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              {t('petPage.privacy')}
            </div>
            <p className="mt-4 min-h-5 text-sm font-semibold text-slate-300" role="status">
              {message}
            </p>
          </article>
        ) : (
          <section className="relative max-w-lg text-center">
            <h1 className="text-3xl font-black text-white">
              {t('petPage.loadFailedTitle')}
            </h1>
            <p className="mt-4 text-slate-400">{message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-7 rounded-full bg-sky-500 px-5 py-3 font-black text-slate-950 hover:bg-sky-400"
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
