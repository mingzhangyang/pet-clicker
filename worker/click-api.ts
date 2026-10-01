import type {
  ClickResponse,
  ClickSubmission,
} from '../shared/types';
import {GLOBAL_OBJECT_NAME} from './click-object';
import {jsonError, methodNotAllowed} from './http';
import {recordProductEvent} from './product-analytics';
import {enforceRateLimit} from './rate-limit';
import {readLimitedJson} from './request-body';
import {isRecord, isUuid} from './validation';

const MAX_CLICK_JSON_BYTES = 1_024;

function parseClickSubmission(value: unknown): ClickSubmission | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.eventId !== 'string' ||
    !isUuid(value.eventId) ||
    value.count !== 1 ||
    typeof value.lat !== 'number' ||
    !Number.isFinite(value.lat) ||
    value.lat < -90 ||
    value.lat > 90 ||
    typeof value.lng !== 'number' ||
    !Number.isFinite(value.lng) ||
    value.lng < -180 ||
    value.lng > 180 ||
    (value.petId !== undefined &&
      (typeof value.petId !== 'string' || !isUuid(value.petId)))
  ) return null;
  return {
    eventId: value.eventId,
    count: 1,
    lat: value.lat,
    lng: value.lng,
    ...(typeof value.petId === 'string' ? {petId: value.petId} : {}),
  };
}

export async function handleClick(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (!request.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
    return jsonError('Content-Type must be application/json', 415);
  }
  const limited =
    (await enforceRateLimit(request, env.CLICK_RATE_LIMITER, 'click', 10)) ??
    (await enforceRateLimit(
      request,
      env.CLICK_NETWORK_RATE_LIMITER,
      'click-network',
      60,
    ));
  if (limited) return limited;

  const parsed = await readLimitedJson(request, MAX_CLICK_JSON_BYTES);
  if (parsed.ok === false) {
    return parsed.reason === 'too-large'
      ? jsonError('Click request is too large', 413)
      : jsonError('Request body must be valid JSON', 400);
  }
  const click = parseClickSubmission(parsed.value);
  if (!click) return jsonError('Invalid click payload', 400);

  const event = await env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).recordClick(click);
  const petClicks = event.petClicks;
  recordProductEvent(env, 'pet_click_accepted', {
    ...(petClicks !== undefined && click.petId ? {petId: click.petId} : {}),
  });
  const response: ClickResponse = {
    success: true,
    globalClicks: event.globalClicks,
    ...(petClicks !== undefined ? {petClicks} : {}),
    ...(event.mapSequence ? {mapSequence: event.mapSequence} : {}),
  };
  return Response.json(response, {headers: {'Cache-Control': 'no-store'}});
}

export function handleStream(request: Request, env: Env): Response | Promise<Response> {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return jsonError('Expected a WebSocket upgrade', 426, {Upgrade: 'websocket'});
  }
  return env.PET_CLICKER.getByName(GLOBAL_OBJECT_NAME).fetch(request);
}
