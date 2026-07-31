import {describe, expect, it} from 'vitest';
import type {OwnedPet, PetStatus} from '../shared/types';
import {
  hasUnseenModeration,
  parseSeenModeration,
} from '../src/lib/moderation-notice';

function pet(status: PetStatus, id = 'pet-1'): OwnedPet {
  return {
    id,
    nickname: 'Mochi',
    bio: '',
    imageUrl: '/api/my-pet/image',
    petCount: 0,
    expiresAt: null,
    location: null,
    status,
    moderationMessage: null,
  };
}

describe('unacknowledged moderation outcomes', () => {
  it('announces a decision the owner has never seen', () => {
    expect(hasUnseenModeration(pet('approved'), null)).toBe(true);
    expect(hasUnseenModeration(pet('rejected'), null)).toBe(true);
  });

  it('stays quiet once that same decision was acknowledged', () => {
    expect(
      hasUnseenModeration(pet('approved'), {
        petId: 'pet-1',
        status: 'approved',
      }),
    ).toBe(false);
  });

  it('announces again when the decision changes for the same pet', () => {
    expect(
      hasUnseenModeration(pet('rejected'), {
        petId: 'pet-1',
        status: 'approved',
      }),
    ).toBe(true);
  });

  it('does not carry read state across a replaced pet', () => {
    expect(
      hasUnseenModeration(pet('approved', 'pet-2'), {
        petId: 'pet-1',
        status: 'approved',
      }),
    ).toBe(true);
  });

  it('ignores states the owner already saw on the page', () => {
    for (const status of ['pending', 'review', 'expired'] as const) {
      expect(hasUnseenModeration(pet(status), null)).toBe(false);
    }
  });

  it('has nothing to announce without a pet', () => {
    expect(hasUnseenModeration(null, null)).toBe(false);
  });
});

describe('stored acknowledgement parsing', () => {
  it('accepts a well-formed record', () => {
    expect(parseSeenModeration({petId: 'pet-1', status: 'approved'})).toEqual({
      petId: 'pet-1',
      status: 'approved',
    });
  });

  it('rejects corrupt values rather than trusting them', () => {
    expect(parseSeenModeration(null)).toBeNull();
    expect(parseSeenModeration('approved')).toBeNull();
    expect(parseSeenModeration({petId: '', status: 'approved'})).toBeNull();
    expect(parseSeenModeration({petId: 'pet-1'})).toBeNull();
    expect(parseSeenModeration({status: 'approved'})).toBeNull();
  });
});
