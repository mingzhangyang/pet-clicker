export interface ClickSubmission {
  eventId: string;
  count: 1;
  lat: number;
  lng: number;
  petId?: string;
}

export interface ClickEvent extends ClickSubmission {
  type: 'click';
  globalClicks: number;
}

export interface InitialStateEvent {
  type: 'init';
  globalClicks: number;
}

export type StreamData = ClickEvent | InitialStateEvent;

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
}

export interface OwnedPet extends PetSummary {
  status: PetStatus;
  moderationMessage: string | null;
}

export interface PetUploadResponse {
  pet: OwnedPet;
  ownerToken?: string;
}

export interface CommunityConfig {
  communityEnabled: boolean;
  turnstileSiteKey: string;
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
