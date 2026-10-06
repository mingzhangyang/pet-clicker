import {describe, expect, it} from 'vitest';
import {petPageHref, petShareUrl} from '../src/lib/pet-links';

describe('pet links', () => {
  it('keeps navigation clean and gives shared links only the fixed attribution ref', () => {
    const petId = '659407d6-a2d6-44b6-bf86-86d86b8c8161';

    expect(petPageHref(petId)).toBe(
      '/pet/659407d6-a2d6-44b6-bf86-86d86b8c8161/',
    );
    expect(petShareUrl('https://petclicker.app/', petId)).toBe(
      'https://petclicker.app/pet/659407d6-a2d6-44b6-bf86-86d86b8c8161/?ref=share',
    );
  });

  it('encodes the path segment instead of letting an id change the route shape', () => {
    expect(petPageHref('pet/with/slashes')).toBe(
      '/pet/pet%2Fwith%2Fslashes/',
    );
  });
});
