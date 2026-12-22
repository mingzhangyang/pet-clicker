import type {RefObject} from 'react';
import {LocateFixed, MapPin, ShieldCheck} from 'lucide-react';
import type {PublicPetLocation} from '../../shared/types';
import {useI18n} from '../lib/i18n';
import type {CropPosition} from '../lib/pet-image-crop';
import type {DecodedPetImage} from '../lib/pet-image';
import PetImageCropPreview from './PetImageCropPreview';

interface DetailsFieldErrors {
  nickname?: string;
  bio?: string;
  location?: string;
  consent?: string;
}

export interface PetUploadDetailsController {
  image: DecodedPetImage | null;
  cropPosition: CropPosition;
  cropZoom: number;
  nickname: string;
  bio: string;
  location: PublicPetLocation | null;
  locationConsent: boolean;
  locationExpanded: boolean;
  locating: boolean;
  locationError: string | null;
  consent: boolean;
  errors: DetailsFieldErrors;
  nicknameRef: RefObject<HTMLInputElement | null>;
  bioRef: RefObject<HTMLTextAreaElement | null>;
  locationConsentRef: RefObject<HTMLInputElement | null>;
  consentRef: RefObject<HTMLInputElement | null>;
  setNickname: (value: string) => void;
  setBio: (value: string) => void;
  addLocation: () => void;
  locate: () => void;
  setLocationConsent: (value: boolean) => void;
  removeLocation: () => void;
  setConsent: (value: boolean) => void;
  editPhoto: () => void;
}

interface PetUploadDetailsStepProps {
  visible: boolean;
  mobileLayout: boolean;
  locationsEnabled: boolean;
  controller: PetUploadDetailsController;
}

export default function PetUploadDetailsStep({
  visible,
  mobileLayout,
  locationsEnabled,
  controller,
}: PetUploadDetailsStepProps) {
  const {t} = useI18n();
  const {
    image,
    cropPosition,
    cropZoom,
    nickname,
    bio,
    location,
    locationConsent,
    locationExpanded,
    locating,
    locationError,
    consent,
    errors,
    nicknameRef,
    bioRef,
    locationConsentRef,
    consentRef,
    setNickname,
    setBio,
    addLocation,
    locate,
    setLocationConsent,
    removeLocation,
    setConsent,
    editPhoto,
  } = controller;

  return (
    <div
      className={`${visible ? 'block' : 'hidden'} space-y-5 md:col-span-2 md:block`}
    >
      {mobileLayout && image && (
        <div className="flex items-center gap-3 rounded-2xl border border-accent-line bg-surface-sunken p-3 md:hidden">
          <PetImageCropPreview
            image={image}
            position={cropPosition}
            zoom={cropZoom}
            onPositionChange={() => undefined}
            onZoomChange={() => undefined}
            interactive={false}
            className="h-16 w-16 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink-body">
              {t('upload.photoReady')}
            </p>
            <button
              type="button"
              onClick={editPhoto}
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
          onChange={(event) => setNickname(event.target.value)}
          maxLength={30}
          required
          className="w-full rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-ink outline-none focus:border-accent-icon"
          placeholder={t('upload.nicknamePlaceholder')}
          aria-invalid={Boolean(errors.nickname)}
          aria-describedby={errors.nickname ? 'pet-nickname-error' : undefined}
        />
        {errors.nickname && (
          <span
            id="pet-nickname-error"
            className="mt-2 block text-sm font-semibold text-danger"
          >
            {errors.nickname}
          </span>
        )}
      </label>

      <label className="block">
        <span className="mb-2 block text-sm font-bold text-ink-body">
          {t('upload.bio')}
        </span>
        <textarea
          ref={bioRef}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          maxLength={160}
          rows={3}
          className="scroll-quiet w-full resize-none rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-ink outline-none focus:border-accent-icon"
          placeholder={t('upload.bioPlaceholder')}
          aria-invalid={Boolean(errors.bio)}
          aria-describedby={errors.bio ? 'pet-bio-error' : undefined}
        />
        {errors.bio && (
          <span
            id="pet-bio-error"
            className="mt-2 block text-sm font-semibold text-danger"
          >
            {errors.bio}
          </span>
        )}
        <span className="mt-1 block text-right text-xs text-ink-muted">
          {bio.length}/160
        </span>
      </label>

      {locationsEnabled && !locationExpanded ? (
        <button
          type="button"
          onClick={addLocation}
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
                      onChange={(event) =>
                        setLocationConsent(event.target.checked)
                      }
                      className="mt-1 h-4 w-4 accent-sky-400"
                      aria-invalid={Boolean(errors.location)}
                      aria-describedby={
                        errors.location ? 'pet-location-error' : undefined
                      }
                    />
                    <span>{t('upload.locationConsent')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={removeLocation}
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
                <p role="status" className="mt-2 text-xs leading-5 text-warn">
                  {locationError}
                </p>
              )}
              {!location && (
                <button
                  type="button"
                  onClick={removeLocation}
                  className="mt-2 inline-flex min-h-11 items-center text-xs font-bold text-ink-muted hover:text-ink"
                >
                  {t('upload.locationSkip')}
                </button>
              )}
              {errors.location && (
                <p
                  id="pet-location-error"
                  className="mt-2 text-xs font-semibold leading-5 text-danger"
                >
                  {errors.location}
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
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-1 h-4 w-4 accent-pink-500"
          aria-invalid={Boolean(errors.consent)}
          aria-describedby={errors.consent ? 'pet-consent-error' : undefined}
        />
        <span>{t('upload.consent')}</span>
      </label>
      {errors.consent && (
        <p
          id="pet-consent-error"
          className="-mt-3 text-sm font-semibold text-danger"
        >
          {errors.consent}
        </p>
      )}

      <div className="flex gap-2 rounded-xl border border-success-line bg-success-surface p-3 text-xs leading-5 text-success-ink">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        <span>
          {t('upload.security')}{' '}
          <a
            href="/journal/what-happens-to-a-pet-photo/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline underline-offset-2 hover:text-ink"
          >
            {t('upload.securityLearnMore')}
          </a>
        </span>
      </div>
    </div>
  );
}
