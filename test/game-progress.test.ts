import {describe, expect, it} from 'vitest';
import {parseGameProgress} from '../src/hooks/useGameProgress';

describe('local game progress', () => {
  it('accepts valid versioned progress', () => {
    expect(
      parseGameProgress({version: 1, level: 8, affection: 45}),
    ).toEqual({version: 1, level: 8, affection: 45});
  });

  it('normalizes corrupt or unsupported values', () => {
    expect(parseGameProgress(null)).toEqual({
      version: 1,
      level: 1,
      affection: 0,
    });
    expect(
      parseGameProgress({version: 1, level: -5, affection: 103}),
    ).toEqual({version: 1, level: 1, affection: 95});
    expect(
      parseGameProgress({version: 1, level: 2, affection: 18}),
    ).toEqual({version: 1, level: 2, affection: 15});
  });
});
