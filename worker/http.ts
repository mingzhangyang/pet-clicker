import type {ApiError} from '../shared/types';

export function jsonError(
  error: string,
  status: number,
  headers?: HeadersInit,
): Response {
  const body: ApiError = {error};
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

export function methodNotAllowed(allow: string): Response {
  return jsonError('Method not allowed', 405, {Allow: allow});
}

export function noStoreJson(value: unknown, status = 200): Response {
  return Response.json(value, {
    status,
    headers: {'Cache-Control': 'no-store'},
  });
}
