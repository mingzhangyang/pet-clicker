const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 15_000;

/**
 * Backoff for the shared-counter socket, jittered.
 *
 * Every socket in the app connects to the same global Durable Object, so a
 * deploy or an eviction drops all of them in the same instant. Plain exponential
 * backoff would then bring them all back in lockstep and hit that one object in
 * waves; spreading each attempt over the back half of its window breaks up the
 * herd without making a single client noticeably slower to recover.
 */
export function reconnectDelay(attempt: number): number {
  const capped = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  return capped / 2 + Math.random() * (capped / 2);
}
