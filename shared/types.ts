export interface ClickSubmission {
  eventId: string;
  count: 1;
  lat: number;
  lng: number;
  petId?: string;
  locationId?: string;
}

/** The `/api/click` response body. No longer broadcast -- see {@link ClickBatchEvent}. */
export interface ClickEvent extends ClickSubmission {
  type: 'click';
  globalClicks: number;
  petClicks?: number;
  /** Monotonic sequence for an accepted click that contributes to the map. */
  mapSequence?: number;
}

/** One click as it appears to everyone other than the visitor who made it. */
export interface BroadcastClick {
  eventId: string;
  lat: number;
  lng: number;
  locationId?: string;
  /** Present exactly when this click contributes to a city map total. */
  mapSequence?: number;
}

/**
 * A short window of clicks sent as one frame.
 *
 * Broadcasting each click separately made the single global Durable Object do
 * `clicks x sockets` sends on one thread, which is what falls over first as the
 * game gets busy. Coalescing makes that `sockets x a fixed rate` instead. The
 * visitor who clicked does not wait for this: their own counts come back on the
 * `/api/click` response.
 */
export interface ClickBatchEvent {
  type: 'clicks';
  globalClicks: number;
  clicks: BroadcastClick[];
  /** How many sockets this frame was fanned out to -- an anonymous, aggregate
   *  gauge, never a per-visitor count. Rides along with a value the object was
   *  already computing for its capacity metrics; see `liveConnections()`. */
  presence: number;
}

export interface InitialStateEvent {
  type: 'init';
  globalClicks: number;
  presence: number;
}

/**
 * Sent when a pet becomes public, so an owner who happens to be connected sees
 * the result without waiting for the next poll.
 *
 * Broadcast to every socket and matched against the owner's own pet id in the
 * browser. The pet is public from this moment, so its id is not a secret, and
 * keeping the match client-side means the server never learns which visitor
 * owns which pet. Rejections are deliberately not sent here: a rejected pet is
 * never public, so broadcasting its id would disclose something otherwise
 * unobservable.
 */
export interface PetPublishedEvent {
  type: 'pet-published';
  petId: string;
}

export type StreamData =
  | ClickBatchEvent
  | InitialStateEvent
  | PetPublishedEvent;

export interface ClickResponse {
  success: true;
  globalClicks: number;
  petClicks?: number;
  mapSequence?: number;
}

export interface ApiError {
  error: string;
}

export type PetStatus =
  | 'pending'
  | 'approved'
  | 'review'
  | 'rejected'
  | 'expired';

export interface PetSummary {
  id: string;
  nickname: string;
  bio: string;
  imageUrl: string;
  petCount: number;
  expiresAt: string | null;
  location: PublicPetLocation | null;
}

export interface OwnedPet extends PetSummary {
  status: PetStatus;
  moderationMessage: string | null;
}

export interface PetUploadResponse {
  pet: OwnedPet;
  ownerToken?: string;
}

export interface PetResponse {
  pet: PetSummary;
}

export interface CommunityConfig {
  communityEnabled: boolean;
  petLocationsEnabled: boolean;
  turnstileSiteKey: string;
}

export interface PublicPetLocation {
  id: string;
  label: string;
  city: string;
  region: string | null;
  countryCode: string;
  lat: number;
  lng: number;
}

export interface PetMapLocation extends PublicPetLocation {
  petCount: number;
  totalAffection: number;
}

export interface PetMapResponse {
  locations: PetMapLocation[];
  truncated: boolean;
  /** Highest map sequence proven to be included in this snapshot. */
  mapWatermark?: number;
}

export interface LocationResolveResponse {
  location: PublicPetLocation;
}

export type ReportReason =
  | 'not-a-pet'
  | 'sexual'
  | 'violent'
  | 'hate'
  | 'personal-information'
  | 'spam'
  | 'other';

export interface ModerationQueueMessage {
  type: 'upload' | 'report';
  petId: string;
  reportId?: string;
}

export type ReviewDecision = 'approve' | 'reject' | 'remove';

export interface ReviewSession {
  pet: {
    id: string;
    nickname: string;
    bio: string;
    status: PetStatus;
    moderationMessage: string | null;
    imageUrl: string;
  };
  caseKind: 'upload' | 'report';
  expiresAt: string;
}
