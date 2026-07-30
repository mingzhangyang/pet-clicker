export const SIMPLE_CLIENT_PRODUCT_EVENTS = [
  'app_loaded',
  'map_viewed',
  'meet_another_clicked',
  'publish_dialog_opened',
  'owned_pet_viewed',
  'first_pet_interaction',
  'level_completed',
  'empty_state_viewed',
  'empty_state_publish_clicked',
  'publish_form_started',
  'publish_form_submit_attempted',
] as const;

export const CLIENT_PRODUCT_EVENTS = [
  ...SIMPLE_CLIENT_PRODUCT_EVENTS,
  'pet_impression',
  'pet_page_viewed',
  'pet_share_started',
  'pet_share_completed',
  'publish_form_failed',
] as const;

export const PET_IMPRESSION_SOURCES = [
  'initial',
  'meet_another',
  'map_location',
  'shared_link',
] as const;

export const PET_SHARE_SOURCES = ['home', 'pet_page'] as const;
export const PET_SHARE_OUTCOMES = ['native', 'clipboard'] as const;
export const PUBLISH_FORM_FAILURE_OUTCOMES = [
  'validation',
  'turnstile',
  'rate_limited',
  'network',
  'server',
] as const;

export type ClientProductEvent = (typeof CLIENT_PRODUCT_EVENTS)[number];
export type PetImpressionSource = (typeof PET_IMPRESSION_SOURCES)[number];
export type PetShareSource = (typeof PET_SHARE_SOURCES)[number];
export type PetShareOutcome = (typeof PET_SHARE_OUTCOMES)[number];
export type PublishFormFailureOutcome =
  (typeof PUBLISH_FORM_FAILURE_OUTCOMES)[number];

export type ProductMetricSubmission =
  | {
      event: (typeof SIMPLE_CLIENT_PRODUCT_EVENTS)[number];
    }
  | {
      event: 'pet_impression';
      petId: string;
      source: PetImpressionSource;
    }
  | {
      event: 'pet_page_viewed';
      petId: string;
    }
  | {
      event: 'pet_share_started';
      petId: string;
      source: PetShareSource;
    }
  | {
      event: 'pet_share_completed';
      petId: string;
      source: PetShareSource;
      outcome: PetShareOutcome;
    }
  | {
      event: 'publish_form_failed';
      outcome: PublishFormFailureOutcome;
    };

export type ServerProductEvent =
  | 'pet_click_accepted'
  | 'upload_accepted'
  | 'pet_published'
  | 'pet_rejected'
  | 'pet_sent_to_review'
  | 'report_accepted';

export type ProductEvent = ClientProductEvent | ServerProductEvent;
