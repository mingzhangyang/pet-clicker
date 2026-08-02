import {useEffect, useState} from 'react';
import type {
  LocationResolveResponse,
  PublicPetLocation,
} from '../../shared/types';
import {coarsenCoordinates} from '../../shared/location';
import {useI18n} from '../lib/i18n';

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

interface UsePetUploadLocationOptions {
  open: boolean;
  enabled: boolean;
  initialLocation: PublicPetLocation | null;
  onStart: () => void;
}

export interface PetUploadLocationController {
  value: PublicPetLocation | null;
  consent: boolean;
  expanded: boolean;
  locating: boolean;
  error: string | null;
  add: () => void;
  locate: () => void;
  setConsent: (consent: boolean) => void;
  remove: () => void;
  reveal: () => void;
}

export function usePetUploadLocation({
  open,
  enabled,
  initialLocation,
  onStart,
}: UsePetUploadLocationOptions): PetUploadLocationController {
  const {t} = useI18n();
  const [value, setValue] = useState<PublicPetLocation | null>(
    enabled ? initialLocation : null,
  );
  const [consent, setConsent] = useState(enabled && initialLocation !== null);
  const [expanded, setExpanded] = useState(enabled && initialLocation !== null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setValue(enabled ? initialLocation : null);
    setConsent(enabled && initialLocation !== null);
    setExpanded(enabled && initialLocation !== null);
    setLocating(false);
    setError(null);
  }, [enabled, initialLocation, open]);

  const resolvePosition = async (position: GeolocationPosition) => {
    if (position.coords.accuracy > 50_000) {
      setError(t('upload.error.locationUnavailable'));
      setLocating(false);
      return;
    }
    const coarse = coarsenCoordinates(
      position.coords.latitude,
      position.coords.longitude,
    );
    if (!coarse) {
      setError(t('upload.error.locationUnavailable'));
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
      setValue(data.location);
      setConsent(false);
      setError(null);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t('upload.error.locationUnavailable'),
      );
    } finally {
      setLocating(false);
    }
  };

  const locate = () => {
    onStart();
    setError(null);
    if (!navigator.geolocation) {
      setError(t('upload.error.locationUnavailable'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => void resolvePosition(position),
      () => {
        setError(t('upload.error.locationUnavailable'));
        setLocating(false);
      },
      {
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 5 * 60_000,
      },
    );
  };

  return {
    value,
    consent,
    expanded,
    locating,
    error,
    add: () => {
      setExpanded(true);
      locate();
    },
    locate,
    setConsent,
    remove: () => {
      setValue(null);
      setConsent(false);
      setError(null);
      setExpanded(false);
    },
    reveal: () => setExpanded(true),
  };
}
