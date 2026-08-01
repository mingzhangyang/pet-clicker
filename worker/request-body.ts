export type LimitedJsonResult =
  | {ok: true; value: unknown}
  | {ok: false; reason: 'invalid' | 'too-large'};

/**
 * Reads a deliberately small JSON body without trusting Content-Length.
 *
 * Content-Length is only a fast rejection: clients can omit it or use a
 * chunked body, so the stream itself remains the source of truth.
 */
export async function readLimitedJson(
  request: Request,
  maximumBytes: number,
): Promise<LimitedJsonResult> {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (!Number.isFinite(declaredBytes) || declaredBytes > maximumBytes) {
      return {ok: false, reason: 'too-large'};
    }
  }

  if (!request.body) {
    return {ok: false, reason: 'invalid'};
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = '';

  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) {
        text += decoder.decode();
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        return {ok: false, reason: 'too-large'};
      }
      text += decoder.decode(value, {stream: true});
    }
  } catch {
    return {ok: false, reason: 'invalid'};
  }

  try {
    return {ok: true, value: JSON.parse(text) as unknown};
  } catch {
    return {ok: false, reason: 'invalid'};
  }
}
