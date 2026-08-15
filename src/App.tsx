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
  ChevronDown,
  Flag,
  ImagePlus,
  Map as MapIcon,
  MapPin,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  Trash2,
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
  BroadcastClick,
  StreamData,
} from '../shared/types';
import {
  campaignSourceFromSearch,
  type PetImpressionSource,
} from '../shared/product-analytics';
import AffectionCounter from './components/AffectionCounter';
import Brand from './components/Brand';
import ConfirmDialog from './components/ConfirmDialog';
import GameProgress from './components/GameProgress';
import ModerationBell from './components/ModerationBell';
import ComboSparks from './components/ComboSparks';
import ModerationNoticeDialog from './components/ModerationNoticeDialog';
import PresenceIndicator from './components/PresenceIndicator';
import SettingsMenu from './components/SettingsMenu';
import PetReportDialog from './components/PetReportDialog';
import PetShareButton from './components/PetShareButton';
import PetUploadDialog from './components/PetUploadDialog';
import SiteFooter from './components/SiteFooter';
import useGameProgress from './hooks/useGameProgress';
import useFactCards from './hooks/useFactCards';
import useStreak from './hooks/useStreak';
import useComboStreak from './hooks/useComboStreak';
import usePetSound from './hooks/usePetSound';
import usePetTrick from './hooks/usePetTrick';
import useStoredSound from './hooks/useStoredSound';
import {
  isPetSummary,
  isPublicPetLocation,
  isRecord,
} from './lib/pet-guards';
import {fireLevelUpConfetti} from './lib/confetti';
import {
  FACT_CARD_CATALOG,
  type FactCardId,
} from './lib/fact-card-catalog';
import {recordProductMetric} from './lib/product-metrics';
import {pickFeedbackTextKey} from './lib/pet-tricks';
import {
  useI18n,
  type TranslationKey,
  type TranslationParams,
} from './lib/i18n';
import {
  hasUnseenModeration,
  readSeenModeration,
  writeSeenModeration,
} from './lib/moderation-notice';
import {petFeedbackOrigin} from './lib/pet-feedback';
import {reconnectDelay} from './lib/reconnect';
import {browserVisitorId} from './lib/visitor';
import type {FeedbackItem, MapEvent} from './types';

const OWNER_TOKEN_KEY = 'pet-clicker-owner-token';
const OWNED_PET_POLL_MIN_MS = 10_000;
const OWNED_PET_POLL_MAX_MS = 5 * 60_000;
// Matches the `.pet-feedback` animation. Past that the element is fully
// transparent, so keeping it is keeping a node nobody can see.
const FEEDBACK_LIFETIME_MS = 700;
// How soon a sweep that cleared nothing tries again. See the sweep effect.
const FEEDBACK_SWEEP_RETRY_MS = 16;
// A ceiling for the pathological case -- a held-down mouse, a script -- so the
// list cannot outgrow what a screen could show even if a sweep is delayed.
const MAX_FLOATING_TEXTS = 30;
// Shown in the pet button before any photo has loaded -- no owned pet
// uploaded yet, and no community pet to borrow. One is picked at random per
// mount (not re-rolled on every render) so the empty state has a little
// personality instead of always being the same character.
const PLACEHOLDER_AVATARS = [
  '/avatars/avatar-cat.webp',
  '/avatars/avatar-dog.webp',
  '/avatars/avatar-hedgehog.webp',
  '/avatars/avatar-bird.webp',
  '/avatars/avatar-rabbit.webp',
];
const WorldMap = lazy(() => import('./components/Map'));
const FactCardPreview = lazy(() => import('./components/FactCardPreview'));
const StreakMilestoneReveal = lazy(
  () => import('./components/StreakMilestoneReveal'),
);
const FactCardCollectionDialog = lazy(
  () => import('./components/FactCardCollectionDialog'),
);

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

function pickPlaceholderAvatar(): string {
  const index = Math.floor(Math.random() * PLACEHOLDER_AVATARS.length);
  return PLACEHOLDER_AVATARS[index];
}

function mapStartsOpen(): boolean {
  return (
    typeof window === 'undefined' ||
    !window.matchMedia('(max-width: 767px)').matches
  );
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
  return (
    value.type === 'init' ||
    (value.type === 'clicks' &&
      Array.isArray(value.clicks) &&
      value.clicks.every(isBroadcastClick))
  );
}

function isBroadcastClick(value: unknown): value is BroadcastClick {
  return (
    isRecord(value) &&
    typeof value.eventId === 'string' &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  );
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

/**
 * The two lines the review-result modal shows.
 *
 * A decided pet leads with the verdict and follows with the specifics: how long
 * it stays public, or the moderator's own note where they left one. Any other
 * status has no verdict to announce, so the status line is the whole message.
 */
function moderationNoticeCopy(
  pet: OwnedPet | null,
  t: (key: TranslationKey, params?: TranslationParams) => string,
  formatDate: (value: string | number | Date) => string,
): {headline: string; detail?: string} {
  if (!pet) {
    return {headline: t('notice.noPet')};
  }
  if (pet.status === 'approved') {
    return {
      headline: t('notice.approvedToast'),
      detail: pet.expiresAt
        ? t('game.status.publicUntil', {date: formatDate(pet.expiresAt)})
        : undefined,
    };
  }
  if (pet.status === 'rejected') {
    return {
      headline: t('notice.rejectedToast'),
      detail: pet.moderationMessage ?? undefined,
    };
  }
  return {headline: statusCopy(pet, t, formatDate)};
}

// The status line outlives the moment it was set: a visitor can read it, then
// switch languages. Keeping the translation keys instead of the finished
// sentence lets the message follow the interface.
interface CommunityMessage {
  keys: TranslationKey[];
  params?: TranslationParams;
}

function keyMessage(
  keys: TranslationKey | TranslationKey[],
  params?: TranslationParams,
): CommunityMessage {
  return {keys: Array.isArray(keys) ? keys : [keys], params};
}

function communityMessageText(
  message: CommunityMessage,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string {
  return message.keys.map((key) => t(key, message.params)).join(' ');
}

export default function App() {
  const [globalClicks, setGlobalClicks] = useState<number | null>(null);
  // A live gauge, not a monotonic counter like `globalClicks` -- the latest
  // frame simply replaces it, no ratcheting.
  const [presence, setPresence] = useState<number | null>(null);
  const [mapEvents, setMapEvents] = useState<MapEvent[]>([]);
  const [mapLocations, setMapLocations] = useState<PetMapLocation[]>([]);
  const [loadingMapLocations, setLoadingMapLocations] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<FeedbackItem[]>([]);
  const {soundEnabled, setSoundEnabled} = useStoredSound();
  const {progress, advance} = useGameProgress();
  const {
    streak,
    milestone: streakMilestone,
    recordVisit: recordStreakVisit,
    dismissMilestone: dismissStreakMilestone,
  } = useStreak();
  const {
    collection: factCardCollection,
    previewId: factCardPreviewId,
    unlockForLevel: unlockFactCardForLevel,
    dismissPreview: dismissFactCardPreview,
  } = useFactCards(progress.level, streak.count);
  const {trick, rollTrick} = usePetTrick();
  const {registerClick} = useComboStreak();
  const {t, formatNumber, formatDate, locale} = useI18n();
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
  const [placeholderAvatar] = useState(pickPlaceholderAvatar);
  const [ownedImageUrl, setOwnedImageUrl] = useState<string | null>(null);
  const [showOwnedPet, setShowOwnedPet] = useState(false);
  const [moderationNoticeOpen, setModerationNoticeOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reportPet, setReportPet] = useState<PetSummary | null>(null);
  const [communityMessage, setCommunityMessage] =
    useState<CommunityMessage | null>(null);
  const [loadingPet, setLoadingPet] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingPet, setDeletingPet] = useState(false);
  const [levelAnnouncement, setLevelAnnouncement] = useState('');
  const [factCollectionOpen, setFactCollectionOpen] = useState(false);
  const [initialFactCardId, setInitialFactCardId] =
    useState<FactCardId | null>(null);
  const [publicPetSource, setPublicPetSource] =
    useState<PetImpressionSource>('initial');
  const [publicPetImpressionKey, setPublicPetImpressionKey] = useState('');
  const ownedImageUrlRef = useRef<string | null>(null);
  const recordedImpressionRef = useRef('');
  const firstInteractionRecordedRef = useRef(false);
  const emptyStateRecordedRef = useRef(false);
  const mapSectionRef = useRef<HTMLElement | null>(null);
  const [mapOpen, setMapOpen] = useState(() => mapStartsOpen());
  const mapViewedRef = useRef(false);
  const factCollectionRecordedRef = useRef(false);
  const factSourceRecordedRef = useRef(false);
  const triggerSound = usePetSound(soundEnabled);

  // Lazily: a `useRef` argument is evaluated on every render, and this one is
  // only ever read from the first.
  const [displayLocation] = useState(() => ({
    lat: (Math.random() - 0.5) * 80,
    lng: (Math.random() - 0.5) * 360,
  }));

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
            ? keyMessage('game.noPetsAtLocation')
            : keyMessage(['game.noPets', 'game.beFirst']),
        );
        if (!locationId && !emptyStateRecordedRef.current) {
          emptyStateRecordedRef.current = true;
          recordProductMetric({event: 'empty_state_viewed'});
        }
        return;
      }
      const data: unknown = await response.json();
      if (!response.ok || !isRecord(data) || !isPetSummary(data.pet)) {
        throw new Error(`Community pet request failed with status ${response.status}`);
      }
      setPublicPet(data.pet);
      setPublicPetSource(source);
      setPublicPetImpressionKey(crypto.randomUUID());
      setShowOwnedPet(false);
    } catch (error) {
      setCommunityMessage(keyMessage('game.loadFailed'));
      console.error('Failed to load a community pet', error);
    } finally {
      setLoadingPet(false);
    }
  }, []);

  useEffect(() => {
    recordProductMetric({event: 'app_loaded'});
    const campaignSource = campaignSourceFromSearch(window.location.search);
    if (campaignSource) {
      recordProductMetric({event: 'campaign_landing', source: campaignSource});
    }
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
    if (!mapOpen) return;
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
  }, [mapOpen]);

  // Stable so the memoized world map is not re-rendered by a fresh closure on
  // every click.
  const selectMapLocation = useCallback(
    (location: PetMapLocation) => {
      setCommunityMessage(
        keyMessage('game.findingLocation', {location: location.label}),
      );
      void loadRandomPet(undefined, location.id, 'map_location');
    },
    [loadRandomPet],
  );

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
        throw new Error(`Owned pet request failed with status ${response.status}`);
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
  const moderationNotice = moderationNoticeCopy(ownedPet, t, formatDate);

  // The outcome goes in a modal rather than the status line at the foot of the
  // section: the bell is in the header, and that line renders about a thousand
  // pixels further down, so setting it left the click with nothing to show for
  // itself. Switching the stage to the owner's pet still happens, so dismissing
  // the modal lands on the pet the news is about.
  const openModerationNotice = () => {
    setShowOwnedPet(true);
    setModerationNoticeOpen(true);
    if (ownedPet) {
      writeSeenModeration(ownedPet);
      setSeenModeration({petId: ownedPet.id, status: ownedPet.status});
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
            setCommunityMessage(keyMessage('game.communityUnavailable'));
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
          setCommunityMessage(keyMessage('game.communityUnavailable'));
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
          setCommunityMessage(keyMessage('game.ownerLoadFailed'));
          console.error('Failed to refresh the owned pet', error);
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
        setGlobalClicks((current) =>
          current === null
            ? parsed.globalClicks
            : Math.max(current, parsed.globalClicks),
        );
        // Tolerates a server that hasn't rolled out the field yet (or an
        // older cached client) instead of clobbering the last known count.
        if (typeof parsed.presence === 'number' && Number.isFinite(parsed.presence)) {
          setPresence(parsed.presence);
        }
        if (parsed.type === 'clicks') {
          // One frame now carries a window of clicks rather than a single one.
          // The existing id de-duplication still applies, so a click this browser
          // already drew locally does not get a second ping.
          setMapEvents((current) => {
            const seen = new Set(current.map((item) => item.id));
            const added = parsed.clicks
              .filter((click) => !seen.has(click.eventId))
              .map((click) => ({
                id: click.eventId,
                lat: click.lat,
                lng: click.lng,
                timestamp: Date.now(),
                isLocal: false,
                locationId: click.locationId,
              }));
            return added.length === 0
              ? current
              : [...current, ...added].slice(-20);
          });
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
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
      socket?.close();
    };
  }, []);

  // Only runs while there is something to expire, and hands back the array it
  // was given when nothing aged out. `filter` always allocates, so sweeping
  // unconditionally re-rendered the whole page -- world map included -- once a
  // second for as long as the tab stayed open, whether or not anyone was there.
  const hasMapEvents = mapEvents.length > 0;
  useEffect(() => {
    if (!hasMapEvents) {
      return;
    }
    const interval = window.setInterval(() => {
      const now = Date.now();
      setMapEvents((events) => {
        const live = events.filter((event) => now - event.timestamp < 2_000);
        return live.length === events.length ? events : live;
      });
    }, 1_000);
    return () => window.clearInterval(interval);
  }, [hasMapEvents]);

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
  // retry the effect would never run again, no later timer would ever be
  // scheduled, and every label from that moment on would stay in the document
  // for the life of the tab. That is the accumulation this sweep exists to
  // prevent, reappearing through a door the first fix left open.
  const nextFeedbackExpiry = floatingTexts[0]?.expiresAt;
  useEffect(() => {
    if (nextFeedbackExpiry === undefined) {
      return;
    }
    let timeout = 0;
    const sweep = () => {
      const now = Date.now();
      setFloatingTexts((texts) => texts.filter((text) => text.expiresAt > now));
      timeout = window.setTimeout(sweep, FEEDBACK_SWEEP_RETRY_MS);
    };
    timeout = window.setTimeout(
      sweep,
      Math.max(0, nextFeedbackExpiry - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [nextFeedbackExpiry]);

  const visiblePet = showOwnedPet ? ownedPet : publicPet;
  const visibleImage = showOwnedPet ? ownedImageUrl : publicPet?.imageUrl ?? null;
  // Which photo has finished, rather than a flag an effect resets. A photo the
  // browser already holds can finish before React attaches `onLoad`, and `load`
  // never fires a second time; keying readiness to the URL means a new photo
  // starts out unready with no reset to race against.
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  const imageReady = visibleImage !== null && loadedImage === visibleImage;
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

  useEffect(() => {
    if (streakMilestone !== null) {
      recordProductMetric({event: 'streak_milestone_reached'});
    }
  }, [streakMilestone]);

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

  // Safe to reach more than once for the same photo: the state lands on the URL
  // it already holds and the impression guards against repeats.
  const markImageLoaded = () => {
    setLoadedImage(visibleImage);
    recordVisiblePetImpression();
  };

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

  const handlePet = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const advancement = advance();
    const petTrick = rollTrick();
    const comboHit = registerClick();
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    // `streak.count` from the render closure is correct for every click
    // after the first of a visit; only the very first click needs the
    // synchronous return value, since that's the one click where today's
    // reconciliation hasn't made it into a render yet.
    let currentStreakDays = streak.count;
    let streakJustRecorded = false;
    if (!firstInteractionRecordedRef.current) {
      firstInteractionRecordedRef.current = true;
      recordProductMetric({event: 'first_pet_interaction'});
      // Once per visit, not once per click -- reconciling again on the same
      // day is a harmless no-op, but there's no reason to pay for it 20
      // times just because petting is rapid-fire.
      currentStreakDays = recordStreakVisit().count;
      streakJustRecorded = true;
    }
    // Whether the floating bubble itself should carry the level-up text --
    // only when nothing else already celebrates it. A card unlock gets the
    // much bigger reveal card, so it doesn't need this too; every other
    // level-up (Level 1, or anything past the fact-card catalog's own top
    // level) previously had nothing to show beyond confetti and an
    // sr-only announcement.
    let showsLevelUpBubble = false;
    if (advancement.leveledUp) {
      recordProductMetric({event: 'level_completed'});
    }
    // Checked on a level-up (as before) but also the first click of a visit
    // that just recorded a new streak day -- a streak-gated card can become
    // eligible on a day nothing else about the level changed.
    if (advancement.leveledUp || streakJustRecorded) {
      const unlockedCardId = unlockFactCardForLevel(
        advancement.progress.level,
        currentStreakDays,
      );
      if (unlockedCardId) {
        recordProductMetric({event: 'fact_card_unlocked'});
        if (advancement.leveledUp) {
          setLevelAnnouncement('');
          void import('./lib/fact-cards')
            .then(({factCardById}) => {
              setLevelAnnouncement(
                t('facts.levelAnnouncement', {
                  level: advancement.progress.level,
                  title: factCardById(unlockedCardId).copy[locale].title,
                }),
              );
            })
            .catch(() => {
              setLevelAnnouncement(
                t('game.levelUp', {level: advancement.progress.level}),
              );
            });
        }
      } else if (advancement.leveledUp) {
        showsLevelUpBubble = true;
        setLevelAnnouncement(
          t('game.levelUp', {level: advancement.progress.level}),
        );
      }
    }
    if (advancement.leveledUp) {
      fireLevelUpConfetti();
    }
    const eventId = crypto.randomUUID();
    const origin = petFeedbackOrigin(event);
    const feedbackText = showsLevelUpBubble
      ? t('game.levelUp', {level: advancement.progress.level})
      : t(pickFeedbackTextKey(petTrick));
    setFloatingTexts((current) =>
      [
        ...current,
        {
          id: eventId,
          x: origin.x - 20 + Math.random() * 40,
          y: origin.y - 40,
          text: feedbackText,
          expiresAt: Date.now() + FEEDBACK_LIFETIME_MS,
          ...(comboHit ? {variant: 'combo' as const} : {}),
        },
      ].slice(-MAX_FLOATING_TEXTS),
    );
    const publicEventLocation = clickablePetId ? visiblePet?.location : null;
    const eventLocation = publicEventLocation ?? displayLocation;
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
        setGlobalClicks((current) =>
          current === null
            ? data.globalClicks
            : Math.max(current, data.globalClicks),
        );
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
          setCommunityMessage(keyMessage('game.rateLimited'));
          return;
        }
        setCommunityMessage(keyMessage('game.syncFailed'));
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
      keyMessage(ownerKeySaved ? 'game.submitted' : 'game.submittedNoKey'),
    );
    if (token) {
      void loadOwnedPet(token).catch(() => {
        setCommunityMessage(keyMessage('game.statusRefreshFailed'));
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
      setCommunityMessage(keyMessage('game.deleteFailed'));
      setDeletingPet(false);
      return;
    }
    if (!response.ok && response.status !== 204) {
      setCommunityMessage(keyMessage('game.deleteFailed'));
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
    setCommunityMessage(keyMessage('game.deleted'));
  };

  // The map's collapsed-on-mobile toggle is the one place the live pulse
  // feed (`mapEvents`, already swept down to the last 2s) is otherwise
  // invisible unless a visitor opens the map. Surfacing the most recent
  // labeled ping here doubles as an incentive to open it. Only ever uses a
  // pet's own already-public, already-rounded city -- never a visitor's
  // location, since click visitors are never geolocated server-side.
  const recentActivityCity = (() => {
    for (let i = mapEvents.length - 1; i >= 0; i--) {
      const event = mapEvents[i];
      if (event.isLocal || !event.locationId) continue;
      const location = mapLocations.find((loc) => loc.id === event.locationId);
      if (location) return location.city;
    }
    return null;
  })();

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-canvas font-sans text-ink-strong selection:bg-pink-500/30">
      <header className="border-b border-hairline px-4 py-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Brand compact />
          {/* Icon controls sit right after Brand with a plain `gap-3` -- no
              auto margin of its own -- so its position is a function of
              Brand's width alone, never the pills'. That's deliberate: an
              earlier version gave this div the `ml-auto` instead, and a
              growing total pushed *it* left to keep the pair flush against
              the row's right edge, moving Settings under a visitor's thumb
              (caught by the "growing counter never moves controls" test).
              Bell + Settings also never grow with live data, so paired with
              Brand they're always well under any real header width (~250px
              at most, against a 320px reflow floor) -- the one pairing
              `flex-wrap` can guarantee never has to split across lines,
              wrapping always dropping the *next* item that doesn't fit. */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {ownerToken && (
              <ModerationBell
                unread={unreadModeration}
                onOpen={openModerationNotice}
              />
            )}
            <SettingsMenu
              soundEnabled={soundEnabled}
              onToggleSound={() => setSoundEnabled((enabled) => !enabled)}
            />
          </div>
          {/* The two pills are the only part of the header that grows with
              live data (a lengthening total, a join/leave in presence), so
              they're the only item allowed to drop to a row of its own.
              Below `sm`, `w-full` forces that split unconditionally --
              rather than only when the pills happen not to fit -- so the
              row they land on is always the same shape: a full-width second
              line with nothing else on it, which `justify-center` can then
              centre them in. Icons never move either way, since their own
              row never depends on what the pills do.

              At `sm` and up there's always room for one line, so `w-auto`
              plus `ml-auto` goes back to trailing the icon controls flush
              against the row's right edge, as before. */}
          <div className="flex w-full shrink-0 items-center justify-center gap-1.5 sm:w-auto sm:ml-auto sm:gap-3">
            <AffectionCounter count={globalClicks} />
            <PresenceIndicator count={presence} />
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center gap-7 px-6 py-8 sm:gap-9 sm:py-12">
        {/* Wide enough for the title to hold one line in any of the fonts the
            stack can land on -- Segoe UI needs about 680px where the Linux
            fallback needs 644 -- rather than only in the one CI happens to
            use. The middle size matters for the same reason: between sm and
            lg no container width can fit 48px type. */}
        <section className="mx-auto w-full max-w-4xl text-center" aria-labelledby="game-title">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-info">
            {t('game.eyebrow')}
          </p>
          <h1
            id="game-title"
            className="text-3xl font-black tracking-tight text-ink sm:text-4xl lg:text-5xl"
          >
            {t('game.title')}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-ink-muted sm:text-lg sm:leading-7">
            {t('game.description')}{' '}
            <span className="text-ink-body">{t('game.noAccount')}</span>
          </p>
        </section>

        {floatingTexts.map((item) => (
            <div
              key={item.id}
              className="pet-feedback text-lg font-black text-accent-ink drop-shadow-md"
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

        <section className="flex w-full max-w-xl flex-col items-center gap-5">
          <div className="group relative">
            <button
              type="button"
              onClick={handlePet}
              data-trick={trick ?? undefined}
              className="pet-button relative z-10 flex h-52 w-52 cursor-pointer select-none items-center justify-center overflow-hidden rounded-full border-4 border-avatar-ring bg-surface-muted drop-shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-focus sm:h-64 sm:w-64"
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
                    // A photo the browser already holds finishes before React
                    // can attach `onLoad`, and `load` will not fire again, so
                    // the element is asked directly on attach. Without this,
                    // arriving from a share page -- which just cached this very
                    // photo -- left the placeholder pulsing over a picture that
                    // was already on screen.
                    ref={(node) => {
                      if (node?.complete) markImageLoaded();
                    }}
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
                    onLoad={markImageLoaded}
                    // Settle on failure too, so a broken image cannot leave the
                    // placeholder pulsing forever.
                    onError={markImageLoaded}
                  />
                </>
              ) : (
                <img
                  src={placeholderAvatar}
                  alt=""
                  aria-hidden="true"
                  className="h-full w-full object-contain p-3"
                  draggable={false}
                  decoding="async"
                />
              )}
            </button>
            <div className="absolute inset-0 z-0 rounded-full bg-glow opacity-80 blur-[100px] transition-opacity duration-500 group-hover:opacity-100" />
          </div>
          <p className="-mt-2 text-sm font-bold text-accent-ink">
            {t('game.tapHint')}
          </p>

          <GameProgress
            progress={progress}
            unlockedFactCards={factCardCollection.unlockedIds.length}
            totalFactCards={FACT_CARD_CATALOG.length}
            onOpenFactCards={() => openFactCollection()}
            streakCount={streak.count}
          />

          {factCardPreviewId && (
            <Suspense fallback={null}>
              <FactCardPreview
                cardId={factCardPreviewId}
                onView={() => openFactCollection(factCardPreviewId)}
                onDismiss={dismissFactCardPreview}
              />
            </Suspense>
          )}

          {streakMilestone !== null && !factCardPreviewId && (
            <Suspense fallback={null}>
              <StreakMilestoneReveal
                count={streakMilestone}
                longestCount={streak.longestCount}
                onDismiss={dismissStreakMilestone}
              />
            </Suspense>
          )}

          {visiblePet && (
            <div className="w-full rounded-2xl border border-hairline bg-surface-translucent p-5 text-center">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 shrink-0 text-accent-icon" />
                <h2 className="min-w-0 break-words text-2xl font-black">
                  {visiblePet.nickname}
                </h2>
              </div>
              {visiblePet.bio && (
                <p className="mt-2 break-words text-sm leading-6 text-ink-muted">
                  {visiblePet.bio}
                </p>
              )}
              {visiblePet.location && (
                <p className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full border border-info-line bg-info-surface px-3 py-1.5 text-xs font-bold text-info-ink">
                  <MapPin className="h-3.5 w-3.5" />
                  {t('game.near', {location: visiblePet.location.label})}
                </p>
              )}
              <p className="mt-3 text-sm font-bold text-accent-ink">
                {t('game.timesPetted', {count: formatNumber(visiblePet.petCount)})}
              </p>
              {showOwnedPet && ownedPet && (
                <p className="mt-2 text-xs leading-5 text-ink-muted">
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
                        publicPet.id,
                        undefined,
                        'meet_another',
                      );
                    }}
                    className="button-primary"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${loadingPet ? 'animate-spin' : ''}`}
                    />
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
                  className={
                    publicPet
                      ? 'button-secondary border-info-line bg-info-surface text-info-ink hover:bg-info-surface'
                      : 'button-primary'
                  }
                >
                  <ImagePlus className="h-4 w-4" />
                  {ownerToken ? t('game.replace') : t('game.publish')}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2">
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
                className="button-secondary bg-transparent text-ink-muted hover:text-warn"
              >
                <Flag className="h-4 w-4" /> {t('game.report')}
              </button>
            )}
            {showOwnedPet && ownerToken && (
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="button-secondary bg-transparent text-ink-muted hover:border-danger hover:text-danger"
              >
                <Trash2 className="h-4 w-4" /> {t('game.delete')}
              </button>
            )}
          </div>

          <p
            className={`w-full max-w-lg text-center text-sm font-semibold ${
              communityMessage
                ? 'rounded-xl border border-info-line bg-info-surface px-4 py-3 text-info-ink'
                : 'min-h-5 text-ink-body'
            }`}
            role="status"
            aria-live="polite"
          >
            {communityMessage && communityMessageText(communityMessage, t)}
          </p>
          <div className="flex max-w-lg items-start gap-2 text-left text-xs leading-5 text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>
              {t('game.trust')} {t('game.ownerKey')}
            </span>
          </div>
          <p className="sr-only" role="status" aria-live="polite">
            {levelAnnouncement}
          </p>
        </section>
      </main>

      <section className="mt-auto w-full p-6 pb-12">
        <button
          type="button"
          onClick={() => setMapOpen((open) => !open)}
          className="mx-auto flex min-h-12 w-full max-w-4xl items-center justify-between gap-4 rounded-2xl border border-hairline bg-surface-muted px-4 py-3 text-left text-sm font-bold text-ink-body shadow-sm transition hover:bg-surface-hover md:hidden"
          aria-expanded={mapOpen}
          aria-controls={mapOpen ? 'pet-map-panel' : undefined}
          aria-label={mapOpen ? t('map.collapse') : t('map.explore')}
        >
          <span className="flex min-w-0 items-center gap-3">
            <MapIcon className="h-5 w-5 shrink-0 text-info" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate">{t('map.title')}</span>
              {!mapOpen && (
                <span className="mt-0.5 block truncate text-xs font-medium text-ink-muted">
                  {recentActivityCity
                    ? t('map.recentActivity', {city: recentActivityCity})
                    : t('map.explore')}
                </span>
              )}
            </span>
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 transition-transform ${
              mapOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {mapOpen && (
          <div id="pet-map-panel" ref={mapSectionRef} className="mt-3 md:mt-0">
            <Suspense
              fallback={
                <div className="mx-auto aspect-[16/9] w-full max-w-4xl animate-pulse rounded-2xl border border-hairline bg-surface" />
              }
            >
              <WorldMap
                events={mapEvents}
                locations={mapLocations}
                loadingLocations={loadingMapLocations}
                selectedLocationId={visiblePet?.location?.id}
                onSelectLocation={selectMapLocation}
              />
            </Suspense>
            <p className="mx-auto mt-4 max-w-4xl text-center text-xs leading-5 text-ink-subtle">
              {t('map.footnote')}
            </p>
          </div>
        )}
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
      <ModerationNoticeDialog
        open={moderationNoticeOpen}
        status={ownedPet?.status ?? null}
        headline={moderationNotice.headline}
        detail={moderationNotice.detail}
        onClose={() => setModerationNoticeOpen(false)}
      />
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
