import {
  Fragment,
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
  ArrowLeft,
  ChevronDown,
  ExternalLink,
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
  CommunityConfig,
  OwnedPet,
  PetMapLocation,
  PetSummary,
  PetUploadResponse,
} from '../shared/types';
import {
  campaignSourceFromSearch,
  type PetImpressionSource,
} from '../shared/product-analytics';
import AffectionCounter from './components/AffectionCounter';
import ComboCelebration from './components/ComboCelebration';
import GlobalMilestone from './components/GlobalMilestone';
import Brand from './components/Brand';
import PostcardScene from './components/PostcardScene';
import GameProgress from './components/GameProgress';
import ModerationBell from './components/ModerationBell';
import ComboSparks from './components/ComboSparks';
import PresenceIndicator from './components/PresenceIndicator';
import SettingsMenu from './components/SettingsMenu';
import PetShareButton from './components/PetShareButton';
import SiteFooter from './components/SiteFooter';
import useGameProgress from './hooks/useGameProgress';
import useFactCards from './hooks/useFactCards';
import useFloatingFeedback from './hooks/useFloatingFeedback';
import useLiveStream from './hooks/useLiveStream';
import useMapLocations from './hooks/useMapLocations';
import useOwnedPet from './hooks/useOwnedPet';
import useStreak from './hooks/useStreak';
import useComboStreak from './hooks/useComboStreak';
import usePetSound from './hooks/usePetSound';
import usePetTrick from './hooks/usePetTrick';
import useStoredSound from './hooks/useStoredSound';
import {isPetSummary, isRecord} from './lib/pet-guards';
import {fireLevelUpConfetti} from './lib/confetti';
import {
  FACT_CARD_CATALOG,
  type FactCardId,
} from './lib/fact-card-catalog';
import {recordProductMetric} from './lib/product-metrics';
import {petPageHref} from './lib/pet-links';
import {
  popPetHistory,
  pushPetHistory,
  readPetHistory,
  writePetHistory,
} from './lib/pet-history';
import {pickFeedbackTextKey} from './lib/pet-tricks';
import {useI18n} from './lib/i18n';
import {
  communityMessageText,
  keyMessage,
  statusCopy,
  type CommunityMessage,
} from './lib/pet-copy';
import {isClickResponse} from './lib/stream-guards';
import {petFeedbackOrigin} from './lib/pet-feedback';
import {browserVisitorId} from './lib/visitor';
import type {MapEvent} from './types';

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
const PetUploadDialog = lazy(() => import('./components/PetUploadDialog'));
const PetReportDialog = lazy(() => import('./components/PetReportDialog'));
const ModerationNoticeDialog = lazy(
  () => import('./components/ModerationNoticeDialog'),
);
const ConfirmDialog = lazy(() => import('./components/ConfirmDialog'));
const StreakDetailsDialog = lazy(
  () => import('./components/StreakDetailsDialog'),
);
const OwnerKeyDialog = lazy(() => import('./components/OwnerKeyDialog'));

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

export default function App() {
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
  const {trick, rollTrick} = usePetTrick();
  const {registerClick, milestone: comboMilestone} = useComboStreak();
  const {t, formatNumber, formatDate, locale} = useI18n();
  const [config, setConfig] = useState<CommunityConfig | null>(null);
  const [publicPet, setPublicPet] = useState<PetSummary | null>(null);
  const publicPetRef = useRef<PetSummary | null>(null);
  publicPetRef.current = publicPet;
  const [petHistory, setPetHistory] = useState<PetSummary[]>(readPetHistory);
  const [visitorId] = useState(browserVisitorId);
  const [placeholderAvatar] = useState(pickPlaceholderAvatar);
  const [showOwnedPet, setShowOwnedPet] = useState(false);
  const [moderationNoticeOpen, setModerationNoticeOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [ownerKeyOpen, setOwnerKeyOpen] = useState(false);
  const [streakDetailsOpen, setStreakDetailsOpen] = useState(false);
  const [tapPulse, setTapPulse] = useState(0);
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

  const {
    ownerToken,
    ownedPet,
    setOwnedPet,
    ownedImageUrl,
    unreadModeration,
    moderationNotice,
    loadOwnedPet,
    saveToken: saveOwnerToken,
    markModerationSeen,
    deletePet: requestPetDeletion,
    onPetPublished,
  } = useOwnedPet(config, () =>
    setCommunityMessage(keyMessage('game.ownerLoadFailed')),
  );
  const {globalClicks, presence, mapEvents, streamStatus, recordClicks, addMapEvent} =
    useLiveStream({onPetPublished});
  const {
    locations: mapLocations,
    loading: loadingMapLocations,
    failed: mapLocationsFailed,
  } = useMapLocations(config?.petLocationsEnabled ?? false);
  const {items: floatingTexts, add: addFloatingFeedback} =
    useFloatingFeedback();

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
      const previous = publicPetRef.current;
      if (previous && previous.id !== data.pet.id) {
        setPetHistory((current) => pushPetHistory(current, previous));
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
    writePetHistory(petHistory);
  }, [petHistory]);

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

  // The outcome goes in a modal rather than the status line at the foot of the
  // section: the bell is in the header, and that line renders about a thousand
  // pixels further down, so setting it left the click with nothing to show for
  // itself. Switching the stage to the owner's pet still happens, so dismissing
  // the modal lands on the pet the news is about.
  const openModerationNotice = () => {
    setShowOwnedPet(true);
    setModerationNoticeOpen(true);
    markModerationSeen();
  };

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
    const petTrick = visibleImage ? null : rollTrick();
    const comboHit = registerClick();
    triggerSound(advancement.leveledUp ? 'milestone' : 'pet');
    // `streakDisplayCount` from the render closure is correct for every click
    // after the first of a visit; only the very first click needs the
    // synchronous return value, since that's the one click where today's
    // reconciliation hasn't made it into a render yet.
    let currentStreakDays = streakDisplayCount;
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
    setTapPulse((count) => count + 1);
    const feedbackText = showsLevelUpBubble
      ? t('game.levelUp', {level: advancement.progress.level})
      : t(pickFeedbackTextKey(petTrick));
    addFloatingFeedback({
      id: eventId,
      x: origin.x - 20 + Math.random() * 40,
      y: origin.y - 40,
      rippleX: origin.x,
      rippleY: origin.y,
      text: feedbackText,
      ...(comboHit ? {variant: 'combo' as const} : {}),
    });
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
    addMapEvent(mapEvent);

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
        recordClicks(data.globalClicks);
        if (typeof data.petClicks === 'number' && clickablePetId) {
          if (showOwnedPet) {
            setOwnedPet((pet) =>
              pet?.id === clickablePetId
                ? {...pet, petCount: Math.max(pet.petCount, data.petClicks!)}
                : pet,
            );
          } else {
            setPublicPet((pet) =>
              pet?.id === clickablePetId
                ? {...pet, petCount: Math.max(pet.petCount, data.petClicks!)}
                : pet,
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
    const ownerKeySaved = response.ownerToken
      ? saveOwnerToken(response.ownerToken)
      : true;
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

  const showPreviousPet = () => {
    const {pet: previous, rest} = popPetHistory(petHistory);
    if (!previous) return;
    setPetHistory(rest);
    setPublicPet(previous);
    setPublicPetSource('initial');
    setPublicPetImpressionKey(crypto.randomUUID());
    setShowOwnedPet(false);
    setCommunityMessage(null);
  };

  const handleOwnerKeyRestored = (token: string, pet: OwnedPet): boolean => {
    const saved = saveOwnerToken(token);
    setOwnedPet(pet);
    setShowOwnedPet(true);
    void loadOwnedPet(token).catch(() => {
      setCommunityMessage(keyMessage('game.statusRefreshFailed'));
    });
    return saved;
  };

  const deleteOwnedPet = async () => {
    if (!ownerToken) {
      return;
    }
    setDeletingPet(true);
    const deleted = await requestPetDeletion();
    setDeletingPet(false);
    if (!deleted) {
      setCommunityMessage(keyMessage('game.deleteFailed'));
      return;
    }
    setShowOwnedPet(false);
    setDeleteConfirmOpen(false);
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

  const tapPulseKey =
    tapPulse > 0 ? (tapPulse % 2 === 0 ? 'a' : 'b') : undefined;
  const comboHot = floatingTexts.some((item) => item.variant === 'combo');

  return (
    <div className="canvas-atmosphere flex min-h-screen flex-col overflow-x-hidden font-sans text-ink-strong selection:bg-pink-500/30">
      {/* Backdrop blur creates a stacking context. Keep the entire header above
          the postcard main (z-10), so its settings popover remains interactive. */}
      <header className="relative z-20 border-b border-hairline/80 bg-canvas-veil/80 px-4 py-4 backdrop-blur-sm sm:px-6">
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
              onOpenOwnerKey={
                config?.communityEnabled
                  ? () => setOwnerKeyOpen(true)
                  : undefined
              }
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

      <main className="relative z-10 flex flex-1 flex-col items-center gap-3 px-4 py-6 sm:py-8">
        <section className="w-full max-w-4xl text-center" aria-labelledby="game-title">
          <p className="mb-2 text-balance text-xs font-bold uppercase tracking-[0.08em] sm:tracking-[0.15em] text-info">
            {t('game.eyebrow')}
          </p>
          <h1 id="game-title" className="postcard-title">
            {visiblePet?.nickname || t('game.title')}
          </h1>
        </section>

        {floatingTexts.map((item) => (
          <Fragment key={item.id}>
            {item.rippleX !== undefined && item.rippleY !== undefined && (
              <span
                className="pet-tap-ripple"
                data-variant={item.variant}
                style={{
                  '--ripple-x': `${item.rippleX}px`,
                  '--ripple-y': `${item.rippleY}px`,
                } as CSSProperties}
                aria-hidden="true"
              />
            )}
            <div
              className="pet-feedback"
              data-variant={item.variant}
              style={{
                '--feedback-x': `${item.x}px`,
                '--feedback-y': `${item.y}px`,
              } as CSSProperties}
              aria-hidden="true"
            >
              {item.text}
              {item.variant === 'combo' && <ComboSparks />}
            </div>
          </Fragment>
        ))}

        <section className="flex w-full max-w-xl flex-col items-center gap-5">
          <div
            className="postcard-stage"
            data-photo={visibleImage ? 'true' : undefined}
            data-pulse={tapPulseKey}
            data-combo={comboHot ? 'true' : undefined}
          >
            <PostcardScene />
            {visibleImage && (
              <img className="postcard-seal" src="/motifs/badge-paw.webp" alt="" />
            )}
            <button
              type="button"
              onClick={handlePet}
              data-trick={visibleImage ? undefined : trick ?? undefined}
              className="pet-button relative z-10 flex cursor-pointer select-none items-center justify-center overflow-hidden rounded-full focus-visible:ring-4 focus-visible:ring-focus"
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
                      className="absolute inset-0 animate-pulse bg-surface-sunken"
                      aria-hidden="true"
                    />
                  )}
                  <img
                    key={visibleImage}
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
                  className="mascot h-full w-full object-contain"
                  draggable={false}
                  decoding="async"
                />
              )}
            </button>
          </div>
          <p className="pet-hint">
            <PawPrint className="size-4" aria-hidden="true" />
            {t('game.tapHint')}
          </p>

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
            <div className="postcard-note w-full text-center">
              {visiblePet.bio && (
                <p className="mt-1.5 break-words text-sm leading-6 text-ink-body">
                  {visiblePet.bio}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                {visiblePet.location && (
                  <p className="postmark-badge">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t('game.near', {location: visiblePet.location.label})}
                  </p>
                )}
                <p
                  className="pet-count-bump inline-flex items-center gap-1.5 text-sm font-bold tabular-nums text-accent-ink"
                  data-pulse={tapPulseKey}
                >
                  <PawPrint className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t('game.timesPetted', {count: formatNumber(visiblePet.petCount)})}
                </p>
              </div>
              {showOwnedPet && ownedPet && (
                <p className="mt-2.5 text-xs leading-5 text-ink-muted">
                  {statusCopy(ownedPet, t, formatDate)}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {petHistory.length > 0 && (
              <button
                type="button"
                onClick={showPreviousPet}
                className="button-secondary"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('game.previousPet')}
              </button>
            )}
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

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {visiblePet && clickablePetId && (
              <PetShareButton
                pet={visiblePet}
                source="home"
                className="button-secondary"
              />
            )}
            {ownedPet && (
              <button
                type="button"
                onClick={() => setShowOwnedPet((shown) => !shown)}
                className="action-link"
              >
                {showOwnedPet ? t('game.showCommunity') : t('game.viewMine')}
              </button>
            )}
            {clickablePetId && (
              <a href={petPageHref(clickablePetId)} className="action-link">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {t('game.openPetPage')}
              </a>
            )}
            {!showOwnedPet && publicPet && (
              <button
                type="button"
                onClick={() => setReportPet(publicPet)}
                className="action-link hover:text-warn"
              >
                <Flag className="h-4 w-4" /> {t('game.report')}
              </button>
            )}
            {showOwnedPet && ownerToken && (
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="action-link hover:border-danger hover:text-danger"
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
          <GlobalMilestone count={globalClicks} />
          <div className="flex max-w-lg items-start gap-2 text-left text-xs leading-5 text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>
              {t('game.noAccount')} {t('game.trust')} {t('game.ownerKey')}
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
                locationsFailed={mapLocationsFailed}
                streamStatus={streamStatus}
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
            <Suspense fallback={null}>
              <PetUploadDialog
                open
                ownerToken={ownerToken}
                siteKey={config.turnstileSiteKey}
                locationsEnabled={config.petLocationsEnabled}
                initialLocation={ownedPet?.location ?? null}
                onClose={() => setUploadOpen(false)}
                onUploaded={handleUploaded}
              />
            </Suspense>
          )}
          {reportPet && (
            <Suspense fallback={null}>
              <PetReportDialog
                pet={reportPet}
                siteKey={config.turnstileSiteKey}
                onClose={() => setReportPet(null)}
              />
            </Suspense>
          )}
        </>
      )}
      {moderationNoticeOpen && (
        <Suspense fallback={null}>
          <ModerationNoticeDialog
            open
            status={ownedPet?.status ?? null}
            pet={ownedPet?.status === 'approved' ? ownedPet : null}
            headline={moderationNotice.headline}
            detail={moderationNotice.detail}
            onClose={() => setModerationNoticeOpen(false)}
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
      {deleteConfirmOpen && (
        <Suspense fallback={null}>
          <ConfirmDialog
            open
            title={t('game.deleteConfirmTitle')}
            body={t('game.deleteConfirmBody')}
            confirmLabel={t('game.deleteConfirmAction')}
            onClose={() => setDeleteConfirmOpen(false)}
            onConfirm={() => void deleteOwnedPet()}
            busy={deletingPet}
            danger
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
      {ownerKeyOpen && config?.communityEnabled && (
        <Suspense fallback={null}>
          <OwnerKeyDialog
            open
            ownerToken={ownerToken}
            onClose={() => setOwnerKeyOpen(false)}
            onRestored={handleOwnerKeyRestored}
          />
        </Suspense>
      )}
      <SiteFooter />
    </div>
  );
}
