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

/**
 * A small rotation of ordinary (non-trick) feedback lines, so a petting burst
 * doesn't repeat the exact same "+5 Affection" over and over. Kept the same
 * size as `PET_TRICKS` on purpose -- a handful of variants, not an
 * essay-length dictionary, matches the project's existing "small, fixed set"
 * convention.
 */
export const FEEDBACK_TEXT_KEYS: readonly TranslationKey[] = [
  'game.affectionGain',
  'game.feedbackSweet',
  'game.feedbackHappy',
  'game.feedbackWarm',
  'game.feedbackGlad',
];

/**
 * Picks the floating text for one click. Pure, with an injectable `random`,
 * for the same testability reason as `nextTrick`.
 */
export function pickFeedbackTextKey(
  trick: PetTrick | null,
  random: () => number = Math.random,
): TranslationKey {
  if (trick) return TRICK_TEXT_KEY[trick];
  const index = Math.floor(random() * FEEDBACK_TEXT_KEYS.length);
  return FEEDBACK_TEXT_KEYS[Math.min(FEEDBACK_TEXT_KEYS.length - 1, index)];
}

/** A click counts toward a combo if it lands within this long of the last one. */
export const COMBO_WINDOW_MS = 450;

/** Every Nth click in an unbroken rapid streak gets the bigger flourish. */
export const COMBO_EVERY = 5;
export const COMBO_MILESTONES: readonly number[] = [50, 100];

export interface ComboState {
  streak: number;
  lastClickAt: number;
}

export const INITIAL_COMBO_STATE: ComboState = {streak: 0, lastClickAt: 0};

/**
 * Tracks rapid-fire clicking so a quick burst gets an escalated flourish
 * instead of looking identical to a single slow pet. Pure and clock-injected
 * so the window boundary is testable without fake timers.
 */
export function nextCombo(
  state: ComboState,
  now: number,
): {state: ComboState; comboHit: boolean; milestone: number | null} {
  const withinWindow = now - state.lastClickAt < COMBO_WINDOW_MS;
  const streak = withinWindow ? state.streak + 1 : 1;
  return {
    state: {streak, lastClickAt: now},
    comboHit: streak > 0 && streak % COMBO_EVERY === 0,
    milestone: COMBO_MILESTONES.includes(streak) ? streak : null,
  };
}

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
    candidates[
      Math.min(candidates.length - 1, Math.floor(random() * candidates.length))
    ];

  return {
    state: {clicksSinceTrick: 0, lastTrick: trick},
    trick,
  };
}
