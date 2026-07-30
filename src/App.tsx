import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import confetti from 'canvas-confetti';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {
  Flag,
  Globe2,
  ImagePlus,
  MapPin,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
  PetUploadResponse,
  PublicPetLocation,
  StreamData,
} from '../shared/types';
import type {
  PetImpressionSource,
  ProductMetricSubmission,
} from '../shared/product-analytics';
import Brand from './components/Brand';
import WorldMap from './components/Map';
import PetReportDialog from './components/PetReportDialog';
import PetUploadDialog from './components/PetUploadDialog';
import SiteFooter from './components/SiteFooter';
import type {MapEvent} from './types';

const OWNER_TOKEN_KEY = 'pet-clicker-owner-token';
const VISITOR_ID_KEY = 'pet-clicker-visitor-id';
const PET_SOUND_COOLDOWN_MS = 70;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function browserVisitorId(): string {
  try {
    const stored = localStorage.getItem(VISITOR_ID_KEY);
    if (stored && UUID_PATTERN.test(stored)) {
      return stored;
    }
  } catch {
    // A per-page ID still provides a useful soft limit without browser storage.
  }

  const visitorId = crypto.randomUUID();
  try {
    localStorage.setItem(VISITOR_ID_KEY, visitorId);
  } catch {
    // The in-memory value remains stable for this page.
  }
  return visitorId;
}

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

function recordProductMetric(metric: ProductMetricSubmission): void {
  void fetch('/api/metrics', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(metric),
    keepalive: true,
  }).catch(() => undefined);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStreamData(value: unknown): value is StreamData {
  if (
    !isRecord(value) ||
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

function isPublicPetLocation(value: unknown): value is PublicPetLocation {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.city === 'string' &&
    (value.region === null || typeof value.region === 'string') &&
    typeof value.countryCode === 'string' &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng)
  );
}

function isPetSummary(value: unknown): value is PetSummary {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nickname === 'string' &&
    typeof value.bio === 'string' &&
    typeof value.imageUrl === 'string' &&
    typeof value.petCount === 'number' &&
    (value.location === null || isPublicPetLocation(value.location))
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

function statusCopy(pet: OwnedPet): string {
  switch (pet.status) {
    case 'pending':
      return 'Automated safety review is in progress.';
    case 'review':
      return 'A human reviewer is taking a closer look.';
    case 'rejected':
      return pet.moderationMessage || 'This submission could not be published.';
    case 'expired':
      return 'This pet is no longer public.';
    case 'approved':
      return pet.expiresAt
        ? `Public until ${new Date(pet.expiresAt).toLocaleDateString()}.`
        : 'Published to the community.';
  }
}

export default function App() {
  const [globalClicks, setGlobalClicks] = useState(0);
  const [localAffection, setLocalAffection] = useState(0);
  const [level, setLevel] = useState(1);
  const [mapEvents, setMapEvents] = useState<MapEvent[]>([]);
  const [mapLocations, setMapLocations] = useState<PetMapLocation[]>([]);
  const [loadingMapLocations, setLoadingMapLocations] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<
    Array<{id: string; x: number; y: number; text: string}>
  >([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [config, setConfig] = useState<CommunityConfig | null>(null);
  const [publicPet, setPublicPet] = useState<PetSummary | null>(null);
  const [ownedPet, setOwnedPet] = useState<OwnedPet | null>(null);
  const [ownerToken, setOwnerToken] = useState<string | null>(storedOwnerToken);
  const [visitorId] = useState(browserVisitorId);
  const [ownedImageUrl, setOwnedImageUrl] = useState<string | null>(null);
  const [showOwnedPet, setShowOwnedPet] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reportPet, setReportPet] = useState<PetSummary | null>(null);
  const [communityMessage, setCommunityMessage] = useState<string | null>(null);
  const [loadingPet, setLoadingPet] = useState(false);
  const [publicPetSource, setPublicPetSource] =
    useState<PetImpressionSource>('initial');
  const [publicPetImpressionKey, setPublicPetImpressionKey] = useState('');
  const prefersReducedMotion = useReducedMotion();
  const ownedImageUrlRef = useRef<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastPetSoundAtRef = useRef(0);
  const recordedImpressionRef = useRef('');
  const mapSectionRef = useRef<HTMLElement | null>(null);
  const mapViewedRef = useRef(false);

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
            ? 'No public pet is available near this city right now.'
            : 'No community pets are available yet. Be the first!',
        );
        return;
      }
      const data: unknown = await response.json();
      if (!response.ok || !isRecord(data) || !isPetSummary(data.pet)) {
        throw new Error('A community pet could not be loaded.');
      }
      setPublicPet(data.pet);
      setPublicPetSource(source);
      setPublicPetImpressionKey(crypto.randomUUID());
      setShowOwnedPet(false);
    } catch (error) {
      setCommunityMessage(
        error instanceof Error ? error.message : 'A community pet could not be loaded.',
      );
    } finally {
      setLoadingPet(false);
    }
  }, []);

  useEffect(() => {
    recordProductMetric({event: 'app_loaded'});
  }, []);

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
        throw new Error('Your pet could not be loaded.');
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

  useEffect(() => {
    return () => {
      if (ownedImageUrlRef.current) {
        URL.revokeObjectURL(ownedImageUrlRef.current);
      }
      if (audioContextRef.current) {
        void audioContextRef.current.close();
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

  useEffect(() => {
    if (!ownerToken || !config?.communityEnabled) {
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    const refresh = async () => {
      try {
        await loadOwnedPet(ownerToken);
      } catch (error) {
        if (!disposed) {
          setCommunityMessage(
            error instanceof Error ? error.message : 'Your pet could not be loaded.',
          );
        }
      }
      if (!disposed && (ownedPet?.status === 'pending' || ownedPet?.status === 'review')) {
        timer = window.setTimeout(refresh, 12_000);
      }
    };
    void refresh();
    return () => {
      disposed = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [config?.communityEnabled, loadOwnedPet, ownerToken, ownedPet?.status]);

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

  const triggerSound = useCallback((kind: 'pet' | 'milestone') => {
    if (!soundEnabled) {
      return;
    }

    const now = performance.now();
    if (
      kind === 'pet' &&
      now - lastPetSoundAtRef.current < PET_SOUND_COOLDOWN_MS
    ) {
      return;
    }
    lastPetSoundAtRef.current = now;

    try {
      const context = audioContextRef.current ?? new AudioContext();
      audioContextRef.current = context;

      const play = () => {
        const start = context.currentTime;
        const notes =
          kind === 'milestone'
            ? [
                {frequency: 523.25, offset: 0},
                {frequency: 659.25, offset: 0.07},
                {frequency: 783.99, offset: 0.14},
              ]
            : [
                {
                  frequency: 280 + Math.random() * 70,
                  offset: 0,
                },
              ];

        for (const note of notes) {
          const noteStart = start + note.offset;
          const duration = kind === 'milestone' ? 0.18 : 0.13;
          const oscillator = context.createOscillator();
          const gain = context.createGain();

          oscillator.type = kind === 'milestone' ? 'sine' : 'triangle';
          oscillator.frequency.setValueAtTime(note.frequency, noteStart);
          oscillator.frequency.exponentialRampToValueAtTime(
            note.frequency * (kind === 'milestone' ? 1.04 : 1.35),
            noteStart + duration,
          );
          gain.gain.setValueAtTime(0.0001, noteStart);
          gain.gain.exponentialRampToValueAtTime(
            kind === 'milestone' ? 0.075 : 0.055,
            noteStart + 0.01,
          );
          gain.gain.exponentialRampToValueAtTime(
            0.0001,
            noteStart + duration,
          );

          oscillator.connect(gain).connect(context.destination);
          oscillator.start(noteStart);
          oscillator.stop(noteStart + duration + 0.02);
        }
      };

      if (context.state === 'suspended') {
        void context.resume().then(play).catch(() => undefined);
      } else {
        play();
      }
    } catch (error) {
      console.warn('Audio error', error);
    }
  }, [soundEnabled]);

  const visiblePet = showOwnedPet ? ownedPet : publicPet;
  const visibleImage = showOwnedPet ? ownedImageUrl : publicPet?.imageUrl ?? null;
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
    const affectionGain = Math.floor(Math.random() * 3) + 2;
    triggerSound(
      localAffection + affectionGain >= 100 ? 'milestone' : 'pet',
    );
    const eventId = crypto.randomUUID();
    setFloatingTexts((current) => [
      ...current,
      {
        id: eventId,
        x: event.clientX - 20 + Math.random() * 40,
        y: event.clientY - 40,
        text: '+1',
      },
    ]);
    setLocalAffection((current) => {
      const next = current + affectionGain;
      if (next < 100) {
        return next;
      }
      if (!prefersReducedMotion) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: {y: 0.6},
          colors: ['#ffb7b2', '#ff9a9e', '#fecfef'],
        });
      }
      setLevel((currentLevel) => currentLevel + 1);
      return 0;
    });
    if (clickablePetId) {
      if (showOwnedPet) {
        setOwnedPet((pet) => (pet ? {...pet, petCount: pet.petCount + 1} : pet));
      } else {
        setPublicPet((pet) => (pet ? {...pet, petCount: pet.petCount + 1} : pet));
      }
    }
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
          setCommunityMessage('A short click limit was reached. Try again in 10 seconds.');
          return;
        }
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
        ? 'Your pet was submitted for safety review.'
        : 'Your pet was submitted, but this browser could not save its owner key.',
    );
    if (token) {
      void loadOwnedPet(token).catch(() => {
        setCommunityMessage('Your pet was submitted, but its status could not be refreshed yet.');
      });
    }
  };

  const deleteOwnedPet = async () => {
    if (
      !ownerToken ||
      !window.confirm('Delete your pet, its image, and your anonymous owner key?')
    ) {
      return;
    }
    let response: Response;
    try {
      response = await fetch('/api/my-pet', {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${ownerToken}`},
      });
    } catch {
      setCommunityMessage('Your pet could not be deleted. Please try again.');
      return;
    }
    if (!response.ok && response.status !== 204) {
      setCommunityMessage('Your pet could not be deleted. Please try again.');
      return;
    }
    forgetOwnerToken();
    setOwnerToken(null);
    setOwnedPet(null);
    setOwnedImage(null);
    setShowOwnedPet(false);
    setCommunityMessage('Your pet and owner key were deleted.');
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-slate-950 font-sans text-slate-100 selection:bg-pink-500/30">
      <header className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-5 p-6 md:flex-row">
        <div className="flex items-center gap-4">
          <Brand />
          <span className="rounded-full border border-pink-400/20 bg-pink-500/10 px-3 py-1 text-xs font-bold tracking-wide text-pink-300">
            LEVEL {level}
          </span>
        </div>
        <div className="flex items-center gap-6">
          <button
            onClick={() => setSoundEnabled((enabled) => !enabled)}
            className="rounded-full p-3 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label={soundEnabled ? 'Mute sound' : 'Turn on sound'}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </button>
          <div className="flex flex-col items-end">
            <span className="flex items-center gap-1.5 text-sm font-medium uppercase tracking-wider text-slate-400">
              <Globe2 className="h-4 w-4" /> Global pets
            </span>
            <span className="bg-gradient-to-r from-sky-400 to-indigo-400 bg-clip-text text-3xl font-black text-transparent tabular-nums">
              {globalClicks.toLocaleString()}
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center gap-9 p-6">
        <section className="mx-auto w-full max-w-2xl text-center" aria-labelledby="game-title">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-sky-400">
            Meet a pet from somewhere in the world
          </p>
          <h1 id="game-title" className="text-3xl font-black tracking-tight text-white sm:text-5xl">
            Pet an animal. Make their day.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
            Tap a community pet, grow the shared counter, or publish your own
            companion after a safety review. No account or location is required.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3 text-xs font-semibold text-slate-300">
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5">No sign-up</span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5">Moderated uploads</span>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5">90-day sharing</span>
          </div>
        </section>

        <AnimatePresence>
          {floatingTexts.map((item) => (
            <motion.div
              key={item.id}
              initial={{opacity: 1, y: item.y, x: item.x, scale: 0.5}}
              animate={{opacity: 0, y: item.y - 100, scale: 1.5}}
              exit={{opacity: 0}}
              transition={{duration: 0.8, ease: 'easeOut'}}
              className="pointer-events-none fixed left-0 top-0 z-50 text-2xl font-black text-pink-400 drop-shadow-md"
            >
              {item.text}
            </motion.div>
          ))}
        </AnimatePresence>

        <section className="flex w-full max-w-lg flex-col items-center gap-5" aria-live="polite">
          <div className="group relative">
            <motion.button
              whileHover={{scale: 1.05}}
              whileTap={{scale: 0.9, rotate: -5}}
              onClick={handlePet}
              className="relative z-10 flex h-56 w-56 cursor-pointer select-none items-center justify-center overflow-hidden rounded-full border-4 border-slate-700/50 bg-slate-800/50 text-[160px] leading-none drop-shadow-2xl transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-500 group-hover:border-pink-500/50 sm:h-64 sm:w-64"
              aria-label={visiblePet ? `Pet ${visiblePet.nickname}` : 'Pet the cat'}
            >
              {visibleImage ? (
                <img
                  src={visibleImage}
                  alt={visiblePet ? `${visiblePet.nickname}, a community pet` : 'Pet'}
                  className="h-full w-full object-cover"
                  draggable={false}
                  onLoad={recordVisiblePetImpression}
                />
              ) : (
                <span>🐱</span>
              )}
            </motion.button>
            <div className="absolute inset-0 z-0 rounded-full bg-pink-500/20 blur-[100px] transition-colors duration-500 group-hover:bg-pink-500/30" />
          </div>

          {visiblePet && (
            <div className="w-full rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-center">
              <div className="flex items-center justify-center gap-2">
                <PawPrint className="h-5 w-5 text-pink-400" />
                <h2 className="text-2xl font-black">{visiblePet.nickname}</h2>
              </div>
              {visiblePet.bio && <p className="mt-2 text-sm leading-6 text-slate-300">{visiblePet.bio}</p>}
              {visiblePet.location && (
                <p className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-xs font-bold text-sky-100">
                  <MapPin className="h-3.5 w-3.5" />
                  Near {visiblePet.location.label}
                </p>
              )}
              <p className="mt-3 text-sm font-bold text-pink-300">
                {visiblePet.petCount.toLocaleString()} community pets
              </p>
              {showOwnedPet && ownedPet && (
                <p className="mt-2 text-xs leading-5 text-slate-400">{statusCopy(ownedPet)}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3">
            {config?.communityEnabled && (
              <>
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
                  className="flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-sm font-black text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingPet ? 'animate-spin' : ''}`} />
                  Meet another
                </button>
                <button
                  type="button"
                  onClick={() => {
                    recordProductMetric({event: 'share_dialog_opened'});
                    setUploadOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-full bg-pink-500 px-4 py-2 text-sm font-black text-white transition hover:bg-pink-400"
                >
                  <ImagePlus className="h-4 w-4" />
                  {ownerToken ? 'Replace my pet' : 'Share my pet'}
                </button>
              </>
            )}
            {ownedPet && (
              <button
                type="button"
                onClick={() => setShowOwnedPet((shown) => !shown)}
                className="rounded-full border border-white/10 bg-slate-800 px-4 py-2 text-sm font-bold text-slate-200 hover:bg-slate-700"
              >
                {showOwnedPet ? 'Show community pet' : 'View my pet'}
              </button>
            )}
            {!showOwnedPet && publicPet && (
              <button
                type="button"
                onClick={() => setReportPet(publicPet)}
                className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-slate-400 hover:bg-slate-800 hover:text-amber-300"
              >
                <Flag className="h-4 w-4" /> Report
              </button>
            )}
            {showOwnedPet && ownerToken && (
              <button
                type="button"
                onClick={() => void deleteOwnedPet()}
                className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            )}
          </div>

          <div className="flex max-w-md items-start gap-2 text-center text-xs leading-5 text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            Shared photos are stripped of metadata, re-encoded, moderated, and
            removed after 90 days. Your anonymous owner key stays in this browser.
          </div>
          <p className="min-h-5 text-center text-sm font-semibold text-slate-300" role="status">
            {communityMessage}
          </p>
        </section>

        <div className="z-10 flex w-full max-w-md flex-col gap-2">
          <div className="flex items-end justify-between text-sm font-semibold">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Sparkles className="h-4 w-4 text-pink-400" /> Affection
            </span>
            <span className="text-pink-400">{localAffection}%</span>
          </div>
          <div className="h-4 w-full overflow-hidden rounded-full border border-white/5 bg-slate-800 p-0.5 shadow-inner">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-400"
              initial={{width: 0}}
              animate={{width: `${localAffection}%`}}
              transition={{type: 'spring', bounce: 0, duration: 0.5}}
            />
          </div>
        </div>
      </main>

      <section ref={mapSectionRef} className="mt-auto w-full p-6 pb-12">
        <WorldMap
          events={mapEvents}
          locations={mapLocations}
          loadingLocations={loadingMapLocations}
          selectedLocationId={visiblePet?.location?.id}
          onSelectLocation={(location) => {
            setCommunityMessage(`Finding a pet near ${location.label}…`);
            void loadRandomPet(undefined, location.id, 'map_location');
          }}
        />
        <p className="mx-auto mt-4 max-w-4xl text-center text-xs leading-5 text-slate-500">
          Pet markers use optional, city-level locations. Live pulses show
          affection for a located pet or use a randomized visual position;
          visitors are never located when they click.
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
      <SiteFooter />
    </div>
  );
}
