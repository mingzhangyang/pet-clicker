import {describe, expect, it} from 'vitest';
import {petPageMetadata, rewritePetPage} from '../worker/pet-page';

describe('Pet page', () => {
  it('builds safe noindex metadata for public and unavailable pet pages', async () => {
    const publicMetadata = petPageMetadata('https://example.com', {
      id: '659407d6-a2d6-44b6-bf86-86d86b8c8161',
      nickname: 'Mochi <script>"',
      bio: 'A pet.',
      imageUrl:
        '/api/pets/659407d6-a2d6-44b6-bf86-86d86b8c8161/image',
      petCount: 4,
      expiresAt: '2026-08-30T00:00:00.000Z',
      location: null,
    });
    expect(publicMetadata).toEqual({
      title: 'Meet Mochi <script>" on Pet Clicker',
      description: 'Send Mochi <script>" a little affection on Pet Clicker.',
      robots: 'noindex,follow',
      canonicalUrl:
        'https://example.com/pet/659407d6-a2d6-44b6-bf86-86d86b8c8161/',
      imageUrl:
        'https://example.com/api/pets/659407d6-a2d6-44b6-bf86-86d86b8c8161/share-image',
      imageAlt: 'Mochi <script>", a community pet',
      imageType: 'image/jpeg',
    });

    expect(petPageMetadata('https://example.com', null)).toMatchObject({
      title: 'Pet unavailable — Pet Clicker',
      robots: 'noindex,nofollow',
      canonicalUrl: 'https://example.com/',
      imageType: 'image/png',
    });

    const rewritten = rewritePetPage(
      new Response(
        '<html><head><title>Default</title><meta property="og:title" content="Default"></head></html>',
        {headers: {'Content-Type': 'text/html'}},
      ),
      publicMetadata,
    );
    const html = await rewritten.text();
    expect(html).toContain('Meet Mochi &lt;script&gt;" on Pet Clicker');
    expect(html).toContain(
      'content="Meet Mochi <script>&quot; on Pet Clicker"',
    );
    expect(html).not.toContain(
      'content="Meet Mochi <script>" on Pet Clicker"><script>',
    );
  });


});

