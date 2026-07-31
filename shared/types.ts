export interface ClickSubmission {
  eventId: string;
  count: 1;
  lat: number;
  lng: number;
  petId?: string;
  locationId?: string;
}

export interface ClickEvent extends ClickSubmission {
  type: 'click';
  globalClicks: number;
  petClicks?: number;
}

export interface InitialStateEvent {
  type: 'init';
  globalClicks: number;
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

export type StreamData = ClickEvent | InitialStateEvent | PetPublishedEvent;

export interface ClickResponse {
  success: true;
  globalClicks: number;
  petClicks?: number;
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
