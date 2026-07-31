import {describe, expect, it} from 'vitest';
import {
  INITIAL_TRICK_STATE,
  PET_TRICKS,
  TRICK_CHANCE,
  TRICK_DURATION_MS,
  TRICK_PITY_CLICKS,
  TRICK_TEXT_KEY,
  nextTrick,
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
