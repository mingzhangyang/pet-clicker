import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Flag,
  Globe2,
  ImagePlus,
  MapPin,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ClickResponse,
  CommunityConfig,
  OwnedPet,
  PetMapLocation,
  PetMapResponse,
  PetSummary,
  PetStatus,
  PetUploadResponse,
  StreamData,
} from '../shared/types';
import type {PetImpressionSource} from '../shared/product-analytics';
import Brand from './components/Brand';
import ConfirmDialog from './components/ConfirmDialog';
import GameProgress from './components/GameProgress';
import LanguageToggle from './components/LanguageToggle';
import ModerationBell from './components/ModerationBell';
import PetReportDialog from './components/PetReportDialog';
import PetShareButton from './components/PetShareButton';
import PetUploadDialog from './components/PetUploadDialog';
import SiteFooter from './components/SiteFooter';
import useGameProgress from './hooks/useGameProgress';
import usePetSound from './hooks/usePetSound';
import useStoredSound from './hooks/useStoredSound';
import {
  isPetSummary,
  isPublicPetLocation,
  isRecord,
} from './lib/pet-guards';
import {recordProductMetric} from './lib/product-metrics';
import {useI18n, type TranslationKey} from './lib/i18n';
import {
  hasUnseenModeration,
  readSeenModeration,
  writeSeenModeration,
} from './lib/moderation-notice';
import {petFeedbackOrigin} from './lib/pet-feedback';
import {browserVisitorId} from './lib/visitor';
import type {MapEvent} from './types';

const OWNER_TOKEN_KEY = 'pet-clicker-owner-token';
const OWNED_PET_POLL_MIN_MS = 10_000;
const OWNED_PET_POLL_MAX_MS = 5 * 60_000;
const WorldMap = lazy(() => import('./components/Map'));

function storedOwnerToken(): string | null {
  try {
    return localStorage.getItem(OWNER_TOKEN_KEY);
  } catch {
    return null;
  }
}

function forgetOwnerToken(): void {
  try {
    localStorage.removeItem(OWNER_TOKEN_KEY);
  } catch {
    // The in-memory owner state can still be cleared.
  }
}

// Validated per type rather than up front: only the counter events carry
// `globalClicks`, so requiring it everywhere would force a meaningless value
// onto events that have nothing to do with the counter.
function isStreamData(value: unknown): value is StreamData {
  if (!isRecord(value)) {
    return false;
  }
  if (value.type === 'pet-published') {
    return typeof value.petId === 'string' && value.petId.length > 0;
  }
  if (
    typeof value.globalClicks !== 'number' ||
    !Number.isFinite(value.globalClicks)
  ) {
    return false;
  }
  return value.type === 'init' ||
    (value.type === 'click' &&
      typeof value.eventId === 'string' &&
      value.count === 1 &&
      typeof value.lat === 'number' &&
      Number.isFinite(value.lat) &&
      typeof value.lng === 'number' &&
      Number.isFinite(value.lng));
}

function isClickResponse(value: unknown): value is ClickResponse {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks)
  );
}

function isPetMapResponse(value: unknown): value is PetMapResponse {
  return (
    isRecord(value) &&
    typeof value.truncated === 'boolean' &&
    Array.isArray(value.locations) &&
    value.locations.every(isPetMapLocation)
  );
}

function isPetMapLocation(value: unknown): value is PetMapLocation {
  return (
    isPublicPetLocation(value) &&
    isRecord(value) &&
    typeof value.petCount === 'number' &&
    Number.isFinite(value.petCount) &&
    typeof value.totalAffection === 'number' &&
    Number.isFinite(value.totalAffection)
  );
}

function isOwnedPet(value: unknown): value is OwnedPet {
  return (
    isPetSummary(value) &&
    isRecord(value) &&
    ['pending', 'approved', 'review', 'rejected', 'expired'].includes(
      String(value.status),
    )
  );
}

function statusCopy(
  pet: OwnedPet,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  formatDate: (value: string | number | Date) => string,
): string {
  switch (pet.status) {
    case 'pending':
      return t('game.status.pending');
    case 'review':
      return t('game.status.review');
    case 'rejected':
      return pet.moderationMessage || t('game.status.rejected');
    case 'expired':
      return t('game.status.expired');
    case 'approved':
      return pet.expiresAt
        ? t('game.status.publicUntil', {date: formatDate(pet.expiresAt)})
        : t('game.status.approved');
  }
}

export default function App() {
  const [globalClicks, setGlobalClicks] = useState(0);
  const [mapEvents, setMapEvents] = useState<MapEvent[]>([]);
  const [mapLocations, setMapLocations] = useState<PetMapLocation[]>([]);
  const [loadingMapLocations, setLoadingMapLocations] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<
    Array<{id: string; x: number; y: number; text: string}>
  >([]);
  const {soundEnabled, setSoundEnabled} = useStoredSound();
  const {progress, advance} = useGameProgress();
  const {t, formatNumber, formatDate, locale} = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [config, setConfig] = useState<CommunityConfig | null>(null);
  const [publicPet, setPublicPet] = useState<PetSummary | null>(null);
  const [ownedPet, setOwnedPet] = useState<OwnedPet | null>(null);
  const [ownerToken, setOwnerToken] = useState<string | null>(storedOwnerToken);
  const [seenModeration, setSeenModeration] = useState(readSeenModeration);
  // Reached from the WebSocket effect, which stays mounted for the page's life
  // and so cannot close over the current pet.
  const petPublishedRef = useRef<(petId: string) => void>(() => {});
  const awaitingReviewRef = useRef<PetStatus | null>(null);
  awaitingReviewRef.current = ownedPet?.status ?? null;
  const [visitorId] = useState(browserVisitorId);
  const [ownedImageUrl, setOwnedImageUrl] = useState<string | null>(null);
  const [showOwnedPet, setShowOwnedPet] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reportPet, setReportPet] = useState<PetSummary | null>(null);
  const [communityMessage, setCommunityMessage] = useState<string | null>(null);
  const [loadingPet, setLoadingPet] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingPet, setDeletingPet] = useState(false);
  const [levelAnnouncement, setLevelAnnouncement] = useState('');
  const [publicPetSource, setPublicPetSource] =
    useState<PetImpressionSource>('initial');
  const [publicPetImpressionKey, setPublicPetImpressionKey] = useState('');
  const ownedImageUrlRef = useRef<string | null>(null);
  const recordedImpressionRef = useRef('');
  const firstInteractionRecordedRef = useRef(false);
  const emptyStateRecordedRef = useRef(false);
  const mapSectionRef = useRef<HTMLElement | null>(null);
  const mapViewedRef = useRef(false);
  const triggerSound = usePetSound(soundEnabled);

  const displayLocation = useRef({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  });

  const setOwnedImage = useCallback((url: string | null) => {
    if (ownedImageUrlRef.current) {
      URL.revokeObjectURL(ownedImageUrlRef.current);
    }
    ownedImageUrlRef.current = url;
    setOwnedImageUrl(url);
  }, []);

  const loadRandomPet = useCallback(async (
    exclude?: string,
    locationId?: string,
    source: PetImpressionSource = 'initial',
  ) => {
    setLoadingPet(true);
    setCommunityMessage(null);
    try {
      const query = new URLSearchParams();
      if (exclude) query.set('exclude', exclude);
      if (locationId) query.set('location', locationId);
      const response = await fetch(
        `/api/pets/random${query.size ? `?${query.toString()}` : ''}`,
      );
      if (response.status === 204) {
        setPublicPet(null);
        setCommunityMessage(
          locationId
            ? tRef.current('game.noPetsAtLocation')
            : `${tRef.current('game.noPets')} ${tRef.current('game.beFirst')}`,
        );
        if (!locationId && !emptyStateRecordedRef.current) {
          emptyStateRecordedRef.current = true;
          recordProductMetric({event: 'empty_state_viewed'});
        }
        return;
      }
      const data: unknown = await response.json();
      if (!response.ok || !isRecord(data) || !isPetSummary(data.pet)) {
        throw new Error(tRef.current('game.loadFailed'));
      }
      setPublicPet(data.pet);
      setPublicPetSource(source);
      setPublicPetImpressionKey(crypto.randomUUID());
      setShowOwnedPet(false);
    } catch (error) {
      setCommunityMessage(
        error instanceof Error ? error.message : tRef.current('game.loadFailed'),
      );
    } finally {
      setLoadingPet(false);
    }
  }, []);

  useEffect(() => {
    recordProductMetric({event: 'app_loaded'});
  }, []);

  useEffect(() => {
    document.title =
      locale === 'zh'
        ? 'Pet Clicker — 全球宠物互动小游戏'
        : 'Pet Clicker — A Global Petting Game';
    document
      .querySelector<HTMLMetaElement>('meta[name="description"]')
      ?.setAttribute('content', `${t('game.description')} ${t('game.noAccount')}`);
  }, [locale, t]);

  useEffect(() => {
    const section = mapSectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;

    let visibilityTimer: number | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5,
        );
        if (visible && !mapViewedRef.current && visibilityTimer === undefined) {
          visibilityTimer = window.setTimeout(() => {
            mapViewedRef.current = true;
            visibilityTimer = undefined;
            recordProductMetric({event: 'map_viewed'});
            observer.disconnect();
          }, 1_000);
        } else if (!visible && visibilityTimer !== undefined) {
          window.clearTimeout(visibilityTimer);
          visibilityTimer = undefined;
        }
      },
      {threshold: [0.5]},
    );
    observer.observe(section);
    return () => {
      if (visibilityTimer !== undefined) {
        window.clearTimeout(visibilityTimer);
      }
      observer.disconnect();
    };
  }, []);

  const loadMapLocations = useCallback(async () => {
    setLoadingMapLocations(true);
    try {
      const response = await fetch('/api/pets/map');
      const data: unknown = await response.json();
      if (!response.ok || !isPetMapResponse(data)) {
        throw new Error('Pet cities could not be loaded.');
      }
      setMapLocations(data.locations);
    } catch (error) {
      console.error('Failed to load pet cities', error);
    } finally {
      setLoadingMapLocations(false);
    }
  }, []);

  const loadOwnedPet = useCallback(
    async (token: string) => {
      const authorization = {Authorization: `Bearer ${token}`};
      const response = await fetch('/api/my-pet', {headers: authorization});
      if (response.status === 401) {
        forgetOwnerToken();
        setOwnerToken(null);
        setOwnedPet(null);
        setOwnedImage(null);
        return;
      }
      if (response.status === 204) {
        setOwnedPet(null);
        setOwnedImage(null);
        return;
      }
      const data: unknown = await response.json();
      if (!response.ok || !isRecord(data) || !isOwnedPet(data.pet)) {
        throw new Error(tRef.current('game.ownerLoadFailed'));
      }
      setOwnedPet(data.pet);
      if (data.pet.status === 'rejected' || data.pet.status === 'expired') {
        setOwnedImage(null);
        return;
      }
      const imageResponse = await fetch('/api/my-pet/image', {
        headers: authorization,
      });
      if (imageResponse.ok) {
        setOwnedImage(URL.createObjectURL(await imageResponse.blob()));
      } else {
        setOwnedImage(null);
      }
    },
    [setOwnedImage],
  );

  // The broadcast carries only an id. The status and expiry still come from
  // `/api/my-pet`, so there is one source of truth whether the news arrived over
  // the socket, from a poll, or from a fresh visit.
  petPublishedRef.current = (petId: string) => {
    if (!ownerToken || ownedPet?.id !== petId) {
      return;
    }
    void loadOwnedPet(ownerToken).catch(() => undefined);
  };

  const unreadModeration = hasUnseenModeration(ownedPet, seenModeration);

  const openModerationNotice = () => {
    setShowOwnedPet(true);
    if (ownedPet) {
      writeSeenModeration(ownedPet);
      setSeenModeration({petId: ownedPet.id, status: ownedPet.status});
      setCommunityMessage(
        ownedPet.status === 'approved'
          ? t('notice.approvedToast')
          : ownedPet.status === 'rejected'
            ? ownedPet.moderationMessage || t('notice.rejectedToast')
            : statusCopy(ownedPet, t, formatDate),
      );
    }
  };

  useEffect(() => {
    return () => {
      if (ownedImageUrlRef.current) {
        URL.revokeObjectURL(ownedImageUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    void fetch('/api/config')
      .then(async (response) => {
        const data: unknown = await response.json();
        if (
          !response.ok ||
          !isRecord(data) ||
          typeof data.communityEnabled !== 'boolean' ||
          typeof data.petLocationsEnabled !== 'boolean' ||
          typeof data.turnstileSiteKey !== 'string'
        ) {
          throw new Error('Community configuration is unavailable.');
        }
        if (!disposed) {
          const nextConfig: CommunityConfig = {
            communityEnabled: data.communityEnabled,
            petLocationsEnabled: data.petLocationsEnabled,
            turnstileSiteKey: data.turnstileSiteKey,
          };
          setConfig(nextConfig);
          if (nextConfig.communityEnabled) {
            void loadRandomPet();
          } else {
            setCommunityMessage(tRef.current('game.communityUnavailable'));
          }
        }
      })
      .catch(() => {
        if (!disposed) {
          setConfig({
            communityEnabled: false,
            petLocationsEnabled: false,
            turnstileSiteKey: '',
          });
          setCommunityMessage(tRef.current('game.communityUnavailable'));
        }
      });
    return () => {
      disposed = true;
    };
  }, [loadRandomPet]);

  useEffect(() => {
    if (!config?.petLocationsEnabled) return;
    void loadMapLocations();
    const interval = window.setInterval(() => {
      void loadMapLocations();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [config?.petLocationsEnabled, loadMapLocations]);

  // A human reviewer answers in hours, not seconds, so this backs off instead of
  // asking every 12s forever, and goes silent entirely while the tab is hidden.
  // Reading the status from a ref keeps the socket-independent schedule from
  // being torn down and restarted -- with an extra immediate fetch each time --
  // on every status change.
  useEffect(() => {
    if (!ownerToken || !config?.communityEnabled) {
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    let delay = OWNED_PET_POLL_MIN_MS;

    const stillWaiting = () =>
      awaitingReviewRef.current === 'pending' ||
      awaitingReviewRef.current === 'review';

    const schedule = () => {
      if (disposed || document.hidden || !stillWaiting()) {
        return;
      }
      timer = window.setTimeout(() => {
        void refresh();
      }, delay);
      delay = Math.min(delay * 2, OWNED_PET_POLL_MAX_MS);
    };

    const refresh = async () => {
      try {
        await loadOwnedPet(ownerToken);
      } catch (error) {
        if (!disposed) {
          setCommunityMessage(
            error instanceof Error
              ? error.message
              : tRef.current('game.ownerLoadFailed'),
          );
        }
      }
      schedule();
    };

    const onVisibility = () => {
      if (document.hidden || disposed) {
        return;
      }
      // Coming back is the moment an answer is most likely to be waiting, so
      // check at once and start the backoff over.
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      delay = OWNED_PET_POLL_MIN_MS;
      void refresh();
    };

    void refresh();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [config?.communityEnabled, loadOwnedPet, ownerToken]);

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
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!isStreamData(parsed)) {
          return;
        }
        if (parsed.type === 'pet-published') {
          petPublishedRef.current(parsed.petId);
          return;
        }
        setGlobalClicks((current) => Math.max(current, parsed.globalClicks));
        if (parsed.type === 'click') {
          setMapEvents((current) => {
            if (current.some((item) => item.id === parsed.eventId)) {
              return current;
            }
            return [
              ...current.slice(-20),
              {
                id: parsed.eventId,
                lat: parsed.lat,
                lng: parsed.lng,
                timestamp: Date.now(),
                isLocal: false,
                locationId: parsed.locationId,
              },
            ];
          });
        }
      });
      socket.addEventListener('close', () => {
        if (!disposed) {
          retryTimer = window.setTimeout(
            connect,
            Math.min(1_000 * 2 ** retryAttempt++, 15_000),
          );
        }
      });
      socket.addEventListener('error', () => socket?.close());
    };
    connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
      socket?.close();
    };
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      setMapEvents((events) => events.filter((event) => now - event.timestamp < 2_000));
    }, 1_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!floatingTexts.length) {
      return;
    }
    const timeout = window.setTimeout(
      () => setFloatingTexts((texts) => texts.slice(1)),
      1_000,
    );
    return () => window.clearTimeout(timeout);
  }, [floatingTexts]);

  const visiblePet = showOwnedPet ? ownedPet : publicPet;
  const visibleImage = showOwnedPet ? ownedImageUrl : publicPet?.imageUrl ?? null;
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    setImageReady(false);
  }, [visibleImage]);
  const clickablePetId = showOwnedPet
    ? ownedPet?.status === 'approved'
      ? ownedPet.id
      : undefined
    : publicPet?.id;

  useEffect(() => {
    if (showOwnedPet && ownedPet) {
      recordProductMetric({event: 'owned_pet_viewed'});
    }
  }, [ownedPet?.id, showOwnedPet]);

  const recordVisiblePetImpression = () => {
    if (
      showOwnedPet ||
      !publicPet ||
      !publicPetImpressionKey ||
      recordedImpressionRef.current === publicPetImpressionKey
    ) {
      return;
    }
    recordedImpressionRef.current = publicPetImpressionKey;
    recordProductMetric({
      event: 'pet_impression',
      petId: publicPet.id,
      source: publicPetSource,
    });
  };

  const handlePet = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const advancement = advance();
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    if (!firstInteractionRecordedRef.current) {
      firstInteractionRecordedRef.current = true;
      recordProductMetric({event: 'first_pet_interaction'});
    }
    if (advancement.leveledUp) {
      recordProductMetric({event: 'level_completed'});
      setLevelAnnouncement(
        t('game.levelUp', {level: advancement.progress.level}),
      );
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
    setFloatingTexts((current) => [
      ...current,
      {
        id: eventId,
        x: origin.x - 20 + Math.random() * 40,
        y: origin.y - 40,
        text: t('game.affectionGain'),
      },
    ]);
    const publicEventLocation = clickablePetId ? visiblePet?.location : null;
    const eventLocation = publicEventLocation ?? displayLocation.current;
    const mapEvent: MapEvent = {
      id: eventId,
      lat: eventLocation.lat,
      lng: eventLocation.lng,
      timestamp: Date.now(),
      isLocal: true,
      ...(publicEventLocation ? {locationId: publicEventLocation.id} : {}),
    };
    setMapEvents((events) => [...events.slice(-20), mapEvent]);

    void fetch('/api/click', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pet-Visitor-Id': visitorId,
      },
      body: JSON.stringify({
        eventId,
        count: 1,
        lat: mapEvent.lat,
        lng: mapEvent.lng,
        ...(clickablePetId ? {petId: clickablePetId} : {}),
      }),
    })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok || !isClickResponse(data)) {
          throw new Error(`Click sync failed with status ${response.status}`);
        }
        setGlobalClicks((current) => Math.max(current, data.globalClicks));
        if (typeof data.petClicks === 'number' && clickablePetId) {
          if (showOwnedPet) {
            setOwnedPet((pet) =>
              pet?.id === clickablePetId ? {...pet, petCount: data.petClicks!} : pet,
            );
          } else {
            setPublicPet((pet) =>
              pet?.id === clickablePetId ? {...pet, petCount: data.petClicks!} : pet,
            );
          }
        }
      })
      .catch((error) => {
        if (error instanceof Error && error.message.includes('status 429')) {
          setCommunityMessage(t('game.rateLimited'));
          return;
        }
        setCommunityMessage(t('game.syncFailed'));
        console.error('Failed to sync click', error);
      });
  };

  const handleUploaded = (response: PetUploadResponse) => {
    const token = response.ownerToken ?? ownerToken;
    let ownerKeySaved = true;
    if (response.ownerToken) {
      try {
        localStorage.setItem(OWNER_TOKEN_KEY, response.ownerToken);
      } catch {
        ownerKeySaved = false;
      }
      setOwnerToken(response.ownerToken);
    }
    setOwnedPet(response.pet);
    setShowOwnedPet(true);
    setCommunityMessage(
      ownerKeySaved
        ? t('game.submitted')
        : t('game.submittedNoKey'),
    );
    if (token) {
      void loadOwnedPet(token).catch(() => {
        setCommunityMessage(t('game.statusRefreshFailed'));
      });
    }
  };

  const deleteOwnedPet = async () => {
    if (!ownerToken) {
      return;
    }
    setDeletingPet(true);
    let response: Response;
    try {
      response = await fetch('/api/my-pet', {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${ownerToken}`},
      });
    } catch {
      setCommunityMessage(t('game.deleteFailed'));
      setDeletingPet(false);
      return;
    }
    if (!response.ok && response.status !== 204) {
      setCommunityMessage(t('game.deleteFailed'));
      setDeletingPet(false);
      return;
    }
    forgetOwnerToken();
    setOwnerToken(null);
    setOwnedPet(null);
    setOwnedImage(null);
    setShowOwnedPet(false);
    setDeleteConfirmOpen(false);
    setDeletingPet(false);
    setCommunityMessage(t('game.deleted'));
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-950 font-sans text-slate-100 selection:bg-pink-500/30">
      <header className="border-b border-white/10 px-4 py-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
          <Brand compact />
          <div className="flex items-center gap-1.5 sm:gap-3">
            {ownerToken && (
              <ModerationBell
                unread={unreadModeration}
                onOpen={openModerationNotice}
              />
            )}
            <LanguageToggle />
          <button
            type="button"
            onClick={() => setSoundEnabled((enabled) => !enabled)}
              className="icon-control"
            aria-label={soundEnabled ? t('sound.mute') : t('sound.enable')}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>
            <div className="flex min-w-[4.5rem] flex-col items-end">
              <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-wider text-slate-300">
                <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('game.globalAffection')}</span>
            </span>
              <span
                className="bg-gradient-to-r from-sky-300 to-indigo-300 bg-clip-text text-2xl font-black text-transparent tabular-nums"
                aria-label={`${t('game.globalAffection')}: ${formatNumber(globalClicks)}`}
              >
                {formatNumber(globalClicks)}
            </span>
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center gap-7 px-6 py-8 sm:gap-9 sm:py-12">
        <section className="mx-auto w-full max-w-2xl text-center" aria-labelledby="game-title">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-sky-400">
            {t('game.eyebrow')}
          </p>
          <h1 id="game-title" className="text-3xl font-black tracking-tight text-white sm:text-5xl">
            {t('game.title')}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-lg sm:leading-7">
            {t('game.description')}{' '}
            <span className="text-slate-200">{t('game.noAccount')}</span>
          </p>
        </section>

        {floatingTexts.map((item) => (
            <div
              key={item.id}
              className="pet-feedback text-lg font-black text-pink-300 drop-shadow-md"
              style={{
                '--feedback-x': `${item.x}px`,
                '--feedback-y': `${item.y}px`,
              } as CSSProperties}
              aria-hidden="true"
            >
              {item.text}
            </div>
          ))}

        <section className="flex w-full max-w-lg flex-col items-center gap-5">
          <div className="group relative">
            <button
              type="button"
              onClick={handlePet}
              className="pet-button relative z-10 flex h-52 w-52 cursor-pointer select-none items-center justify-center overflow-hidden rounded-full border-4 border-slate-700/60 bg-slate-800/50 text-[145px] leading-none drop-shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-400 sm:h-64 sm:w-64 sm:text-[160px]"
              aria-label={
                visiblePet
                  ? t('game.petNamed', {name: visiblePet.nickname})
                  : t('game.petDefault')
              }
            >
              {visibleImage ? (
                <>
                  {/* Held under the photo until it decodes, so swapping pets
                      fades in rather than flashing an empty circle. */}
                  {!imageReady && (
                    <span
                      className="absolute inset-0 animate-pulse bg-slate-800"
                      aria-hidden="true"
                    />
                  )}
                  <img
                    src={visibleImage}
                    alt={
                      visiblePet
                        ? t('game.imageAlt', {name: visiblePet.nickname})
                        : ''
                    }
                    className={`relative h-full w-full object-cover transition-opacity duration-200 ${
                      imageReady ? 'opacity-100' : 'opacity-0'
                    }`}
                    draggable={false}
                    decoding="async"
                    fetchPriority="high"
                    onLoad={() => {
                      setImageReady(true);
                      recordVisiblePetImpression();
                    }}
                    // Settle on failure too, so a broken image cannot leave the
                    // placeholder pulsing forever.
                    onError={() => setImageReady(true)}
                  />
                </>
              ) : (
                <span aria-hidden="true">🐱</span>
              )}
            </button>
            <div className="absolute inset-0 z-0 rounded-full bg-pink-500/20 blur-[100px] transition-colors duration-500 group-hover:bg-pink-500/30" />
          </div>

          <GameProgress progress={progress} />

          {visiblePet && (
            <div className="w-full rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-center">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 shrink-0 text-pink-400" />
                <h2 className="min-w-0 break-words text-2xl font-black">
                  {visiblePet.nickname}
                </h2>
              </div>
              {visiblePet.bio && (
                <p className="mt-2 break-words text-sm leading-6 text-slate-300">
                  {visiblePet.bio}
                </p>
              )}
              {visiblePet.location && (
                <p className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-bold text-sky-100">
                  <MapPin className="h-3.5 w-3.5" />
                  {t('game.near', {location: visiblePet.location.label})}
                </p>
              )}
              <p className="mt-3 text-sm font-bold text-pink-300">
                {t('game.timesPetted', {count: formatNumber(visiblePet.petCount)})}
              </p>
              {showOwnedPet && ownedPet && (
                <p className="mt-2 text-xs leading-5 text-slate-300">
                  {statusCopy(ownedPet, t, formatDate)}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3">
            {config?.communityEnabled && (
              <>
                {publicPet && (
                  <button
                  type="button"
                  disabled={loadingPet}
                  onClick={() => {
                    recordProductMetric({event: 'meet_another_clicked'});
                    void loadRandomPet(
                      publicPet?.id,
                      undefined,
                      'meet_another',
                    );
                  }}
                    className="button-secondary border-sky-300/30 bg-sky-400 text-slate-950 hover:bg-sky-300"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingPet ? 'animate-spin' : ''}`} />
                    {t('game.meetAnother')}
                </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!publicPet) {
                      recordProductMetric({event: 'empty_state_publish_clicked'});
                    }
                    recordProductMetric({event: 'publish_dialog_opened'});
                    setUploadOpen(true);
                  }}
                  className="button-primary"
                >
                  <ImagePlus className="h-4 w-4" />
                  {ownerToken ? t('game.replace') : t('game.publish')}
                </button>
              </>
            )}
            {ownedPet && (
              <button
                type="button"
                onClick={() => setShowOwnedPet((shown) => !shown)}
                className="button-secondary"
              >
                {showOwnedPet ? t('game.showCommunity') : t('game.viewMine')}
              </button>
            )}
            {visiblePet && clickablePetId && (
              <PetShareButton pet={visiblePet} source="home" />
            )}
            {!showOwnedPet && publicPet && (
              <button
                type="button"
                onClick={() => setReportPet(publicPet)}
                className="button-secondary bg-transparent text-slate-300 hover:text-amber-200"
              >
                <Flag className="h-4 w-4" /> {t('game.report')}
              </button>
            )}
            {showOwnedPet && ownerToken && (
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="button-secondary bg-transparent text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
              >
                <Trash2 className="h-4 w-4" /> {t('game.delete')}
              </button>
            )}
          </div>

          <div className="flex max-w-md items-start gap-2 text-left text-xs leading-5 text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              {t('game.trust')} {t('game.ownerKey')}
            </span>
          </div>
          <p
            className="min-h-5 text-center text-sm font-semibold text-slate-200"
            role="status"
            aria-live="polite"
          >
            {communityMessage}
          </p>
          <p className="sr-only" role="status" aria-live="polite">
            {levelAnnouncement}
          </p>
        </section>
      </main>

      <section ref={mapSectionRef} className="mt-auto w-full p-6 pb-12">
        <Suspense
          fallback={
            <div className="mx-auto aspect-[16/9] w-full max-w-4xl animate-pulse rounded-2xl border border-white/10 bg-slate-900" />
          }
        >
          <WorldMap
            events={mapEvents}
            locations={mapLocations}
            loadingLocations={loadingMapLocations}
            selectedLocationId={visiblePet?.location?.id}
            onSelectLocation={(location) => {
              setCommunityMessage(
                t('game.findingLocation', {location: location.label}),
              );
              void loadRandomPet(undefined, location.id, 'map_location');
            }}
          />
        </Suspense>
        <p className="mx-auto mt-4 max-w-4xl text-center text-xs leading-5 text-slate-400">
          {t('map.footnote')}
        </p>
      </section>

      {config?.communityEnabled && (
        <>
          {uploadOpen && (
            <PetUploadDialog
              open
              ownerToken={ownerToken}
              siteKey={config.turnstileSiteKey}
              locationsEnabled={config.petLocationsEnabled}
              initialLocation={ownedPet?.location ?? null}
              onClose={() => setUploadOpen(false)}
              onUploaded={handleUploaded}
            />
          )}
          <PetReportDialog
            pet={reportPet}
            siteKey={config.turnstileSiteKey}
            onClose={() => setReportPet(null)}
          />
        </>
      )}
      <ConfirmDialog
        open={deleteConfirmOpen}
        title={t('game.deleteConfirmTitle')}
        body={t('game.deleteConfirmBody')}
        confirmLabel={t('game.deleteConfirmAction')}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void deleteOwnedPet()}
        busy={deletingPet}
        danger
      />
      <SiteFooter />
    </div>
  );
}
