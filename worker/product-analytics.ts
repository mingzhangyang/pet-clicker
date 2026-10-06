import {
  CAMPAIGN_SOURCES,
  CLIENT_PRODUCT_EVENTS,
  PET_IMPRESSION_SOURCES,
  PET_SHARE_LANDING_SOURCES,
  PET_SHARE_OUTCOMES,
  PET_SHARE_SOURCES,
  PUBLISH_FORM_FAILURE_OUTCOMES,
  SIMPLE_CLIENT_PRODUCT_EVENTS,
  type CampaignSource,
  type PetImpressionSource,
  type PetShareLandingSource,
  type PetShareOutcome,
  type PetShareSource,
  type ProductEvent,
  type ProductMetricSubmission,
  type PublishFormFailureOutcome,
} from '../shared/product-analytics';
import {isRecord, isUuid} from './validation';

const GLOBAL_INDEX = 'global';
const SCHEMA_VERSION = 'v1';
const MAX_METRIC_BODY_BYTES = 2_048;

export interface ProductEventDetails {
  petId?: string;
  source?: string;
  outcome?: string;
  /**
   * A measured level rather than a tally -- currently only the live stream
   * connection count. It rides in `double2` so `double1` stays a plain 1 and
   * every existing `SUM(_sample_interval * double1)` keeps counting events.
   */
  gauge?: number;
}

export function productDataPoint(
  event: ProductEvent,
  details: ProductEventDetails = {},
): AnalyticsEngineDataPoint {
  return {
    indexes: [details.petId ?? GLOBAL_INDEX],
    blobs: [
      event,
      details.source ?? '',
      details.outcome ?? '',
      SCHEMA_VERSION,
    ],
    doubles: details.gauge === undefined ? [1] : [1, details.gauge],
  };
}

export function recordProductEvent(
  env: Env,
  event: ProductEvent,
  details: ProductEventDetails = {},
): void {
  env.PRODUCT_ANALYTICS.writeDataPoint(productDataPoint(event, details));
}

export function parseProductMetric(
  value: unknown,
): ProductMetricSubmission | null {
  if (!isRecord(value) || typeof value.event !== 'string') {
    return null;
  }
  if (
    !CLIENT_PRODUCT_EVENTS.includes(
      value.event as (typeof CLIENT_PRODUCT_EVENTS)[number],
    )
  ) {
    return null;
  }

  if (value.event === 'campaign_landing') {
    if (
      Object.keys(value).some((key) => key !== 'event' && key !== 'source') ||
      typeof value.source !== 'string' ||
      !CAMPAIGN_SOURCES.includes(value.source as CampaignSource)
    ) {
      return null;
    }
    return {
      event: 'campaign_landing',
      source: value.source as CampaignSource,
    };
  }

  if (value.event === 'publish_form_failed') {
    if (
      Object.keys(value).some(
        (key) => key !== 'event' && key !== 'outcome',
      ) ||
      typeof value.outcome !== 'string' ||
      !PUBLISH_FORM_FAILURE_OUTCOMES.includes(
        value.outcome as PublishFormFailureOutcome,
      )
    ) {
      return null;
    }
    return {
      event: 'publish_form_failed',
      outcome: value.outcome as PublishFormFailureOutcome,
    };
  }

  if (value.event === 'pet_impression') {
    if (
      Object.keys(value).some(
        (key) => key !== 'event' && key !== 'petId' && key !== 'source',
      ) ||
      typeof value.petId !== 'string' ||
      !isUuid(value.petId) ||
      typeof value.source !== 'string' ||
      !PET_IMPRESSION_SOURCES.includes(
        value.source as (typeof PET_IMPRESSION_SOURCES)[number],
      )
    ) {
      return null;
    }
    return {
      event: 'pet_impression',
      petId: value.petId,
      source: value.source as PetImpressionSource,
    };
  }

  if (value.event === 'pet_page_viewed') {
    if (
      Object.keys(value).some(
        (key) => key !== 'event' && key !== 'petId',
      ) ||
      typeof value.petId !== 'string' ||
      !isUuid(value.petId)
    ) {
      return null;
    }
    return {event: 'pet_page_viewed', petId: value.petId};
  }

  if (value.event === 'pet_share_landing') {
    if (
      Object.keys(value).some(
        (key) => key !== 'event' && key !== 'petId' && key !== 'source',
      ) ||
      typeof value.petId !== 'string' ||
      !isUuid(value.petId) ||
      typeof value.source !== 'string' ||
      !PET_SHARE_LANDING_SOURCES.includes(
        value.source as PetShareLandingSource,
      )
    ) {
      return null;
    }
    return {
      event: 'pet_share_landing',
      petId: value.petId,
      source: value.source as PetShareLandingSource,
    };
  }

  if (
    value.event === 'pet_share_started' ||
    value.event === 'pet_share_completed'
  ) {
    const completed = value.event === 'pet_share_completed';
    if (
      Object.keys(value).some(
        (key) =>
          key !== 'event' &&
          key !== 'petId' &&
          key !== 'source' &&
          (!completed || key !== 'outcome'),
      ) ||
      typeof value.petId !== 'string' ||
      !isUuid(value.petId) ||
      typeof value.source !== 'string' ||
      !PET_SHARE_SOURCES.includes(value.source as PetShareSource) ||
      (completed &&
        (typeof value.outcome !== 'string' ||
          !PET_SHARE_OUTCOMES.includes(value.outcome as PetShareOutcome)))
    ) {
      return null;
    }
    return completed
      ? {
          event: 'pet_share_completed',
          petId: value.petId,
          source: value.source as PetShareSource,
          outcome: value.outcome as PetShareOutcome,
        }
      : {
          event: 'pet_share_started',
          petId: value.petId,
          source: value.source as PetShareSource,
        };
  }

  if (
    Object.keys(value).some((key) => key !== 'event') ||
    !SIMPLE_CLIENT_PRODUCT_EVENTS.includes(
      value.event as (typeof SIMPLE_CLIENT_PRODUCT_EVENTS)[number],
    )
  ) {
    return null;
  }
  return {
    event: value.event as (typeof SIMPLE_CLIENT_PRODUCT_EVENTS)[number],
  };
}

function metricsOriginAllowed(request: Request): boolean {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (origin && origin !== requestUrl.origin) {
    return false;
  }
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  return (
    fetchSite === null ||
    fetchSite === 'same-origin' ||
    fetchSite === 'same-site'
  );
}

async function readLimitedText(
  request: Request,
  maximumBytes: number,
): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) {
      text += decoder.decode();
      return text;
    }
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, {stream: true});
  }
}

export async function handleProductMetric(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json(
      {error: 'Method not allowed'},
      {
        status: 405,
        headers: {'Cache-Control': 'no-store', Allow: 'POST'},
      },
    );
  }
  if (!metricsOriginAllowed(request)) {
    return Response.json(
      {error: 'Cross-origin metrics are not accepted'},
      {status: 403, headers: {'Cache-Control': 'no-store'}},
    );
  }
  if (
    !request.headers
      .get('Content-Type')
      ?.toLowerCase()
      .includes('application/json')
  ) {
    return Response.json(
      {error: 'Content-Type must be application/json'},
      {status: 415, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const contentLength = Number(request.headers.get('Content-Length'));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_METRIC_BODY_BYTES
  ) {
    return Response.json(
      {error: 'Metric payload is too large'},
      {status: 413, headers: {'Cache-Control': 'no-store'}},
    );
  }

  let value: unknown;
  try {
    const text = await readLimitedText(request, MAX_METRIC_BODY_BYTES);
    if (text === null) {
      return Response.json(
        {error: 'Metric payload is too large'},
        {status: 413, headers: {'Cache-Control': 'no-store'}},
      );
    }
    value = JSON.parse(text);
  } catch {
    return Response.json(
      {error: 'Metric payload must be valid JSON'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const metric = parseProductMetric(value);
  if (!metric) {
    return Response.json(
      {error: 'Invalid product metric'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  switch (metric.event) {
    case 'campaign_landing':
      recordProductEvent(env, metric.event, {source: metric.source});
      break;
    case 'pet_impression':
    case 'pet_share_landing':
    case 'pet_share_started':
      recordProductEvent(env, metric.event, {
        petId: metric.petId,
        source: metric.source,
      });
      break;
    case 'pet_share_completed':
      recordProductEvent(env, metric.event, {
        petId: metric.petId,
        source: metric.source,
        outcome: metric.outcome,
      });
      break;
    case 'pet_page_viewed':
      recordProductEvent(env, metric.event, {petId: metric.petId});
      break;
    case 'publish_form_failed':
      recordProductEvent(env, metric.event, {outcome: metric.outcome});
      break;
    default:
      recordProductEvent(env, metric.event);
  }
  return new Response(null, {
    status: 204,
    headers: {'Cache-Control': 'no-store'},
  });
}
