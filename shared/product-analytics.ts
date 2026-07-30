export const CLIENT_PRODUCT_EVENTS = [
  'app_loaded',
  'map_viewed',
  'meet_another_clicked',
  'share_dialog_opened',
  'owned_pet_viewed',
  'pet_impression',
] as const;

export const PET_IMPRESSION_SOURCES = [
  'initial',
  'meet_another',
  'map_location',
] as const;

export type ClientProductEvent = (typeof CLIENT_PRODUCT_EVENTS)[number];
export type PetImpressionSource = (typeof PET_IMPRESSION_SOURCES)[number];

export type ProductMetricSubmission =
  | {
      event:
        | 'app_loaded'
        | 'map_viewed'
        | 'meet_another_clicked'
        | 'share_dialog_opened'
        | 'owned_pet_viewed';
    }
  | {
      event: 'pet_impression';
      petId: string;
      source: PetImpressionSource;
    };

export type ServerProductEvent =
  | 'pet_click_accepted'
  | 'upload_accepted'
  | 'pet_published'
  | 'pet_rejected'
  | 'pet_sent_to_review'
  | 'report_accepted';

export type ProductEvent = ClientProductEvent | ServerProductEvent;
