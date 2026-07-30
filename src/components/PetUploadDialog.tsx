import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {ImagePlus, LocateFixed, MapPin, ShieldCheck, X} from 'lucide-react';
import type {
  LocationResolveResponse,
  PetUploadResponse,
  PublicPetLocation,
} from '../../shared/types';
import {coarsenCoordinates} from '../../shared/location';
import {useI18n} from '../lib/i18n';
import {recordProductMetric} from '../lib/product-metrics';
import AppDialog from './AppDialog';
import TurnstileWidget from './TurnstileWidget';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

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
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [consent, setConsent] = useState(false);
  const [location, setLocation] = useState<PublicPetLocation | null>(
    locationsEnabled ? initialLocation : null,
  );
  const [locationConsent, setLocationConsent] = useState(
    locationsEnabled && initialLocation !== null,
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'photo' | 'nickname' | 'consent' | 'location' | 'verification', string>>
  >({});
  const formStartedRef = useRef(false);

  const markFormStarted = () => {
    if (formStartedRef.current) return;
    formStartedRef.current = true;
    recordProductMetric({event: 'publish_form_started'});
  };

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
    if (token) {
      setFieldErrors((current) => ({...current, verification: undefined}));
    }
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setImage(null);
      setPreviewUrl(null);
      setNickname('');
      setBio('');
      setConsent(false);
      setLocation(locationsEnabled ? initialLocation : null);
      setLocationConsent(locationsEnabled && initialLocation !== null);
      setLocating(false);
      setLocationError(null);
      setTurnstileToken(null);
      setError(null);
      setSubmitting(false);
      setFieldErrors({});
      formStartedRef.current = false;
    }
  }, [initialLocation, locationsEnabled, open, previewUrl]);

  if (!open) {
    return null;
  }

  const selectImage = (file: File | undefined) => {
    setError(null);
    markFormStarted();
    if (!file) {
      return;
    }
    if (!ACCEPTED_TYPES.has(file.type) || file.size > MAX_IMAGE_BYTES) {
      setFieldErrors((current) => ({
        ...current,
        photo: t('upload.error.photo'),
      }));
      return;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setImage(file);
    setFieldErrors((current) => ({...current, photo: undefined}));
    setPreviewUrl(URL.createObjectURL(file));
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
    recordProductMetric({event: 'publish_form_submit_attempted'});
    setError(null);
    const nextErrors = {
      ...(!image ? {photo: t('upload.error.photo')} : {}),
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
      recordProductMetric({
        event: 'publish_form_failed',
        outcome: 'validation',
      });
      return;
    }
    setFieldErrors({});

    const form = new FormData();
    form.set('image', image);
    form.set('nickname', nickname);
    form.set('bio', bio);
    form.set('publishConsent', 'true');
    form.set('turnstileToken', turnstileToken);
    if (location) {
      form.set('locationId', location.id);
      form.set('locationConsent', 'true');
    }

    setSubmitting(true);
    let failureOutcome:
      | 'turnstile'
      | 'rate_limited'
      | 'network'
      | 'server' = 'network';
    try {
      const response = await fetch('/api/pets', {
        method: 'POST',
        headers: ownerToken
          ? {Authorization: `Bearer ${ownerToken}`}
          : undefined,
        body: form,
      });
      const data: unknown = await response.json();
      failureOutcome =
        response.status === 403
          ? 'turnstile'
          : response.status === 429
            ? 'rate_limited'
            : 'server';
      if (!response.ok || !isPetUploadResponse(data)) {
        const message =
          response.status === 429
            ? t('upload.error.rateLimited')
            : response.status === 403
              ? t('upload.error.verification')
              : t('upload.error.generic');
        throw new Error(message);
      }
      onUploaded(data);
      onClose();
    } catch (submissionError) {
      setError(
        submissionError instanceof Error && submissionError.message
          ? submissionError.message
          : t('upload.error.generic'),
      );
      recordProductMetric({
        event: 'publish_form_failed',
        outcome: failureOutcome,
      });
      setTurnstileToken(null);
      setTurnstileReset((current) => current + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('upload.title')}
      dismissible={!submitting}
      className="w-full max-w-lg"
    >
      <section className="dialog-panel dialog-panel-flush">
        <div className="p-6 pb-0">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-pink-400">
                {t('upload.eyebrow')}
            </p>
              <h2
                className="mt-2 text-2xl font-black"
                tabIndex={-1}
                data-dialog-autofocus
              >
                {t('upload.title')}
            </h2>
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
        </div>

        <form className="mt-6 space-y-5 px-6 pb-6" onSubmit={submit} noValidate>
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
              {t('upload.photo')}
            </span>
            <span className="flex cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-pink-400/40 bg-slate-950/50 p-4 text-center hover:border-pink-400 focus-within:ring-4 focus-within:ring-pink-400">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={t('upload.photo')}
                  className="h-48 w-full rounded-xl object-contain"
                />
              ) : (
                <span className="flex h-32 flex-col items-center justify-center gap-3 text-slate-400">
                  <ImagePlus className="h-8 w-8 text-pink-400" />
                  {t('upload.photoHelp')}
                </span>
              )}
              <input
                type="file"
                className="sr-only"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => selectImage(event.target.files?.[0])}
                aria-describedby={fieldErrors.photo ? 'pet-photo-error' : undefined}
              />
            </span>
            {fieldErrors.photo && (
              <span id="pet-photo-error" className="mt-2 block text-sm font-semibold text-rose-300">
                {fieldErrors.photo}
              </span>
            )}
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
              {t('upload.nickname')}
            </span>
            <input
              value={nickname}
              onChange={(event) => {
                markFormStarted();
                setNickname(event.target.value);
                setFieldErrors((current) => ({...current, nickname: undefined}));
              }}
              maxLength={30}
              required
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-pink-400"
              placeholder={t('upload.nicknamePlaceholder')}
              aria-invalid={Boolean(fieldErrors.nickname)}
              aria-describedby={fieldErrors.nickname ? 'pet-nickname-error' : undefined}
            />
            {fieldErrors.nickname && (
              <span id="pet-nickname-error" className="mt-2 block text-sm font-semibold text-rose-300">
                {fieldErrors.nickname}
              </span>
            )}
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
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
              className="w-full resize-none rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-pink-400"
              placeholder={t('upload.bioPlaceholder')}
            />
            <span className="mt-1 block text-right text-xs text-slate-300">
              {bio.length}/160
            </span>
          </label>

          {locationsEnabled && (
            <section className="rounded-2xl border border-sky-400/20 bg-sky-400/5 p-4">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-100">
                    {t('upload.locationTitle')}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">
                    {t('upload.locationHelp')}
                  </p>
                  {location ? (
                    <div className="mt-3">
                      <p className="rounded-xl bg-slate-950/60 px-3 py-2 text-sm font-semibold text-sky-100">
                        {t('game.near', {location: location.label})}
                      </p>
                      <label className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-300">
                        <input
                          type="checkbox"
                          checked={locationConsent}
                          onChange={(event) => {
                            markFormStarted();
                            setLocationConsent(event.target.checked);
                            setFieldErrors((current) => ({...current, location: undefined}));
                          }}
                          className="mt-1 h-4 w-4 accent-sky-400"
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
                        }}
                        className="mt-2 inline-flex min-h-11 items-center rounded-lg text-xs font-bold text-slate-300 hover:text-white"
                      >
                        {t('upload.locationRemove')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={locate}
                      disabled={locating}
                      className="button-secondary mt-3 border-sky-300/30 bg-sky-400/10 text-xs text-sky-100 hover:bg-sky-400/20"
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
                    <p className="mt-2 text-xs leading-5 text-amber-200">
                      {locationError}
                    </p>
                  )}
                  {fieldErrors.location && (
                    <p className="mt-2 text-xs font-semibold leading-5 text-rose-300">
                      {fieldErrors.location}
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}

          <label className="flex items-start gap-3 rounded-xl bg-slate-950/60 p-4 text-sm leading-6 text-slate-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => {
                markFormStarted();
                setConsent(event.target.checked);
                setFieldErrors((current) => ({...current, consent: undefined}));
              }}
              className="mt-1 h-4 w-4 accent-pink-500"
            />
            <span>
              {t('upload.consent')}
            </span>
          </label>
          {fieldErrors.consent && (
            <p className="-mt-3 text-sm font-semibold text-rose-300">
              {fieldErrors.consent}
            </p>
          )}

          <TurnstileWidget
            siteKey={siteKey}
            onToken={handleTurnstileToken}
            resetSignal={turnstileReset}
          />
          {fieldErrors.verification && (
            <p className="-mt-3 text-sm font-semibold text-rose-300">
              {fieldErrors.verification}
            </p>
          )}

          <div className="flex gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-xs leading-5 text-emerald-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            {t('upload.security')}
          </div>

          {error && (
            <p role="alert" className="text-sm font-semibold text-rose-300">
              {error}
            </p>
          )}

          <div className="sticky -bottom-6 -mx-6 border-t border-white/10 bg-slate-900/95 px-6 py-4 backdrop-blur">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-xl bg-pink-700 px-5 py-3 font-black text-white transition hover:bg-pink-600 disabled:cursor-wait disabled:opacity-60"
            >
              {submitting
                ? t('upload.submitting')
                : ownerToken
                  ? t('upload.replace')
                  : t('upload.submit')}
            </button>
          </div>
        </form>
      </section>
    </AppDialog>
  );
}
