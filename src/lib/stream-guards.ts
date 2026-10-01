import type {
  BroadcastClick,
  ClickResponse,
  OwnedPet,
  PetMapLocation,
  PetMapResponse,
  StreamData,
} from '../../shared/types';
import {isPetSummary, isPublicPetLocation, isRecord} from './pet-guards';

// Validated per type rather than up front: only the counter events carry
// `globalClicks`, so requiring it everywhere would force a meaningless value
// onto events that have nothing to do with the counter.
export function isStreamData(value: unknown): value is StreamData {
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

export function isBroadcastClick(value: unknown): value is BroadcastClick {
  return (
    isRecord(value) &&
    typeof value.eventId === 'string' &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lng) &&
    (value.mapSequence === undefined ||
      (typeof value.mapSequence === 'number' &&
        Number.isSafeInteger(value.mapSequence) &&
        value.mapSequence > 0))
  );
}

export function isClickResponse(value: unknown): value is ClickResponse {
  return (
    isRecord(value) &&
    value.success === true &&
    typeof value.globalClicks === 'number' &&
    Number.isFinite(value.globalClicks) &&
    (value.mapSequence === undefined ||
      (typeof value.mapSequence === 'number' &&
        Number.isSafeInteger(value.mapSequence) &&
        value.mapSequence > 0))
  );
}

export function isPetMapResponse(value: unknown): value is PetMapResponse {
  return (
    isRecord(value) &&
    typeof value.truncated === 'boolean' &&
    (value.mapWatermark === undefined ||
      (typeof value.mapWatermark === 'number' &&
        Number.isSafeInteger(value.mapWatermark) &&
        value.mapWatermark >= 0)) &&
    Array.isArray(value.locations) &&
    value.locations.every(isPetMapLocation)
  );
}

export function isPetMapLocation(value: unknown): value is PetMapLocation {
  return (
    isPublicPetLocation(value) &&
    isRecord(value) &&
    typeof value.petCount === 'number' &&
    Number.isFinite(value.petCount) &&
    typeof value.totalAffection === 'number' &&
    Number.isFinite(value.totalAffection)
  );
}

export function isOwnedPet(value: unknown): value is OwnedPet {
  return (
    isPetSummary(value) &&
    isRecord(value) &&
    ['pending', 'approved', 'review', 'rejected', 'expired'].includes(
      String(value.status),
    )
  );
}
