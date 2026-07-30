import {describe, expect, it} from 'vitest';
import {
  parseProductMetric,
  productDataPoint,
} from '../worker/product-analytics';
import {publishFailureOutcomeForStatus} from '../shared/product-analytics';

describe('product analytics event schema', () => {
  it('maps aggregate and pet events without visitor or owner dimensions', () => {
    expect(productDataPoint('app_loaded')).toEqual({
      indexes: ['global'],
      blobs: ['app_loaded', '', '', 'v1'],
      doubles: [1],
    });
    expect(
      productDataPoint('pet_impression', {
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'meet_another',
      }),
    ).toEqual({
      indexes: ['659407d6-a2d6-44b6-bf86-86d86b8c8161'],
      blobs: ['pet_impression', 'meet_another', '', 'v1'],
      doubles: [1],
    });
    expect(
      productDataPoint('pet_share_completed', {
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'pet_page',
        outcome: 'native',
      }),
    ).toEqual({
      indexes: ['659407d6-a2d6-44b6-bf86-86d86b8c8161'],
      blobs: ['pet_share_completed', 'pet_page', 'native', 'v1'],
      doubles: [1],
    });
  });

  it('accepts only the documented client payload shapes', () => {
    expect(parseProductMetric({event: 'map_viewed'})).toEqual({
      event: 'map_viewed',
    });
    expect(
      parseProductMetric({
        event: 'pet_impression',
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'initial',
      }),
    ).toEqual({
      event: 'pet_impression',
      petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      source: 'initial',
    });
    expect(
      parseProductMetric({
        event: 'publish_form_failed',
        outcome: 'rate_limited',
      }),
    ).toEqual({
      event: 'publish_form_failed',
      outcome: 'rate_limited',
    });
    expect(
      parseProductMetric({
        event: 'publish_form_failed',
        outcome: 'image_processing',
      }),
    ).toEqual({
      event: 'publish_form_failed',
      outcome: 'image_processing',
    });
    expect(
      parseProductMetric({
        event: 'pet_page_viewed',
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      }),
    ).toEqual({
      event: 'pet_page_viewed',
      petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
    });
    expect(
      parseProductMetric({
        event: 'pet_share_started',
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'home',
      }),
    ).toEqual({
      event: 'pet_share_started',
      petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      source: 'home',
    });
    expect(
      parseProductMetric({
        event: 'pet_share_completed',
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'pet_page',
        outcome: 'clipboard',
      }),
    ).toEqual({
      event: 'pet_share_completed',
      petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      source: 'pet_page',
      outcome: 'clipboard',
    });
    expect(
      parseProductMetric({
        event: 'app_loaded',
        visitorId: crypto.randomUUID(),
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'publish_form_failed',
        outcome: 'timeout',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'pet_impression',
        petId: 'not-a-uuid',
        source: 'initial',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'pet_impression',
        petId: crypto.randomUUID(),
        source: 'paid',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'pet_share_completed',
        petId: crypto.randomUUID(),
        source: 'pet_page',
        outcome: 'social-network',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'publish_dialog_opened',
        petId: crypto.randomUUID(),
      }),
    ).toBeNull();
  });

  it('records the client-side image failure bucket separately', () => {
    expect(
      productDataPoint('publish_form_failed', {outcome: 'image_processing'}),
    ).toEqual({
      indexes: ['global'],
      blobs: ['publish_form_failed', '', 'image_processing', 'v1'],
      doubles: [1],
    });
  });

  it('classifies server rejections before the response body is read', () => {
    expect(publishFailureOutcomeForStatus(403)).toBe('turnstile');
    expect(publishFailureOutcomeForStatus(429)).toBe('rate_limited');
    expect(publishFailureOutcomeForStatus(400)).toBe('server');
    expect(publishFailureOutcomeForStatus(413)).toBe('server');
    expect(publishFailureOutcomeForStatus(502)).toBe('server');
    expect(publishFailureOutcomeForStatus(200)).toBe('server');
  });
});
