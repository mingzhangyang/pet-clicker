import {StrictMode, useEffect, useRef, useState, type MouseEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig, AnimatePresence, motion} from 'motion/react';
import {
  ArrowRight,
  Flag,
  MapPin,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ClickResponse,
  CommunityConfig,
  PetSummary,
} from '../shared/types';
import Brand from './components/Brand';
import PetReportDialog from './components/PetReportDialog';
import PetShareButton from './components/PetShareButton';
import SiteFooter from './components/SiteFooter';
import usePetSound from './hooks/usePetSound';
import {
  isCommunityConfig,
  isPetSummary,
  isRecord,
} from './lib/pet-guards';
import {recordProductMetric} from './lib/product-metrics';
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

function PetPage() {
  const [pet, setPet] = useState<PetSummary | null>(null);
  const [config, setConfig] = useState<CommunityConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [message, setMessage] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [floating, setFloating] = useState<
    Array<{id: string; x: number; y: number}>
  >([]);
  const [visitorId] = useState(browserVisitorId);
  const displayLocation = useRef({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  });
  const impressionRecorded = useRef(false);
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
          throw new Error('This pet could not be loaded.');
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
              : 'This pet could not be loaded.',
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
    triggerSound('pet');
    const eventId = crypto.randomUUID();
    setFloating((items) => [
      ...items,
      {id: eventId, x: event.clientX, y: event.clientY - 30},
    ]);
    setPet((current) =>
      current ? {...current, petCount: current.petCount + 1} : current,
    );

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
      })
      .catch((error) => {
        setMessage(
          error instanceof Error
            ? error.message
            : 'This interaction could not be synced.',
        );
      });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <Brand compact />
          <button
            type="button"
            onClick={() => setSoundEnabled((enabled) => !enabled)}
            className="rounded-full p-3 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label={soundEnabled ? 'Mute sound' : 'Turn on sound'}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <VolumeX className="h-5 w-5" />
            )}
          </button>
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-14 sm:py-20">
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-pink-500/10 blur-[120px]" />
        <AnimatePresence>
          {floating.map((item) => (
            <motion.div
              key={item.id}
              initial={{opacity: 1, x: item.x, y: item.y, scale: 0.6}}
              animate={{opacity: 0, y: item.y - 90, scale: 1.4}}
              transition={{duration: 0.75, ease: 'easeOut'}}
              className="pointer-events-none fixed left-0 top-0 z-50 text-2xl font-black text-pink-400"
            >
              +1
            </motion.div>
          ))}
        </AnimatePresence>

        {loading ? (
          <div className="relative flex items-center gap-3 text-sm font-bold text-slate-300">
            <RefreshCw className="h-5 w-5 animate-spin text-sky-400" />
            Loading this pet…
          </div>
        ) : unavailable || (!pet && !message) ? (
          <section className="relative max-w-lg text-center">
            <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full border border-white/10 bg-slate-900 text-6xl">
              🐾
            </div>
            <h1 className="mt-7 text-3xl font-black text-white">
              This pet is no longer public
            </h1>
            <p className="mt-4 leading-7 text-slate-400">
              It may have been replaced, deleted, removed, or reached the end
              of its 90-day sharing period.
            </p>
            <a
              href="/"
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-3 font-black text-slate-950 hover:bg-sky-400"
            >
              Meet another pet <ArrowRight className="h-4 w-4" />
            </a>
          </section>
        ) : pet ? (
          <article className="relative w-full max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-400">
              A pet shared with you
            </p>
            <motion.button
              whileHover={{scale: 1.03}}
              whileTap={{scale: 0.92, rotate: -3}}
              type="button"
              onClick={handlePet}
              className="mx-auto mt-6 block h-64 w-64 overflow-hidden rounded-full border-4 border-slate-700/60 bg-slate-900 shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-500 sm:h-72 sm:w-72"
              aria-label={`Pet ${pet.nickname}`}
            >
              <img
                src={pet.imageUrl}
                alt={`${pet.nickname}, a community pet`}
                onLoad={recordImpression}
                className="h-full w-full object-cover"
                draggable={false}
              />
            </motion.button>

            <div className="mt-7 rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-xl">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 text-pink-400" />
                <h1 className="text-3xl font-black text-white">{pet.nickname}</h1>
              </div>
              {pet.bio && (
                <p className="mx-auto mt-3 max-w-md leading-7 text-slate-300">
                  {pet.bio}
                </p>
              )}
              {pet.location && (
                <p className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-bold text-sky-100">
                  <MapPin className="h-3.5 w-3.5" />
                  Near {pet.location.label}
                </p>
              )}
              <p className="mt-4 text-sm font-bold text-pink-300">
                {pet.petCount.toLocaleString()} community pets
              </p>
              <p className="mt-2 text-xs text-slate-500">
                Tap the photo to send a little affection.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <PetShareButton
                pet={pet}
                source="pet_page"
                className="flex items-center gap-2 rounded-full bg-pink-500 px-5 py-2.5 text-sm font-black text-white transition hover:bg-pink-400"
              />
              {config?.communityEnabled && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-amber-300"
                >
                  <Flag className="h-4 w-4" />
                  Report
                </button>
              )}
              <a
                href="/"
                className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm font-bold text-slate-300 hover:bg-slate-800 hover:text-sky-200"
              >
                Meet more pets <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <div className="mx-auto mt-7 flex max-w-md items-start gap-2 text-left text-xs leading-5 text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              Public pet photos are moderated, stripped of metadata, and
              removed after 90 days.
            </div>
            <p className="mt-4 min-h-5 text-sm font-semibold text-slate-300" role="status">
              {message}
            </p>
          </article>
        ) : (
          <section className="relative max-w-lg text-center">
            <h1 className="text-3xl font-black text-white">
              This pet could not be loaded
            </h1>
            <p className="mt-4 text-slate-400">{message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-7 rounded-full bg-sky-500 px-5 py-3 font-black text-slate-950 hover:bg-sky-400"
            >
              Try again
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
    <MotionConfig reducedMotion="user">
      <PetPage />
    </MotionConfig>
  </StrictMode>,
);
