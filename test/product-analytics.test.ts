import {describe, expect, it} from 'vitest';
import {
  parseProductMetric,
  productDataPoint,
} from '../worker/product-analytics';
import {
  CAMPAIGN_SOURCES,
  PET_SHARE_LANDING_SOURCES,
  campaignSourceFromSearch,
  petShareLandingSourceFromSearch,
  publishFailureOutcomeForStatus,
} from '../shared/product-analytics';

describe('product analytics event schema', () => {
  it('accepts aggregate milestone events without allowing identifiers or arbitrary totals', () => {
    for (const event of [
      'global_milestone_viewed',
      'global_milestone_share_started',
      'global_milestone_share_completed',
    ]) {
      expect(parseProductMetric({event})).toEqual({event});
      expect(parseProductMetric({event, visitorId: 'a-browser'})).toBeNull();
      expect(parseProductMetric({event, count: 1_000_000})).toBeNull();
    }
  });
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
      productDataPoint('pet_share_landing', {
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'share',
      }),
    ).toEqual({
      indexes: ['659407d6-a2d6-44b6-bf86-86d86b8c8161'],
      blobs: ['pet_share_landing', 'share', '', 'v1'],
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

  it('carries the connection gauge beside the counter, not instead of it', () => {
    // double1 stays 1 so every existing SUM(_sample_interval * double1) keeps
    // counting events; the level rides in double2 where MAX can read it.
    expect(
      productDataPoint('stream_connections', {
        source: 'connect',
        gauge: 1_204,
      }),
    ).toEqual({
      indexes: ['global'],
      blobs: ['stream_connections', 'connect', '', 'v1'],
      doubles: [1, 1_204],
    });
    // An empty object is a real reading, not a missing one.
    expect(
      productDataPoint('stream_connections', {source: 'disconnect', gauge: 0}),
    ).toEqual({
      indexes: ['global'],
      blobs: ['stream_connections', 'disconnect', '', 'v1'],
      doubles: [1, 0],
    });
  });

  it('refuses a connection gauge submitted by a browser', () => {
    // The gauge is a server measurement. Nothing a client posts may land in it.
    expect(parseProductMetric({event: 'stream_connections'})).toBeNull();
    expect(
      parseProductMetric({event: 'stream_connections', gauge: 99_999}),
    ).toBeNull();
  });

  it('accepts only the documented client payload shapes', () => {
    expect(parseProductMetric({event: 'map_viewed'})).toEqual({
      event: 'map_viewed',
    });
    expect(parseProductMetric({event: 'fact_card_unlocked'})).toEqual({
      event: 'fact_card_unlocked',
    });
    expect(parseProductMetric({event: 'fact_collection_opened'})).toEqual({
      event: 'fact_collection_opened',
    });
    expect(parseProductMetric({event: 'fact_source_opened'})).toEqual({
      event: 'fact_source_opened',
    });
    expect(
      parseProductMetric({event: 'campaign_landing', source: 'v2ex'}),
    ).toEqual({event: 'campaign_landing', source: 'v2ex'});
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
        event: 'pet_share_landing',
        petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
        source: 'share',
      }),
    ).toEqual({
      event: 'pet_share_landing',
      petId: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      source: 'share',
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
        event: 'fact_card_unlocked',
        cardId: 'cat-slow-blink',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({event: 'campaign_landing', source: 'newsletter'}),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'campaign_landing',
        source: 'v2ex',
        referrer: 'https://example.com/private-path',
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
        event: 'pet_share_landing',
        petId: crypto.randomUUID(),
        source: 'newsletter',
      }),
    ).toBeNull();
    expect(
      parseProductMetric({
        event: 'pet_share_landing',
        petId: crypto.randomUUID(),
        source: 'share',
        referrer: 'https://example.com/private',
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

  it('recognizes only allowlisted campaign query values', () => {
    expect(campaignSourceFromSearch('?utm_source=reddit_playmygame')).toBe(
      'reddit_playmygame',
    );
    expect(
      campaignSourceFromSearch('?utm_source=v2ex&utm_campaign=launch'),
    ).toBe('v2ex');
    expect(campaignSourceFromSearch('?utm_source=newsletter')).toBeNull();
    expect(campaignSourceFromSearch('?utm_source=')).toBeNull();
    expect(CAMPAIGN_SOURCES).toHaveLength(8);
  });

  it('recognizes only the fixed pet-share landing ref', () => {
    expect(petShareLandingSourceFromSearch('?ref=share')).toBe('share');
    expect(
      petShareLandingSourceFromSearch('?ref=share&utm_source=v2ex'),
    ).toBe('share');
    expect(petShareLandingSourceFromSearch('?ref=newsletter')).toBeNull();
    expect(petShareLandingSourceFromSearch('?ref=')).toBeNull();
    expect(PET_SHARE_LANDING_SOURCES).toEqual(['share']);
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
