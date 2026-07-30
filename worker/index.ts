import type {
  ApiError,
  ClickResponse,
  ClickSubmission,
} from '../shared/types';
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
    candidate.lng > 180
  ) {
    return null;
  }

  return {
    eventId: candidate.eventId,
    count: 1,
    lat: candidate.lat,
    lng: candidate.lng,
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
      if (url.pathname === '/api/click') {
        return await handleClick(request, env);
      }

      if (url.pathname === '/api/stream') {
        return await handleStream(request, env);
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
} satisfies ExportedHandler<Env>;
