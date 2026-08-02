import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ImagePlus,
  LoaderCircle,
  LocateFixed,
  MapPin,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  LocationResolveResponse,
  PetUploadResponse,
  PublicPetLocation,
} from '../../shared/types';
import {coarsenCoordinates} from '../../shared/location';
import {
  publishFailureOutcomeForStatus,
  type PublishFormFailureOutcome,
} from '../../shared/product-analytics';
import {useI18n} from '../lib/i18n';
import {recordProductMetric} from '../lib/product-metrics';
import {
  CENTERED_CROP,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampCropZoom,
  cropAxisRanges,
  rotateCropPosition,
  type CropPosition,
} from '../lib/pet-image-crop';
import {UPLOADABLE_IMAGE_TYPES} from '../lib/pet-image-format';
import {
  createCroppedPetFile,
  decodePetImage,
  rotatePetImage,
  type DecodedPetImage,
} from '../lib/pet-image';
import AppDialog from './AppDialog';
import PetImageCropPreview from './PetImageCropPreview';
import TurnstileWidget from './TurnstileWidget';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ZOOM_BUTTON_STEP = 0.25;
const MOBILE_UPLOAD_QUERY = '(max-width: 767px)';

type MobileStep = 'photo' | 'details';
type UploadField =
  | 'photo'
  | 'nickname'
  | 'consent'
  | 'location'
  | 'verification';

function useMobileUploadLayout(): boolean {
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia(MOBILE_UPLOAD_QUERY).matches,
  );

  useEffect(() => {
    const query = window.matchMedia(MOBILE_UPLOAD_QUERY);
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return mobile;
}

/** Carries an already localized message; anything else gets a generic one. */
class UploadFailure extends Error {}

function isPetUploadResponse(value: unknown): value is PetUploadResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.pet === 'object' &&
    candidate.pet !== null &&
    typeof (candidate.pet as Record<string, unknown>).id === 'string'
  );
}

function isLocationResolveResponse(
  value: unknown,
): value is LocationResolveResponse {
  if (typeof value !== 'object' || value === null) return false;
  const location = (value as Record<string, unknown>).location;
  if (typeof location !== 'object' || location === null) return false;
  const candidate = location as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.label === 'string' &&
    typeof candidate.city === 'string' &&
    (candidate.region === null || typeof candidate.region === 'string') &&
    typeof candidate.countryCode === 'string' &&
    typeof candidate.lat === 'number' &&
    typeof candidate.lng === 'number'
  );
}

interface PetUploadDialogProps {
  open: boolean;
  ownerToken: string | null;
  siteKey: string;
  locationsEnabled: boolean;
  initialLocation: PublicPetLocation | null;
  onClose: () => void;
  onUploaded: (response: PetUploadResponse) => void;
}

export default function PetUploadDialog({
  open,
  ownerToken,
  siteKey,
  locationsEnabled,
  initialLocation,
  onClose,
  onUploaded,
}: PetUploadDialogProps) {
  const {t} = useI18n();
  const mobileLayout = useMobileUploadLayout();
  const [mobileStep, setMobileStep] = useState<MobileStep>('photo');
  const [decodedImage, setDecodedImage] = useState<DecodedPetImage | null>(null);
  const decodedImageRef = useRef<DecodedPetImage | null>(null);
  const [cropPosition, setCropPosition] =
    useState<CropPosition>(CENTERED_CROP);
  const [cropZoom, setCropZoom] = useState(MIN_CROP_ZOOM);
  // Quarter turns clockwise away from the photo as it was uploaded, so "Reset
  // photo" knows how far to turn it back.
  const [rotationQuarters, setRotationQuarters] = useState(0);
  const [imageLoading, setImageLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [consent, setConsent] = useState(false);
  const [location, setLocation] = useState<PublicPetLocation | null>(
    locationsEnabled ? initialLocation : null,
  );
  const [locationConsent, setLocationConsent] = useState(
    locationsEnabled && initialLocation !== null,
  );
  const [locationExpanded, setLocationExpanded] = useState(
    locationsEnabled && initialLocation !== null,
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [preparingSubmission, setPreparingSubmission] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<UploadField, string>>
  >({});
  const formStartedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLButtonElement>(null);
  const cropPanelRef = useRef<HTMLDivElement>(null);
  const mobileStepHeadingRef = useRef<HTMLParagraphElement>(null);
  const nicknameRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const locationConsentRef = useRef<HTMLInputElement>(null);
  const verificationRef = useRef<HTMLDivElement>(null);
  const dragDepthRef = useRef(0);
  const pendingFocusRef = useRef<'preview' | 'dropzone' | null>(null);
  const imageSelectionRef = useRef(0);
  const cropHintId = useId();
  const zoomId = useId();

  const markFormStarted = () => {
    if (formStartedRef.current) return;
    formStartedRef.current = true;
    recordProductMetric({event: 'publish_form_started'});
  };

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
    if (token) {
      setError(null);
      setFieldErrors((current) => ({...current, verification: undefined}));
    }
  }, []);

  const replaceDecodedImage = useCallback((next: DecodedPetImage | null) => {
    if (decodedImageRef.current !== next) {
      decodedImageRef.current?.dispose();
    }
    decodedImageRef.current = next;
    setDecodedImage(next);
  }, []);

  // Swapping the dropzone button for the crop panel (or back) unmounts whatever
  // the keyboard user was on, which drops focus to the document. The request is
  // held until its target has actually mounted, then honoured only if nothing
  // else took focus meanwhile, so a user who tabbed ahead during a slow decode
  // keeps their place.
  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    const node = (target === 'preview' ? cropPanelRef : dropzoneRef).current;
    if (!node) return;
    pendingFocusRef.current = null;
    const active = document.activeElement;
    const heldElsewhere =
      active !== null &&
      active.isConnected &&
      active !== document.body &&
      active !== document.documentElement &&
      active !== fileInputRef.current &&
      !(active instanceof HTMLDialogElement);
    if (heldElsewhere) return;
    node.focus();
  });

  useEffect(
    () => () => {
      imageSelectionRef.current += 1;
      decodedImageRef.current?.dispose();
      decodedImageRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!open) {
      imageSelectionRef.current += 1;
      pendingFocusRef.current = null;
      replaceDecodedImage(null);
      setCropPosition(CENTERED_CROP);
      setCropZoom(MIN_CROP_ZOOM);
      setRotationQuarters(0);
      setImageLoading(false);
      setDragActive(false);
      dragDepthRef.current = 0;
      setMobileStep('photo');
      setNickname('');
      setBio('');
      setConsent(false);
      setLocation(locationsEnabled ? initialLocation : null);
      setLocationConsent(locationsEnabled && initialLocation !== null);
      setLocationExpanded(locationsEnabled && initialLocation !== null);
      setLocating(false);
      setLocationError(null);
      setTurnstileToken(null);
      setError(null);
      setSubmitting(false);
      setPreparingSubmission(false);
      setFieldErrors({});
      formStartedRef.current = false;
    }
  }, [initialLocation, locationsEnabled, open, replaceDecodedImage]);

  if (!open) {
    return null;
  }

  const focusStepHeading = () => {
    window.requestAnimationFrame(() => mobileStepHeadingRef.current?.focus());
  };

  const focusUploadField = (field: UploadField) => {
    if (mobileLayout) {
      setMobileStep(field === 'photo' ? 'photo' : 'details');
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const target =
          field === 'photo'
            ? decodedImageRef.current
              ? cropPanelRef.current
              : dropzoneRef.current
            : field === 'nickname'
              ? nicknameRef.current
              : field === 'location'
                ? locationConsentRef.current
                : field === 'consent'
                  ? consentRef.current
                  : verificationRef.current;
        target?.focus();
        target?.scrollIntoView({block: 'center'});
      });
    });
  };

  const continueToDetails = () => {
    markFormStarted();
    if (!decodedImage) {
      setFieldErrors((current) => ({
        ...current,
        photo: t('upload.error.photo'),
      }));
      focusUploadField('photo');
      return;
    }
    setMobileStep('details');
    focusStepHeading();
  };

  const selectImage = async (file: File | undefined) => {
    setError(null);
    markFormStarted();
    if (!file) {
      // The picker was dismissed, so the staged photo is still the right one.
      return;
    }

    // Bumped before validation so a rejected replacement also cancels a decode
    // that is still running for the photo it replaces.
    const selection = imageSelectionRef.current + 1;
    imageSelectionRef.current = selection;

    if (!UPLOADABLE_IMAGE_TYPES.has(file.type) || file.size > MAX_IMAGE_BYTES) {
      pendingFocusRef.current = decodedImageRef.current ? 'preview' : 'dropzone';
      setImageLoading(false);
      setFieldErrors((current) => ({
        ...current,
        photo: t('upload.error.photo'),
      }));
      return;
    }

    setImageLoading(true);
    setFieldErrors((current) => ({...current, photo: undefined}));
    let nextDecoded: DecodedPetImage | null = null;
    try {
      nextDecoded = await decodePetImage(file);
      if (imageSelectionRef.current !== selection) {
        nextDecoded.dispose();
        return;
      }
      pendingFocusRef.current = 'preview';
      replaceDecodedImage(nextDecoded);
      setCropPosition(CENTERED_CROP);
      setCropZoom(MIN_CROP_ZOOM);
      setRotationQuarters(0);
      setFieldErrors((current) => ({...current, photo: undefined}));
    } catch {
      if (imageSelectionRef.current === selection) {
        pendingFocusRef.current = decodedImageRef.current ? 'preview' : 'dropzone';
        setFieldErrors((current) => ({
          ...current,
          photo: t('upload.error.processing'),
        }));
      }
    } finally {
      if (imageSelectionRef.current === selection) {
        setImageLoading(false);
      }
    }
  };

  const rejectMultiplePhotos = () => {
    setFieldErrors((current) => ({
      ...current,
      photo: t('upload.error.singlePhoto'),
    }));
    pendingFocusRef.current = decodedImageRef.current ? 'preview' : 'dropzone';
  };

  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    markFormStarted();
    const files = [...event.dataTransfer.files];
    if (files.length > 1) {
      rejectMultiplePhotos();
      return;
    }
    void selectImage(files[0]);
  };

  // A slider step of 0.05 is far too small to be worth a click, so the buttons
  // move in a step the eye can actually see. Rounded to keep the percentage
  // readout and `data-crop-zoom` free of binary float dust.
  const stepZoom = (direction: 1 | -1) => {
    setCropZoom((current) =>
      clampCropZoom(
        Math.round((current + direction * ZOOM_BUTTON_STEP) * 100) / 100,
      ),
    );
  };

  // Swaps the staged photo for a turned copy; `replaceDecodedImage` disposes the
  // old one, and only once the new one exists, so a failed turn is a no-op.
  const turnStagedImage = (quarterTurns: number) => {
    const image = decodedImageRef.current;
    if (!image) return;
    try {
      replaceDecodedImage(rotatePetImage(image, quarterTurns));
      setCropPosition((current) => rotateCropPosition(current, quarterTurns));
      setRotationQuarters((current) => (current + quarterTurns) % 4);
    } catch {
      setFieldErrors((current) => ({
        ...current,
        photo: t('upload.error.processing'),
      }));
    }
  };

  const resolvePosition = async (position: GeolocationPosition) => {
    if (position.coords.accuracy > 50_000) {
      setLocationError(t('upload.error.locationUnavailable'));
      setLocating(false);
      return;
    }
    const coarse = coarsenCoordinates(
      position.coords.latitude,
      position.coords.longitude,
    );
    if (!coarse) {
      setLocationError(t('upload.error.locationUnavailable'));
      setLocating(false);
      return;
    }

    try {
      const response = await fetch('/api/locations/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(coarse),
      });
      const data: unknown = await response.json();
      if (!response.ok || !isLocationResolveResponse(data)) {
        const message =
          typeof data === 'object' &&
          data !== null &&
          typeof (data as Record<string, unknown>).error === 'string'
            ? String((data as Record<string, unknown>).error)
            : t('upload.error.locationUnavailable');
        throw new Error(message);
      }
      setLocation(data.location);
      setLocationConsent(false);
      setLocationError(null);
    } catch (locationFailure) {
      setLocationError(
        locationFailure instanceof Error
          ? locationFailure.message
          : t('upload.error.locationUnavailable'),
      );
    } finally {
      setLocating(false);
    }
  };

  const locate = () => {
    markFormStarted();
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError(
        t('upload.error.locationUnavailable'),
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => void resolvePosition(position),
      (geolocationError) => {
        setLocationError(t('upload.error.locationUnavailable'));
        setLocating(false);
      },
      {
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 5 * 60_000,
      },
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (imageLoading || submitting) return;
    recordProductMetric({event: 'publish_form_submit_attempted'});
    setError(null);
    const nextErrors = {
      ...(!decodedImage ? {photo: t('upload.error.photo')} : {}),
      ...(!nickname.trim() ? {nickname: t('upload.error.nickname')} : {}),
      ...(!consent ? {consent: t('upload.error.consent')} : {}),
      ...(!turnstileToken
        ? {verification: t('upload.error.verification')}
        : {}),
      ...(location !== null && !locationConsent
        ? {location: t('upload.error.locationConsent')}
        : {}),
    };
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(t('upload.formErrors'));
      const firstInvalid = (
        ['photo', 'nickname', 'location', 'consent', 'verification'] as const
      ).find((field) => Boolean(nextErrors[field]));
      if (firstInvalid === 'location') setLocationExpanded(true);
      if (firstInvalid) focusUploadField(firstInvalid);
      recordProductMetric({
        event: 'publish_form_failed',
        outcome: 'validation',
      });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    setPreparingSubmission(true);
    let failureOutcome: PublishFormFailureOutcome = 'network';
    let imagePrepared = false;
    try {
      const croppedImage = await createCroppedPetFile(
        decodedImage,
        cropPosition,
        cropZoom,
      );
      imagePrepared = true;
      setPreparingSubmission(false);

      const form = new FormData();
      form.set('image', croppedImage);
      form.set('nickname', nickname);
      form.set('bio', bio);
      form.set('publishConsent', 'true');
      form.set('turnstileToken', turnstileToken);
      if (location) {
        form.set('locationId', location.id);
        form.set('locationConsent', 'true');
      }

      const response = await fetch('/api/pets', {
        method: 'POST',
        headers: ownerToken
          ? {Authorization: `Bearer ${ownerToken}`}
          : undefined,
        body: form,
      });
      // Classified before the body is read: a 403 or 429 whose body is not JSON
      // must not be recorded as a network failure.
      failureOutcome = publishFailureOutcomeForStatus(response.status);
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !isPetUploadResponse(data)) {
        throw new UploadFailure(
          response.status === 429
            ? t('upload.error.rateLimited')
            : response.status === 403
              ? t('upload.error.verification')
              : t('upload.error.generic'),
        );
      }
      onUploaded(data);
      onClose();
    } catch (submissionError) {
      setError(
        !imagePrepared
          ? t('upload.error.processing')
          : submissionError instanceof UploadFailure
            ? submissionError.message
            : t('upload.error.generic'),
      );
      recordProductMetric({
        event: 'publish_form_failed',
        outcome: imagePrepared ? failureOutcome : 'image_processing',
      });
      if (!imagePrepared) {
        setFieldErrors((current) => ({
          ...current,
          photo: t('upload.error.processing'),
        }));
      } else {
        setTurnstileToken(null);
        setTurnstileReset((current) => current + 1);
      }
    } finally {
      setPreparingSubmission(false);
      setSubmitting(false);
    }
  };

  const cropAxes = decodedImage
    ? cropAxisRanges(decodedImage.width, decodedImage.height, cropZoom)
    : {horizontal: false, vertical: false};

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('upload.title')}
      dismissible={!submitting}
      className="max-w-lg md:max-w-4xl"
    >
      <section className="dialog-panel dialog-panel-flush">
        <div className="flex items-start justify-between gap-4 p-6 pb-0">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-icon">
              {t('upload.eyebrow')}
            </p>
            <h2
              className="mt-2 text-2xl font-black"
              tabIndex={-1}
              data-dialog-autofocus
            >
              {t('upload.title')}
            </h2>
            {mobileLayout && (
              <p
                ref={mobileStepHeadingRef}
                tabIndex={-1}
                className="mt-2 text-sm font-bold text-accent-ink outline-none md:hidden"
              >
                {mobileStep === 'photo'
                  ? t('upload.stepPhoto')
                  : t('upload.stepDetails')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="icon-control"
            aria-label={t('upload.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <p role="alert" className="mx-6 mt-4 text-sm font-semibold text-danger">
            {error}
          </p>
        )}

        <form className="mt-6 px-6 pb-6" onSubmit={submit} noValidate>
          {/* The photo takes 3 of 5 columns against the text fields' 2. Below
              `md` there is no room for the crop circle beside an input. */}
          <div className="grid gap-5 md:grid-cols-5">
            <div
              className={`${mobileStep === 'photo' ? 'flex' : 'hidden'} flex-col md:col-span-3 md:flex`}
            >
              <p className="mb-2 block text-sm font-bold text-ink-body">
                {t('upload.photo')}
              </p>
              {decodedImage ? (
                <div
                  ref={cropPanelRef}
                  role="group"
                  aria-label={t('upload.actualPreview')}
                  aria-describedby={`${cropHintId}${fieldErrors.photo ? ' pet-photo-error' : ''}`}
                  aria-invalid={Boolean(fieldErrors.photo)}
                  aria-busy={imageLoading}
                  onDragEnter={handleDragEnter}
                  onDragLeave={handleDragLeave}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  tabIndex={-1}
                  data-crop-x={cropPosition.xPercent}
                  data-crop-y={cropPosition.yPercent}
                  data-crop-zoom={cropZoom}
                  data-rotation={rotationQuarters}
                  className={`relative rounded-2xl border bg-surface-sunken p-4 focus:outline-none focus:ring-4 focus:ring-focus ${dragActive ? 'border-accent-icon ring-4 ring-focus' : 'border-accent-line'}`}
                >
                  <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-accent-ink">
                    {t('upload.actualPreview')}
                  </p>
                  <div className="mt-4 flex justify-center">
                    <PetImageCropPreview
                      image={decodedImage}
                      position={cropPosition}
                      zoom={cropZoom}
                      onPositionChange={setCropPosition}
                      onZoomChange={setCropZoom}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => turnStagedImage(3)}
                      disabled={submitting || imageLoading}
                      className="icon-control"
                      aria-label={t('upload.rotateLeft')}
                    >
                      <RotateCcw className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => turnStagedImage(1)}
                      disabled={submitting || imageLoading}
                      className="icon-control"
                      aria-label={t('upload.rotateRight')}
                    >
                      <RotateCw className="h-5 w-5" />
                    </button>
                  </div>
                  <p
                    id={cropHintId}
                    className="mx-auto mt-3 max-w-sm text-center text-xs leading-5 text-ink-muted"
                  >
                    {t('upload.cropHelp')}
                  </p>
                  {/* A plain `div`, not a `label`: the zoom buttons are
                      interactive content, which a label may not wrap without
                      also firing at the slider it labels. */}
                  <div className="mx-auto mt-3 max-w-sm md:max-w-md">
                    <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
                      <label htmlFor={zoomId}>{t('upload.zoom')}</label>
                      <span className="tabular-nums text-accent-ink">
                        {Math.round(cropZoom * 100)}%
                      </span>
                    </span>
                    <span className="mt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => stepZoom(-1)}
                        disabled={submitting || cropZoom <= MIN_CROP_ZOOM}
                        className="icon-control shrink-0"
                        aria-label={t('upload.zoomOut')}
                      >
                        <ZoomOut className="h-4 w-4" />
                      </button>
                      <input
                        id={zoomId}
                        type="range"
                        min={MIN_CROP_ZOOM}
                        max={MAX_CROP_ZOOM}
                        step={0.05}
                        value={cropZoom}
                        onChange={(event) =>
                          setCropZoom(Number(event.target.value))
                        }
                        disabled={submitting}
                        className="h-11 min-w-0 flex-1 cursor-pointer accent-pink-500"
                      />
                      <button
                        type="button"
                        onClick={() => stepZoom(1)}
                        disabled={submitting || cropZoom >= MAX_CROP_ZOOM}
                        className="icon-control shrink-0"
                        aria-label={t('upload.zoomIn')}
                      >
                        <ZoomIn className="h-4 w-4" />
                      </button>
                    </span>
                  </div>
                  {/* Side by side once the column is wide enough, which keeps
                      the panel short enough to leave the submit bar in view. */}
                  <div className="mx-auto mt-3 grid max-w-sm gap-x-4 md:max-w-md md:grid-cols-2">
                    <label className="block">
                      <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
                        <span>{t('upload.positionX')}</span>
                        <span className="tabular-nums text-accent-ink">
                          {Math.round(cropPosition.xPercent)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={cropPosition.xPercent}
                        onChange={(event) =>
                          setCropPosition((current) => ({
                            ...current,
                            xPercent: Number(event.target.value),
                          }))
                        }
                        disabled={submitting || !cropAxes.horizontal}
                        className="mt-2 h-11 w-full cursor-pointer accent-pink-500 disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </label>
                    <label className="mt-1 block md:mt-0">
                      <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
                        <span>{t('upload.positionY')}</span>
                        <span className="tabular-nums text-accent-ink">
                          {Math.round(cropPosition.yPercent)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={cropPosition.yPercent}
                        onChange={(event) =>
                          setCropPosition((current) => ({
                            ...current,
                            yPercent: Number(event.target.value),
                          }))
                        }
                        disabled={submitting || !cropAxes.vertical}
                        className="mt-2 h-11 w-full cursor-pointer accent-pink-500 disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={submitting || imageLoading}
                      className="button-secondary"
                    >
                      <ImagePlus className="h-4 w-4" />
                      {t('upload.changePhoto')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        turnStagedImage((4 - rotationQuarters) % 4);
                        setCropPosition(CENTERED_CROP);
                        setCropZoom(MIN_CROP_ZOOM);
                      }}
                      disabled={submitting || imageLoading}
                      className="button-secondary bg-transparent"
                    >
                      {t('upload.reset')}
                    </button>
                  </div>
                  {imageLoading && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface/90 font-bold text-ink-body"
                    >
                      <LoaderCircle className="h-7 w-7 animate-spin text-accent-icon" />
                      {t('upload.preparingReplacement')}
                    </div>
                  )}
                </div>
              ) : (
                <button
                  ref={dropzoneRef}
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={submitting || imageLoading}
                  onDragEnter={handleDragEnter}
                  onDragLeave={handleDragLeave}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  aria-invalid={Boolean(fieldErrors.photo)}
                  aria-describedby={fieldErrors.photo ? 'pet-photo-error' : undefined}
                  // Grows to fill the column so the empty state does not leave
                  // a hole where the crop panel will land.
                  className={`flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-4 text-center text-ink-muted focus-visible:ring-4 focus-visible:ring-focus md:h-auto md:min-h-40 md:flex-1 ${dragActive ? 'border-accent-icon bg-surface-hover' : 'border-accent-line bg-surface-sunken hover:border-accent-icon'}`}
                >
                  {imageLoading ? (
                    <LoaderCircle className="h-8 w-8 animate-spin text-accent-icon" />
                  ) : (
                    <ImagePlus className="h-8 w-8 text-accent-icon" />
                  )}
                  <span role={imageLoading ? 'status' : undefined} aria-live={imageLoading ? 'polite' : undefined}>
                    {imageLoading
                      ? t('upload.preparing')
                      : dragActive
                        ? t('upload.dropActive')
                        : t('upload.photoHelp')}
                  </span>
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                // Driven by the visible buttons, so it must not be its own
                // (invisible) tab stop.
                tabIndex={-1}
                className="sr-only"
                accept="image/jpeg,image/png,image/webp"
                disabled={submitting || imageLoading}
                aria-label={t('upload.photo')}
                onClick={(event) => {
                  event.currentTarget.value = '';
                }}
                onChange={(event) => {
                  void selectImage(event.target.files?.[0]);
                }}
                aria-describedby={fieldErrors.photo ? 'pet-photo-error' : undefined}
              />
              {fieldErrors.photo && (
                <p
                  id="pet-photo-error"
                  role="alert"
                  className="mt-2 block text-sm font-semibold text-danger"
                >
                  {fieldErrors.photo}
                </p>
              )}
            </div>

            <div
              className={`${mobileStep === 'details' ? 'block' : 'hidden'} space-y-5 md:col-span-2 md:block`}
            >
              {mobileLayout && decodedImage && (
                <div className="flex items-center gap-3 rounded-2xl border border-accent-line bg-surface-sunken p-3 md:hidden">
                  <PetImageCropPreview
                    image={decodedImage}
                    position={cropPosition}
                    zoom={cropZoom}
                    onPositionChange={setCropPosition}
                    onZoomChange={setCropZoom}
                    interactive={false}
                    className="h-16 w-16 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink-body">
                      {t('upload.photoReady')}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileStep('photo');
                        window.requestAnimationFrame(() => cropPanelRef.current?.focus());
                      }}
                      className="mt-1 min-h-11 text-sm font-bold text-accent-ink"
                    >
                      {t('upload.editPhoto')}
                    </button>
                  </div>
                </div>
              )}
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-ink-body">
                  {t('upload.nickname')}
                </span>
                <input
                  ref={nicknameRef}
                  value={nickname}
                  onChange={(event) => {
                    markFormStarted();
                    setNickname(event.target.value);
                    setError(null);
                    setFieldErrors((current) => ({...current, nickname: undefined}));
                  }}
                  maxLength={30}
                  required
                  className="w-full rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-ink outline-none focus:border-accent-icon"
                  placeholder={t('upload.nicknamePlaceholder')}
                  aria-invalid={Boolean(fieldErrors.nickname)}
                  aria-describedby={fieldErrors.nickname ? 'pet-nickname-error' : undefined}
                />
                {fieldErrors.nickname && (
                  <span id="pet-nickname-error" className="mt-2 block text-sm font-semibold text-danger">
                    {fieldErrors.nickname}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-bold text-ink-body">
                  {t('upload.bio')}
                </span>
                <textarea
                  value={bio}
                  onChange={(event) => {
                    markFormStarted();
                    setBio(event.target.value);
                  }}
                  maxLength={160}
                  rows={3}
                  className="scroll-quiet w-full resize-none rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-ink outline-none focus:border-accent-icon"
                  placeholder={t('upload.bioPlaceholder')}
                />
                <span className="mt-1 block text-right text-xs text-ink-muted">
                  {bio.length}/160
                </span>
              </label>

              {locationsEnabled && !locationExpanded ? (
                <button
                  type="button"
                  onClick={() => {
                    setLocationExpanded(true);
                    locate();
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-info-line bg-info-surface p-4 text-left text-sm font-bold text-info-ink"
                >
                  <MapPin className="h-5 w-5 shrink-0 text-info" />
                  {t('upload.locationAdd')}
                </button>
              ) : locationsEnabled ? (
                <section className="rounded-2xl border border-info-line bg-info-surface p-4">
                  <div className="flex items-start gap-3">
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-info" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink-strong">
                        {t('upload.locationTitle')}
                      </p>
                      {/* `ink-subtle` only reaches 4.21:1 on the info surface;
                          `ink-muted` clears AA at 6.7:1. */}
                      <p className="mt-1 text-xs leading-5 text-ink-muted">
                        {t('upload.locationHelp')}
                      </p>
                      {location ? (
                        <div className="mt-3">
                          <p className="rounded-xl bg-surface-sunken px-3 py-2 text-sm font-semibold text-info-ink">
                            {t('game.near', {location: location.label})}
                          </p>
                          <label className="mt-3 flex items-start gap-2 text-xs leading-5 text-ink-muted">
                            <input
                              ref={locationConsentRef}
                              type="checkbox"
                              checked={locationConsent}
                              onChange={(event) => {
                                markFormStarted();
                                setLocationConsent(event.target.checked);
                                setError(null);
                                setFieldErrors((current) => ({...current, location: undefined}));
                              }}
                              className="mt-1 h-4 w-4 accent-sky-400"
                              aria-invalid={Boolean(fieldErrors.location)}
                              aria-describedby={fieldErrors.location ? 'pet-location-error' : undefined}
                            />
                            <span>
                              {t('upload.locationConsent')}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setLocation(null);
                              setLocationConsent(false);
                              setLocationError(null);
                              setLocationExpanded(false);
                            }}
                            className="mt-2 inline-flex min-h-11 items-center rounded-lg text-xs font-bold text-ink-muted hover:text-ink"
                          >
                            {t('upload.locationRemove')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={locate}
                          disabled={locating}
                          className="button-secondary mt-3 border-info-line bg-info-surface text-xs text-info-ink hover:bg-info-surface"
                        >
                          <LocateFixed
                            className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`}
                          />
                          {locating
                            ? t('upload.locationFinding')
                            : t('upload.locationUse')}
                        </button>
                      )}
                      {locationError && (
                        <p className="mt-2 text-xs leading-5 text-warn">
                          {locationError}
                        </p>
                      )}
                      {fieldErrors.location && (
                        <p id="pet-location-error" className="mt-2 text-xs font-semibold leading-5 text-danger">
                          {fieldErrors.location}
                        </p>
                      )}
                    </div>
                  </div>
                </section>
              ) : null}

              <label className="flex items-start gap-3 rounded-xl bg-surface-sunken p-4 text-sm leading-6 text-ink-muted">
                <input
                  ref={consentRef}
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => {
                    markFormStarted();
                    setConsent(event.target.checked);
                    setError(null);
                    setFieldErrors((current) => ({...current, consent: undefined}));
                  }}
                  className="mt-1 h-4 w-4 accent-pink-500"
                  aria-invalid={Boolean(fieldErrors.consent)}
                  aria-describedby={fieldErrors.consent ? 'pet-consent-error' : undefined}
                />
                <span>
                  {t('upload.consent')}
                </span>
              </label>
              {fieldErrors.consent && (
                <p id="pet-consent-error" className="-mt-3 text-sm font-semibold text-danger">
                  {fieldErrors.consent}
                </p>
              )}

              <div className="flex gap-2 rounded-xl border border-success-line bg-success-surface p-3 text-xs leading-5 text-success-ink">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                {t('upload.security')}
              </div>
            </div>
          </div>

          {/* Full width below the split: the Turnstile widget is a fixed 300px
              that would overflow the narrow column at the `md` breakpoint. */}
          <div
            ref={verificationRef}
            role="group"
            aria-label={t('upload.verification')}
            aria-invalid={Boolean(fieldErrors.verification)}
            aria-describedby={fieldErrors.verification ? 'pet-verification-error' : undefined}
            tabIndex={-1}
            className={`${mobileStep === 'details' ? 'block' : 'hidden'} mt-5 space-y-5 outline-none md:block`}
          >
            <TurnstileWidget
              siteKey={siteKey}
              onToken={handleTurnstileToken}
              resetSignal={turnstileReset}
            />
            {fieldErrors.verification && (
              <p id="pet-verification-error" className="-mt-3 text-sm font-semibold text-danger">
                {fieldErrors.verification}
              </p>
            )}
          </div>

          <div className="sticky -bottom-6 -mx-6 mt-5 border-t border-hairline bg-surface px-6 py-4 backdrop-blur">
            {mobileLayout && mobileStep === 'photo' ? (
              <button
                type="button"
                onClick={continueToDetails}
                disabled={!decodedImage || imageLoading || submitting}
                className="min-h-11 w-full rounded-xl bg-accent px-5 py-3 font-black text-on-accent transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {imageLoading ? t('upload.preparing') : t('upload.continue')}
              </button>
            ) : (
              <div className={mobileLayout ? 'grid grid-cols-[auto_1fr] gap-3' : ''}>
                {mobileLayout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStep('photo');
                      window.requestAnimationFrame(() =>
                        (decodedImage ? cropPanelRef : dropzoneRef).current?.focus(),
                      );
                    }}
                    disabled={submitting}
                    className="button-secondary"
                  >
                    {t('upload.back')}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || imageLoading}
                  className="min-h-11 w-full rounded-xl bg-accent px-5 py-3 font-black text-on-accent transition hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60"
                >
                  {imageLoading
                    ? t('upload.preparing')
                    : submitting
                      ? preparingSubmission
                        ? t('upload.preparing')
                        : t('upload.submitting')
                      : ownerToken
                        ? t('upload.replace')
                        : t('upload.submit')}
                </button>
              </div>
            )}
          </div>
        </form>
      </section>
    </AppDialog>
  );
}
