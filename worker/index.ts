import type {
  ApiError,
  ClickResponse,
  ClickSubmission,
  ModerationQueueMessage,
} from '../shared/types';
import {
  cleanupExpiredPets,
  communityConfig,
  handleMyPet,
  handleMyPetImage,
  handlePetReport,
  handlePetShareImage,
  handlePetMap,
  handlePetUpload,
  handlePublicPetDetail,
  handlePublicPetImage,
  handleRandomPet,
  handleReviewImage,
  handleReviewResolution,
  handleReviewSession,
  processModerationMessage,
  reconcileOrphanPetImages,
} from './community';
import {GLOBAL_OBJECT_NAME} from './click-object';
import {handleLocationResolve} from './locations';
import {PetClicker} from './pet-clicker';
import {
  handleProductMetric,
  recordProductEvent,
} from './product-analytics';
import {sendWeeklyProductReport} from './product-report';
import {capturePetStatsMonthly} from './pet-stats';
import {handlePetPage} from './pet-page';
import {readLimitedJson} from './request-body';

export {PetClicker};

const VISITOR_HEADER = 'X-Pet-Visitor-Id';
const CLEANUP_CRON = '17 3 * * *';
const WEEKLY_REPORT_CRON = '0 13 * * MON';
// Runs after the nightly cleanup so the census counts a settled table.
const MONTHLY_STATS_CRON = '7 4 1 * *';
const MODERATION_DLQ = 'pet-moderation-dlq';
const MAX_CLICK_JSON_BYTES = 1_024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(error: string, status: number, headers?: HeadersInit) {
  const body: ApiError = {error};
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

type RateLimitCategory =
  | 'click'
  | 'click-network'
  | 'upload'
  | 'report'
  | 'location'
  | 'metrics'
  | 'browse'
  | 'map'
  | 'share-image'
  | 'stream'
  | 'image'
  | 'private-read'
  | 'public-detail';

async function rateLimitKey(
  request: Request,
  category: RateLimitCategory,
): Promise<string | null> {
  const visitorId = request.headers.get(VISITOR_HEADER);
  if (category === 'click' && visitorId && !UUID_PATTERN.test(visitorId)) {
    return null;
  }

  const identity =
    category === 'click' && visitorId
      ? `visitor:${visitorId}`
      : `network:${request.headers.get('CF-Connecting-IP') ?? 'unknown'}`;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${category}:${identity}`),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

async function enforceRateLimit(
  request: Request,
  limiter: RateLimit,
  category: RateLimitCategory,
  retryAfter: 10 | 60,
): Promise<Response | null> {
  const key = await rateLimitKey(request, category);
  if (!key) {
    return errorResponse('Invalid visitor identity', 400);
  }

  try {
    const {success} = await limiter.limit({key});
    if (success) {
      return null;
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'rate_limiter_failed',
        category,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return errorResponse('Request protection is temporarily unavailable', 503, {
      'Retry-After': String(retryAfter),
    });
  }

  console.warn(
    JSON.stringify({
      level: 'warn',
      message: 'request_rate_limited',
      category,
    }),
  );
  return errorResponse('Too many requests. Try again shortly.', 429, {
    'Retry-After': String(retryAfter),
  });
}

function parseClickSubmission(value: unknown): ClickSubmission | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.eventId !== 'string' ||
    !UUID_PATTERN.test(candidate.eventId) ||
    candidate.count !== 1 ||
    typeof candidate.lat !== 'number' ||
    !Number.isFinite(candidate.lat) ||
    candidate.lat < -90 ||
    candidate.lat > 90 ||
    typeof candidate.lng !== 'number' ||
    !Number.isFinite(candidate.lng) ||
    candidate.lng < -180 ||
    candidate.lng > 180 ||
    (candidate.petId !== undefined &&
      (typeof candidate.petId !== 'string' ||
        !UUID_PATTERN.test(candidate.petId)))
  ) {
    return null;
  }

  return {
    eventId: candidate.eventId,
    count: 1,
    lat: candidate.lat,
    lng: candidate.lng,
    ...(typeof candidate.petId === 'string' &&
    UUID_PATTERN.test(candidate.petId)
      ? {petId: candidate.petId}
      : {}),
  };
}

async function handleClick(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') {
    return errorResponse('Method not allowed', 405, {Allow: 'POST'});
  }

  if (
    !request.headers
      .get('Content-Type')
      ?.toLowerCase()
      .includes('application/json')
  ) {
    return errorResponse('Content-Type must be application/json', 415);
  }

  // Two limits, both of which have to pass. The per-visitor one is keyed on a
  // header the client chooses, so on its own a fresh UUID per request buys
  // unlimited clicks against the single global Durable Object. The network limit
  // is the one that cannot be rotated away; it is set wide enough that a shared
  // NAT stays under it.
  const limited =
    (await enforceRateLimit(request, env.CLICK_RATE_LIMITER, 'click', 10)) ??
    (await enforceRateLimit(
      request,
      env.CLICK_NETWORK_RATE_LIMITER,
      'click-network',
      60,
    ));
  if (limited) {
    return limited;
  }

  const parsed = await readLimitedJson(request, MAX_CLICK_JSON_BYTES);
  if (parsed.ok === false) {
    return parsed.reason === 'too-large'
      ? errorResponse('Click request is too large', 413)
      : errorResponse('Request body must be valid JSON', 400);
  }

  const click = parseClickSubmission(parsed.value);
  if (!click) {
    return errorResponse('Invalid click payload', 400);
  }

  // Per-pet counts are buffered in the Durable Object and flushed to D1 on an
  // alarm, so no D1 write happens on the click path.
  const event = await env.PET_CLICKER.getByName(
    GLOBAL_OBJECT_NAME,
  ).recordClick(click);
  const petClicks = event.petClicks;
  recordProductEvent(env, 'pet_click_accepted', {
    ...(petClicks !== undefined && click.petId ? {petId: click.petId} : {}),
  });
  const clickResponse: ClickResponse = {
    success: true,
    globalClicks: event.globalClicks,
    ...(petClicks !== undefined ? {petClicks} : {}),
  };

  return Response.json(clickResponse, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}

function handleStream(request: Request, env: Env): Response | Promise<Response> {
  if (request.method !== 'GET') {
    return errorResponse('Method not allowed', 405, {Allow: 'GET'});
  }

  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return errorResponse('Expected a WebSocket upgrade', 426, {
      Upgrade: 'websocket',
    });
  }

  return env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).fetch(request);
}

/**
 * Last stop for a moderation message that exhausted its retries. The pet is still
 * `pending`, so without this it would sit unreviewed until the cleanup sweep
 * deleted it a week later and its owner would never learn why.
 *
 * Every message is acked, including ones the alert could not cover: a dead letter
 * queue that retries its own failures is just a slower leak. The log line is the
 * durable record.
 */
async function drainModerationDlq(
  batch: MessageBatch<ModerationQueueMessage>,
  env: Env,
): Promise<void> {
  const petIds: string[] = [];
  for (const message of batch.messages) {
    if (UUID_PATTERN.test(message.body.petId)) {
      petIds.push(message.body.petId);
    }
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'moderation_message_dead_lettered',
        queueMessageId: message.id,
        petId: message.body.petId,
        type: message.body.type,
      }),
    );
    message.ack();
  }

  if (petIds.length === 0) {
    return;
  }

  const list = petIds.join('\n');
  try {
    await env.REVIEW_EMAIL.send({
      to: env.REVIEW_DESTINATION,
      from: {email: env.REVIEW_SENDER, name: 'Pet Clicker Review'},
      subject: `Moderation failed for ${petIds.length} pet submission(s)`,
      text:
        'These pets could not be moderated after every retry and are still ' +
        `waiting:\n\n${list}\n\nThey stay unpublished and are deleted by the ` +
        'cleanup sweep within seven days unless someone intervenes.',
      html:
        '<h1>Moderation failed</h1><p>These pets could not be moderated after ' +
        `every retry and are still waiting:</p><pre>${list}</pre>` +
        '<p>They stay unpublished and are deleted by the cleanup sweep within ' +
        'seven days unless someone intervenes.</p>',
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'moderation_dlq_alert_failed',
        pets: petIds.length,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    try {
      if (url.pathname === '/api/config' && request.method === 'GET') {
        return Response.json(communityConfig(env), {
          headers: {'Cache-Control': 'no-store'},
        });
      }

      if (url.pathname === '/api/click') {
        return await handleClick(request, env);
      }

      if (url.pathname === '/api/metrics') {
        if (request.method === 'POST') {
          const limited = await enforceRateLimit(
            request,
            env.METRICS_RATE_LIMITER,
            'metrics',
            60,
          );
          if (limited) {
            return limited;
          }
        }
        return await handleProductMetric(request, env);
      }

      if (url.pathname === '/api/stream') {
        const limited = await enforceRateLimit(
          request,
          env.STREAM_RATE_LIMITER,
          'stream',
          60,
        );
        if (limited) {
          return limited;
        }
        return await handleStream(request, env);
      }

      if (url.pathname === '/api/locations/resolve') {
        if (request.method === 'POST') {
          const limited = await enforceRateLimit(
            request,
            env.LOCATION_RATE_LIMITER,
            'location',
            60,
          );
          if (limited) return limited;
        }
        return await handleLocationResolve(request, env);
      }

      if (url.pathname === '/api/pets') {
        if (request.method === 'POST') {
          const limited = await enforceRateLimit(
            request,
            env.UPLOAD_RATE_LIMITER,
            'upload',
            60,
          );
          if (limited) {
            return limited;
          }
        }
        return await handlePetUpload(request, env);
      }

      if (url.pathname === '/api/pets/random') {
        const limited = await enforceRateLimit(
          request,
          env.BROWSE_RATE_LIMITER,
          'browse',
          60,
        );
        if (limited) {
          return limited;
        }
        return await handleRandomPet(request, env);
      }

      if (url.pathname === '/api/pets/map') {
        const limited = await enforceRateLimit(
          request,
          env.MAP_RATE_LIMITER,
          'map',
          60,
        );
        if (limited) {
          return limited;
        }
        return await handlePetMap(request, env, ctx);
      }

      if (url.pathname === '/api/my-pet') {
        const limited = await enforceRateLimit(
          request,
          env.PRIVATE_READ_RATE_LIMITER,
          'private-read',
          60,
        );
        if (limited) return limited;
        return await handleMyPet(request, env);
      }

      if (url.pathname === '/api/my-pet/image') {
        const limited = await enforceRateLimit(
          request,
          env.PRIVATE_READ_RATE_LIMITER,
          'private-read',
          60,
        );
        if (limited) return limited;
        return await handleMyPetImage(request, env);
      }

      if (url.pathname === '/api/review/session') {
        const limited = await enforceRateLimit(
          request,
          env.PRIVATE_READ_RATE_LIMITER,
          'private-read',
          60,
        );
        if (limited) return limited;
        return await handleReviewSession(request, env);
      }

      if (url.pathname === '/api/review/image') {
        const limited = await enforceRateLimit(
          request,
          env.PRIVATE_READ_RATE_LIMITER,
          'private-read',
          60,
        );
        if (limited) return limited;
        return await handleReviewImage(request, env);
      }

      if (url.pathname === '/api/review/resolve') {
        const limited = await enforceRateLimit(
          request,
          env.PRIVATE_READ_RATE_LIMITER,
          'private-read',
          60,
        );
        if (limited) return limited;
        return await handleReviewResolution(request, env);
      }

      const imageMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)\/image$/iu,
      );
      if (imageMatch && UUID_PATTERN.test(imageMatch[1])) {
        const limited = await enforceRateLimit(
          request,
          env.IMAGE_RATE_LIMITER,
          'image',
          60,
        );
        if (limited) {
          return limited;
        }
        return await handlePublicPetImage(request, env, imageMatch[1], ctx);
      }

      const shareImageMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)\/share-image$/iu,
      );
      if (shareImageMatch && UUID_PATTERN.test(shareImageMatch[1])) {
        const limited = await enforceRateLimit(
          request,
          env.SHARE_IMAGE_RATE_LIMITER,
          'share-image',
          60,
        );
        if (limited) {
          return limited;
        }
        return await handlePetShareImage(request, env, shareImageMatch[1], ctx);
      }

      const petDetailMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)$/iu,
      );
      if (petDetailMatch && UUID_PATTERN.test(petDetailMatch[1])) {
        const limited = await enforceRateLimit(
          request,
          env.PUBLIC_DETAIL_RATE_LIMITER,
          'public-detail',
          60,
        );
        if (limited) return limited;
        return await handlePublicPetDetail(request, env, petDetailMatch[1]);
      }

      const reportMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)\/report$/iu,
      );
      if (reportMatch && UUID_PATTERN.test(reportMatch[1])) {
        if (request.method === 'POST') {
          const limited = await enforceRateLimit(
            request,
            env.REPORT_RATE_LIMITER,
            'report',
            60,
          );
          if (limited) {
            return limited;
          }
        }
        return await handlePetReport(request, env, reportMatch[1]);
      }

      if (url.pathname.startsWith('/pet/')) {
        const limited = await enforceRateLimit(
          request,
          env.PUBLIC_DETAIL_RATE_LIMITER,
          'public-detail',
          60,
        );
        if (limited) return limited;
        const pageMatch = url.pathname.match(
          /^\/pet\/([0-9a-f-]+)\/?$/iu,
        );
        return await handlePetPage(request, env, pageMatch?.[1] ?? null);
      }

      return errorResponse('Not found', 404);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'request_failed',
          method: request.method,
          path: url.pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return errorResponse('Internal server error', 500);
    }
  },

  async queue(
    batch: MessageBatch<ModerationQueueMessage>,
    env: Env,
  ): Promise<void> {
    if (batch.queue === MODERATION_DLQ) {
      await drainModerationDlq(batch, env);
      return;
    }

    for (const message of batch.messages) {
      try {
        await processModerationMessage(message.body, env);
        message.ack();
      } catch (error) {
        console.error(
          JSON.stringify({
            level: 'error',
            message: 'moderation_queue_failed',
            queueMessageId: message.id,
            petId: message.body.petId,
            attempt: message.attempts,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        message.retry({
          delaySeconds: Math.min(30 * 2 ** message.attempts, 15 * 60),
        });
      }
    }
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
  ): Promise<void> {
    if (controller.cron === CLEANUP_CRON) {
      const deleted = await cleanupExpiredPets(env);
      const orphanImagesDeleted = await reconcileOrphanPetImages(env);
      console.log(
        JSON.stringify({
          level: 'info',
          message: 'pet_cleanup_complete',
          deleted,
          orphanImagesDeleted,
        }),
      );
      return;
    }
    if (controller.cron === MONTHLY_STATS_CRON) {
      const census = await capturePetStatsMonthly(env, controller.scheduledTime);
      console.log(
        JSON.stringify({
          level: 'info',
          message: 'pet_stats_monthly_captured',
          ...census,
        }),
      );
      return;
    }
    if (controller.cron === WEEKLY_REPORT_CRON) {
      await sendWeeklyProductReport(env, controller.scheduledTime);
      console.log(
        JSON.stringify({
          level: 'info',
          message: 'weekly_product_report_sent',
          scheduledTime: controller.scheduledTime,
        }),
      );
      return;
    }
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'unknown_cron_trigger',
        cron: controller.cron,
      }),
    );
  },
} satisfies ExportedHandler<Env, ModerationQueueMessage>;
