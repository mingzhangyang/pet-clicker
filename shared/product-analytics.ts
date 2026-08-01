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
  'image_processing',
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

/**
 * A rejected upload is a server outcome even when the payload was at fault;
 * `validation` stays reserved for checks the form makes before it submits.
 */
export function publishFailureOutcomeForStatus(
  status: number,
): PublishFormFailureOutcome {
  if (status === 403) return 'turnstile';
  if (status === 429) return 'rate_limited';
  return 'server';
}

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

export const STREAM_CONNECTION_SOURCES = [
  'connect',
  'disconnect',
  'sample',
] as const;

export type StreamConnectionSource =
  (typeof STREAM_CONNECTION_SOURCES)[number];

export type ServerProductEvent =
  | 'pet_click_accepted'
  | 'upload_accepted'
  | 'pet_published'
  | 'pet_rejected'
  | 'pet_sent_to_review'
  | 'report_accepted'
  /**
   * A reading of how many sockets the global click object is broadcasting to.
   * Unlike every other event this one carries a gauge rather than a count, so
   * it is read with `MAX(double2)` and not `SUM(double1)`. It is the signal
   * that decides when that object has to be split; see
   * `docs/click-object-capacity.md`.
   */
  | 'stream_connections';

export type ProductEvent = ClientProductEvent | ServerProductEvent;
