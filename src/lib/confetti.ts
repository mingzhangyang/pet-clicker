import type confetti from 'canvas-confetti';

const LEVEL_UP_BURST: confetti.Options = {
  particleCount: 100,
  spread: 70,
  origin: {y: 0.6},
  colors: ['#ffb7b2', '#ff9a9e', '#fecfef'],
};

/**
 * The cannon behind the level-up burst.
 *
 * canvas-confetti's default export animates inside a Worker built from a
 * `blob:` URL. The site sets no `worker-src`, so the browser falls back to
 * `script-src 'self' https://challenges.cloudflare.com …`, which does not admit
 * `blob:`, and every level-up was reported as a Content-Security-Policy
 * violation. Opening the policy to blob workers to buy a decoration is the
 * wrong trade, so this instance renders on the main thread instead: one burst
 * of a hundred particles, already behind a reduced-motion check.
 *
 * Memoized because each instance creates and keeps a canvas of its own.
 */
let cannon: Promise<confetti.CreateTypes> | null = null;

/** Fires the level-up burst, unless the visitor asked for less motion. */
export function fireLevelUpConfetti(): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  cannon ??= import('canvas-confetti').then((module) =>
    module.default.create(undefined, {resize: true, useWorker: false}),
  );
  // A burst nobody asked for is not worth surfacing when it fails to load.
  void cannon.then((fire) => fire(LEVEL_UP_BURST)).catch(() => undefined);
}
