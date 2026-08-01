import type {PetStatus} from '../../shared/types';

export interface OwnerRow {
  id: string;
  token_hash: string;
}

export interface PetRow {
  id: string;
  owner_id: string;
  replaces_pet_id: string | null;
  image_key: string;
  nickname: string;
  bio: string;
  status: PetStatus | 'deleted';
  moderation_message: string | null;
  pet_count: number;
  created_at: number;
  published_at: number | null;
  expires_at: number | null;
  location_id: string | null;
  location_label: string | null;
  location_city: string | null;
  location_region: string | null;
  location_country_code: string | null;
  location_lat: number | null;
  location_lng: number | null;
}

export interface ReviewRow extends PetRow {
  case_id: string;
  case_kind: 'upload' | 'report';
  case_expires_at: number;
}

export interface ModerationResult {
  decision: 'approve' | 'reject' | 'review';
  reason: string;
}
