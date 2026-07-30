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
  handlePetUpload,
  handlePublicPetImage,
  handleRandomPet,
  handleReviewImage,
  handleReviewResolution,
  handleReviewSession,
  incrementPetCount,
  processModerationMessage,
} from './community';
import {PetClicker} from './pet-clicker';

export {PetClicker};

const GLOBAL_OBJECT_NAME = 'global-v1';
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse('Request body must be valid JSON', 400);
  }

  const click = parseClickSubmission(body);
  if (!click) {
    return errorResponse('Invalid click payload', 400);
  }

  const event = await env.PET_CLICKER.getByName(
    GLOBAL_OBJECT_NAME,
  ).recordClick(click);

  const clickResponse: ClickResponse = {
    success: true,
    globalClicks: event.globalClicks,
  };

  if (click.petId) {
    try {
      clickResponse.petClicks = await incrementPetCount(click.petId, env);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'pet_count_increment_failed',
          petId: click.petId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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

      if (url.pathname === '/api/stream') {
        return await handleStream(request, env);
      }

      if (url.pathname === '/api/pets') {
        return await handlePetUpload(request, env);
      }

      if (url.pathname === '/api/pets/random') {
        return await handleRandomPet(request, env);
      }

      if (url.pathname === '/api/my-pet') {
        return await handleMyPet(request, env);
      }

      if (url.pathname === '/api/my-pet/image') {
        return await handleMyPetImage(request, env);
      }

      if (url.pathname === '/api/review/session') {
        return await handleReviewSession(request, env);
      }

      if (url.pathname === '/api/review/image') {
        return await handleReviewImage(request, env);
      }

      if (url.pathname === '/api/review/resolve') {
        return await handleReviewResolution(request, env);
      }

      const imageMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)\/image$/iu,
      );
      if (imageMatch && UUID_PATTERN.test(imageMatch[1])) {
        return await handlePublicPetImage(request, env, imageMatch[1]);
      }

      const reportMatch = url.pathname.match(
        /^\/api\/pets\/([0-9a-f-]+)\/report$/iu,
      );
      if (reportMatch && UUID_PATTERN.test(reportMatch[1])) {
        return await handlePetReport(request, env, reportMatch[1]);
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
    _controller: ScheduledController,
    env: Env,
  ): Promise<void> {
    const deleted = await cleanupExpiredPets(env);
    console.log(
      JSON.stringify({
        level: 'info',
        message: 'pet_cleanup_complete',
        deleted,
      }),
    );
  },
} satisfies ExportedHandler<Env, ModerationQueueMessage>;
