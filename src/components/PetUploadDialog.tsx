import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {X} from 'lucide-react';
import type {
  PetUploadResponse,
  PublicPetLocation,
} from '../../shared/types';
import {
  publishFailureOutcomeForStatus,
  type PublishFormFailureOutcome,
} from '../../shared/product-analytics';
import {validatePetText} from '../../shared/pet-validation';
import {useI18n} from '../lib/i18n';
import {recordProductMetric} from '../lib/product-metrics';
import {createCroppedPetFile} from '../lib/pet-image';
import {usePetUploadImage} from '../hooks/usePetUploadImage';
import {usePetUploadLocation} from '../hooks/usePetUploadLocation';
import AppDialog from './AppDialog';
import PetUploadDetailsStep, {
  type PetUploadDetailsController,
} from './PetUploadDetailsStep';
import PetUploadPhotoStep from './PetUploadPhotoStep';
import TurnstileWidget from './TurnstileWidget';

const MOBILE_UPLOAD_QUERY = '(max-width: 767px)';

type MobileStep = 'photo' | 'details';
type UploadField =
  | 'photo'
  | 'nickname'
  | 'bio'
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
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [preparingSubmission, setPreparingSubmission] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<UploadField, string>>
  >({});
  const formStartedRef = useRef(false);
  const mobileStepHeadingRef = useRef<HTMLParagraphElement>(null);
  const nicknameRef = useRef<HTMLInputElement>(null);
  const bioRef = useRef<HTMLTextAreaElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const locationConsentRef = useRef<HTMLInputElement>(null);
  const verificationRef = useRef<HTMLDivElement>(null);

  const markFormStarted = () => {
    if (formStartedRef.current) return;
    formStartedRef.current = true;
    recordProductMetric({event: 'publish_form_started'});
  };

  const photo = usePetUploadImage({open, onStart: markFormStarted});
  const petLocation = usePetUploadLocation({
    open,
    enabled: locationsEnabled,
    initialLocation,
    onStart: markFormStarted,
  });

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
    if (token) {
      setError(null);
      setFieldErrors((current) => ({...current, verification: undefined}));
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setMobileStep('photo');
      setNickname('');
      setBio('');
      setConsent(false);
      setTurnstileToken(null);
      setError(null);
      setSubmitting(false);
      setPreparingSubmission(false);
      setFieldErrors({});
      formStartedRef.current = false;
    }
  }, [open]);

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
        if (field === 'photo') {
          photo.focus();
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.scrollIntoView({block: 'center'});
          }
          return;
        }
        const target =
          field === 'nickname'
            ? nicknameRef.current
            : field === 'bio'
              ? bioRef.current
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
    if (!photo.image) {
      photo.setError(t('upload.error.photo'));
      focusUploadField('photo');
      return;
    }
    setMobileStep('details');
    focusStepHeading();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (photo.loading || submitting) return;
    recordProductMetric({event: 'publish_form_submit_attempted'});
    setError(null);
    const sourceImage = photo.image;
    const nicknameCheck = validatePetText(nickname, 'nickname');
    const bioCheck = validatePetText(bio, 'bio');
    const nicknameError =
      'reason' in nicknameCheck
        ? nicknameCheck.reason === 'url-or-handle'
          ? t('upload.error.noLinks')
          : t('upload.error.nickname')
        : undefined;
    const bioError =
      'reason' in bioCheck && bioCheck.reason === 'url-or-handle'
        ? t('upload.error.noLinks')
        : undefined;
    const nextErrors = {
      ...(!sourceImage ? {photo: t('upload.error.photo')} : {}),
      ...(nicknameError ? {nickname: nicknameError} : {}),
      ...(bioError ? {bio: bioError} : {}),
      ...(!consent ? {consent: t('upload.error.consent')} : {}),
      ...(!turnstileToken
        ? {verification: t('upload.error.verification')}
        : {}),
      ...(petLocation.value !== null && !petLocation.consent
        ? {location: t('upload.error.locationConsent')}
        : {}),
    };
    if (Object.keys(nextErrors).length > 0) {
      photo.setError(nextErrors.photo);
      setFieldErrors({...nextErrors, photo: undefined});
      setError(t('upload.formErrors'));
      const firstInvalid = (
        [
          'photo',
          'nickname',
          'bio',
          'location',
          'consent',
          'verification',
        ] as const
      ).find((field) => Boolean(nextErrors[field]));
      if (firstInvalid === 'location') petLocation.reveal();
      if (firstInvalid) focusUploadField(firstInvalid);
      recordProductMetric({
        event: 'publish_form_failed',
        outcome: 'validation',
      });
      return;
    }
    if (!sourceImage) return;
    photo.setError(undefined);
    setFieldErrors({});

    setSubmitting(true);
    setPreparingSubmission(true);
    let failureOutcome: PublishFormFailureOutcome = 'network';
    let imagePrepared = false;
    try {
      const croppedImage = await createCroppedPetFile(
        sourceImage,
        photo.position,
        photo.zoom,
      );
      imagePrepared = true;
      setPreparingSubmission(false);

      const form = new FormData();
      form.set('image', croppedImage);
      form.set('nickname', nickname);
      form.set('bio', bio);
      form.set('publishConsent', 'true');
      form.set('turnstileToken', turnstileToken);
      if (petLocation.value) {
        form.set('locationId', petLocation.value.id);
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
        photo.setError(t('upload.error.processing'));
      } else {
        setTurnstileToken(null);
        setTurnstileReset((current) => current + 1);
      }
    } finally {
      setPreparingSubmission(false);
      setSubmitting(false);
    }
  };

  const detailsController: PetUploadDetailsController = {
    image: photo.image,
    cropPosition: photo.position,
    cropZoom: photo.zoom,
    nickname,
    bio,
    location: petLocation.value,
    locationConsent: petLocation.consent,
    locationExpanded: petLocation.expanded,
    locating: petLocation.locating,
    locationError: petLocation.error,
    consent,
    errors: {
      nickname: fieldErrors.nickname,
      bio: fieldErrors.bio,
      location: fieldErrors.location,
      consent: fieldErrors.consent,
    },
    nicknameRef,
    bioRef,
    locationConsentRef,
    consentRef,
    setNickname: (value) => {
      markFormStarted();
      setNickname(value);
      setError(null);
      setFieldErrors((current) => ({...current, nickname: undefined}));
    },
    setBio: (value) => {
      markFormStarted();
      setBio(value);
      setError(null);
      setFieldErrors((current) => ({...current, bio: undefined}));
    },
    addLocation: petLocation.add,
    locate: petLocation.locate,
    setLocationConsent: (value) => {
      markFormStarted();
      petLocation.setConsent(value);
      setError(null);
      setFieldErrors((current) => ({...current, location: undefined}));
    },
    removeLocation: petLocation.remove,
    setConsent: (value) => {
      markFormStarted();
      setConsent(value);
      setError(null);
      setFieldErrors((current) => ({...current, consent: undefined}));
    },
    editPhoto: () => {
      setMobileStep('photo');
      window.requestAnimationFrame(photo.focus);
    },
  };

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
            <PetUploadPhotoStep
              visible={mobileStep === 'photo'}
              submitting={submitting}
              controller={photo.view}
            />
            <PetUploadDetailsStep
              visible={mobileStep === 'details'}
              mobileLayout={mobileLayout}
              locationsEnabled={locationsEnabled}
              controller={detailsController}
            />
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
              action="upload"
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
                disabled={!photo.image || photo.loading || submitting}
                className="min-h-11 w-full rounded-xl bg-accent px-5 py-3 font-black text-on-accent transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {photo.loading ? t('upload.preparing') : t('upload.continue')}
              </button>
            ) : (
              <div className={mobileLayout ? 'grid grid-cols-[auto_1fr] gap-3' : ''}>
                {mobileLayout && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStep('photo');
                      window.requestAnimationFrame(photo.focus);
                    }}
                    disabled={submitting}
                    className="button-secondary"
                  >
                    {t('upload.back')}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || photo.loading}
                  className="min-h-11 w-full rounded-xl bg-accent px-5 py-3 font-black text-on-accent transition hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60"
                >
                  {photo.loading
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
