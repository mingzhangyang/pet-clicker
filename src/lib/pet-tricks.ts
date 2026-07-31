import type {TranslationKey} from './i18n';

/**
 * Occasional surprise animations the pet performs when it is petted, so the
 * interaction keeps a little life in it beyond the constant `:active` tilt.
 */
export const PET_TRICKS = ['hop', 'flip', 'spin', 'dash'] as const;

export type PetTrick = (typeof PET_TRICKS)[number];

/** Odds a single pet triggers a trick. */
export const TRICK_CHANCE = 0.08;

/**
 * Pity counter: after this many tricks-less pets, the next one always plays.
 * Without it an unlucky visitor could pet for a long while and never learn the
 * easter egg exists.
 */
export const TRICK_PITY_CLICKS = 40;

/**
 * Must stay in step with the `animation-duration` of each `.pet-button
 * [data-trick=…]` rule in `src/index.css` — the hook clears the attribute on a
 * timer of this length, and a mismatch either cuts the animation short or
 * blocks the next trick after it has finished.
 */
export const TRICK_DURATION_MS: Record<PetTrick, number> = {
  hop: 600,
  flip: 850,
  spin: 750,
  dash: 1_000,
};

/** Floating text shown instead of the usual "+5 Affection" during a trick. */
export const TRICK_TEXT_KEY: Record<PetTrick, TranslationKey> = {
  hop: 'game.trickHop',
  flip: 'game.trickFlip',
  spin: 'game.trickSpin',
  dash: 'game.trickDash',
};

export interface TrickState {
  clicksSinceTrick: number;
  lastTrick: PetTrick | null;
}

export const INITIAL_TRICK_STATE: TrickState = {
  clicksSinceTrick: 0,
  lastTrick: null,
};

/**
 * Decide what a single pet produces. Pure so the odds and the pity rule stay
 * testable; `random` is injectable for that reason.
 */
export function nextTrick(
  state: TrickState,
  random: () => number = Math.random,
): {state: TrickState; trick: PetTrick | null} {
  const clicks = state.clicksSinceTrick + 1;
  const won = random() < TRICK_CHANCE || clicks >= TRICK_PITY_CLICKS;

  if (!won) {
    return {
      state: {clicksSinceTrick: clicks, lastTrick: state.lastTrick},
      trick: null,
    };
  }

  // Draw from everything except the previous trick, so two in a row never look
  // like the animation simply repeated.
  const candidates = PET_TRICKS.filter((trick) => trick !== state.lastTrick);
  const trick =
    candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];

  return {
    state: {clicksSinceTrick: 0, lastTrick: trick},
    trick,
  };
}
