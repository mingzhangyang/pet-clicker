import {useCallback, useEffect, useRef, useState} from 'react';
import type {PublicPetLocation} from '../../shared/types';
import {coarsenCoordinates} from '../../shared/location';
import {useI18n, type TranslationKey} from '../lib/i18n';
import {isPublicPetLocation, isRecord} from '../lib/pet-guards';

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
  const [value, setValue] = useState(enabled ? initialLocation : null);
  const [consent, setConsent] = useState(enabled && initialLocation !== null);
  const [expanded, setExpanded] = useState(enabled && initialLocation !== null);
  const [locating, setLocating] = useState(false);
  // Store a key so an error already on screen follows a language change.
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const requestRef = useRef<{
    id: number;
    controller: AbortController | null;
    active: boolean;
  }>({id: 0, controller: null, active: false});
  const cancel = useCallback(() => {
    requestRef.current.id += 1;
    requestRef.current.active = false;
    requestRef.current.controller?.abort();
    requestRef.current.controller = null;
  }, []);

  useEffect(() => {
    if (!open || !enabled) {
      cancel();
      setValue(enabled ? initialLocation : null);
      setConsent(enabled && initialLocation !== null);
      setExpanded(enabled && initialLocation !== null);
      setLocating(false);
      setErrorKey(null);
    }
  }, [open, enabled, initialLocation, cancel]);
  useEffect(() => cancel, [cancel]);

  const locate = () => {
    if (!open || !enabled || requestRef.current.active) return;
    onStart();
    setErrorKey(null);
    if (!navigator.geolocation) {
      setErrorKey('upload.error.locationUnsupported');
      return;
    }
    const id = ++requestRef.current.id;
    requestRef.current.active = true;
    setLocating(true);
    const current = () =>
      requestRef.current.id === id && requestRef.current.active;
    const finish = (key: TranslationKey | null) => {
      if (!current()) return;
      requestRef.current.active = false;
      requestRef.current.controller = null;
      setErrorKey(key);
      setLocating(false);
    };
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (!current()) return;
        const coarse = coarsenCoordinates(
          position.coords.latitude,
          position.coords.longitude,
        );
        if (
          !coarse ||
          !Number.isFinite(position.coords.accuracy) ||
          position.coords.accuracy > 50_000
        ) {
          finish('upload.error.locationImprecise');
          return;
        }
        const controller = new AbortController();
        requestRef.current.controller = controller;
        const timer = window.setTimeout(() => controller.abort(), 15_000);
        try {
          const response = await fetch('/api/locations/resolve', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(coarse),
            signal: controller.signal,
          });
          if (!current()) return;
          if (response.status === 429) {
            finish('upload.error.locationRateLimited');
            return;
          }
          if (response.status === 404) {
            finish('upload.error.locationNotFound');
            return;
          }
          if (!response.ok) {
            finish('upload.error.locationUnavailable');
            return;
          }
          const data: unknown = await response.json();
          if (!current()) return;
          if (!isRecord(data) || !isPublicPetLocation(data.location)) {
            finish('upload.error.locationUnavailable');
            return;
          }
          setValue(data.location);
          setConsent(false);
          finish(null);
        } catch {
          finish(
            controller.signal.aborted
              ? 'upload.error.locationTimeout'
              : 'upload.error.locationNetwork',
          );
        } finally {
          window.clearTimeout(timer);
        }
      },
      (failure) =>
        finish(
          failure.code === 1
            ? 'upload.error.locationDenied'
            : failure.code === 3
              ? 'upload.error.locationTimeout'
              : 'upload.error.locationUnavailable',
        ),
      {enableHighAccuracy: false, timeout: 30_000, maximumAge: 5 * 60_000},
    );
  };

  return {
    value,
    consent,
    expanded,
    locating,
    error: errorKey ? t(errorKey) : null,
    add: () => {
      if (!open || !enabled) return;
      // Expanding the optional section is not consent to ask for a sensitive
      // browser permission. The actual request stays behind the explicit
      // "Use approximate location" button.
      onStart();
      setExpanded(true);
    },
    locate,
    setConsent,
    remove: () => {
      cancel();
      setValue(null);
      setConsent(false);
      setErrorKey(null);
      setLocating(false);
      setExpanded(false);
    },
    reveal: () => setExpanded(true),
  };
}
