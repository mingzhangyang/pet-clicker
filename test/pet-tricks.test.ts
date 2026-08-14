import {describe, expect, it} from 'vitest';
import {
  COMBO_EVERY,
  COMBO_WINDOW_MS,
  FEEDBACK_TEXT_KEYS,
  INITIAL_COMBO_STATE,
  INITIAL_TRICK_STATE,
  PET_TRICKS,
  TRICK_CHANCE,
  TRICK_DURATION_MS,
  TRICK_PITY_CLICKS,
  TRICK_TEXT_KEY,
  nextCombo,
  nextTrick,
  pickFeedbackTextKey,
} from '../src/lib/pet-tricks';

/** Feeds the pure reducer a fixed sequence of "random" values. */
function scriptedRandom(...values: number[]) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

describe('pet trick easter eggs', () => {
  it('stays quiet on an unlucky pet and counts toward the pity timer', () => {
    const result = nextTrick(INITIAL_TRICK_STATE, () => TRICK_CHANCE + 0.01);
    expect(result.trick).toBeNull();
    expect(result.state).toEqual({clicksSinceTrick: 1, lastTrick: null});
  });

  it('plays a trick on a lucky pet and resets the pity timer', () => {
    const result = nextTrick(
      {clicksSinceTrick: 12, lastTrick: null},
      scriptedRandom(TRICK_CHANCE - 0.01, 0),
    );
    expect(result.trick).toBe(PET_TRICKS[0]);
    expect(result.state).toEqual({
      clicksSinceTrick: 0,
      lastTrick: PET_TRICKS[0],
    });
  });

  it('guarantees a trick once the pity threshold is reached', () => {
    let state = INITIAL_TRICK_STATE;
    const unlucky = () => 0.99;

    for (let click = 1; click < TRICK_PITY_CLICKS; click += 1) {
      const result = nextTrick(state, unlucky);
      expect(result.trick).toBeNull();
      state = result.state;
    }

    const forced = nextTrick(state, unlucky);
    expect(forced.trick).not.toBeNull();
    expect(forced.state.clicksSinceTrick).toBe(0);
  });

  it('never repeats the previous trick back to back', () => {
    for (const previous of PET_TRICKS) {
      // A draw of 0.999 lands on the last candidate, the most likely place for
      // an off-by-one to hand back the excluded trick.
      for (const draw of [0, 0.5, 0.999]) {
        const result = nextTrick(
          {clicksSinceTrick: 0, lastTrick: previous},
          scriptedRandom(0, draw),
        );
        expect(result.trick).not.toBeNull();
        expect(result.trick).not.toBe(previous);
        expect(PET_TRICKS).toContain(result.trick);
      }
    }
  });

  it('describes every trick with a duration and a floating text key', () => {
    for (const trick of PET_TRICKS) {
      expect(TRICK_DURATION_MS[trick]).toBeGreaterThan(0);
      expect(TRICK_TEXT_KEY[trick]).toMatch(/^game\.trick/);
    }
  });
});

describe('feedback text variety', () => {
  it('always defers to the trick text when a trick played', () => {
    for (const trick of PET_TRICKS) {
      expect(pickFeedbackTextKey(trick, () => 0)).toBe(TRICK_TEXT_KEY[trick]);
    }
  });

  it('draws from the ordinary feedback pool when no trick played', () => {
    expect(pickFeedbackTextKey(null, () => 0)).toBe(FEEDBACK_TEXT_KEYS[0]);
    expect(pickFeedbackTextKey(null, () => 0.999)).toBe(
      FEEDBACK_TEXT_KEYS.at(-1),
    );
  });
});

describe('rapid-click combo detection', () => {
  it('does not hit before the combo threshold', () => {
    let state = INITIAL_COMBO_STATE;
    let now = 1_000;
    for (let click = 1; click < COMBO_EVERY; click += 1) {
      const result = nextCombo(state, now);
      expect(result.comboHit).toBe(false);
      expect(result.state.streak).toBe(click);
      state = result.state;
      now += 10;
    }
  });

  it('hits on every Nth click of an unbroken rapid streak', () => {
    let state = INITIAL_COMBO_STATE;
    let now = 1_000;
    let hits = 0;
    for (let click = 1; click <= COMBO_EVERY * 3; click += 1) {
      const result = nextCombo(state, now);
      if (result.comboHit) hits += 1;
      state = result.state;
      now += 10;
    }
    expect(hits).toBe(3);
  });

  it('resets the streak once a gap exceeds the combo window', () => {
    const midStreak = nextCombo(INITIAL_COMBO_STATE, 1_000);
    const afterGap = nextCombo(
      midStreak.state,
      midStreak.state.lastClickAt + COMBO_WINDOW_MS + 1,
    );
    expect(afterGap.state.streak).toBe(1);
    expect(afterGap.comboHit).toBe(false);
  });
});
