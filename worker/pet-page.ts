import type {PetSummary} from '../shared/types';
import {publicPetSummary} from './community/pet-store';
import {isFlagEnabled} from './feature-flags';
import {isUuid} from './validation';

interface PetPageMetadata {
  title: string;
  description: string;
  robots: 'noindex,follow' | 'noindex,nofollow';
  canonicalUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageType: 'image/jpeg' | 'image/png';
}

const PET_BIO_EXCERPT_LENGTH = 80;

function canonicalPetUrl(baseUrl: string, petId: string): string {
  return new URL(`/pet/${encodeURIComponent(petId)}/`, baseUrl).toString();
}

function petBioExcerpt(bio: string): string {
  const normalized = bio.replace(/\s+/gu, ' ').trim();
  const characters = Array.from(normalized);
  if (characters.length <= PET_BIO_EXCERPT_LENGTH) return normalized;
  return `${characters.slice(0, PET_BIO_EXCERPT_LENGTH - 1).join('')}…`;
}

function publicPetTitle(pet: PetSummary): string {
  const city = pet.location?.city.trim();
  return city
    ? `${pet.nickname} · ${city} | Pet Clicker`
    : `${pet.nickname} | Pet Clicker`;
}

function publicPetDescription(pet: PetSummary): string {
  const bio = petBioExcerpt(pet.bio);
  const invitation = `Send ${pet.nickname} a little affection on Pet Clicker.`;
  return bio ? `${bio} ${invitation}` : invitation;
}

export function petPageMetadata(
  baseUrl: string,
  pet: PetSummary | null,
): PetPageMetadata {
  if (!pet) {
    return {
      title: 'Pet unavailable — Pet Clicker',
      description: 'This pet is no longer public on Pet Clicker.',
      robots: 'noindex,nofollow',
      canonicalUrl: new URL('/', baseUrl).toString(),
      imageUrl: new URL('/og-card.png', baseUrl).toString(),
      imageAlt: 'Pet Clicker',
      imageType: 'image/png',
    };
  }

  return {
    title: publicPetTitle(pet),
    description: publicPetDescription(pet),
    robots: 'noindex,follow',
    canonicalUrl: canonicalPetUrl(baseUrl, pet.id),
    imageUrl: new URL(
      `/api/pets/${encodeURIComponent(pet.id)}/share-image`,
      baseUrl,
    ).toString(),
    imageAlt: `${pet.nickname}, a community pet`,
    imageType: 'image/jpeg',
  };
}

class TextHandler implements HTMLRewriterElementContentHandlers {
  constructor(private readonly value: string) {}

  element(element: Element): void {
    element.setInnerContent(this.value);
  }
}

class AttributeHandler implements HTMLRewriterElementContentHandlers {
  constructor(
    private readonly attribute: string,
    private readonly value: string,
  ) {}

  element(element: Element): void {
    element.setAttribute(this.attribute, this.value);
  }
}

export function rewritePetPage(
  shell: Response,
  metadata: PetPageMetadata,
): Response {
  return new HTMLRewriter()
    .on('title', new TextHandler(metadata.title))
    .on(
      'meta[name="description"]',
      new AttributeHandler('content', metadata.description),
    )
    .on(
      'meta[name="robots"]',
      new AttributeHandler('content', metadata.robots),
    )
    .on(
      'link[rel="canonical"]',
      new AttributeHandler('href', metadata.canonicalUrl),
    )
    .on(
      'meta[property="og:title"]',
      new AttributeHandler('content', metadata.title),
    )
    .on(
      'meta[property="og:description"]',
      new AttributeHandler('content', metadata.description),
    )
    .on(
      'meta[property="og:url"]',
      new AttributeHandler('content', metadata.canonicalUrl),
    )
    .on(
      'meta[property="og:image"]',
      new AttributeHandler('content', metadata.imageUrl),
    )
    .on(
      'meta[property="og:image:alt"]',
      new AttributeHandler('content', metadata.imageAlt),
    )
    .on(
      'meta[property="og:image:type"]',
      new AttributeHandler('content', metadata.imageType),
    )
    .on(
      'meta[name="twitter:title"]',
      new AttributeHandler('content', metadata.title),
    )
    .on(
      'meta[name="twitter:description"]',
      new AttributeHandler('content', metadata.description),
    )
    .on(
      'meta[name="twitter:image"]',
      new AttributeHandler('content', metadata.imageUrl),
    )
    .on(
      'meta[name="twitter:image:alt"]',
      new AttributeHandler('content', metadata.imageAlt),
    )
    .transform(shell);
}

export async function handlePetPage(
  request: Request,
  env: Env,
  petId: string | null,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return Response.json(
      {error: 'Method not allowed'},
      {
        status: 405,
        headers: {'Cache-Control': 'no-store', Allow: 'GET, HEAD'},
      },
    );
  }

  const pet =
    isFlagEnabled(env.COMMUNITY_PETS_ENABLED) &&
    petId &&
    isUuid(petId)
      ? await publicPetSummary(petId, env)
      : null;
  const metadata = petPageMetadata(env.PUBLIC_BASE_URL, pet);
  const shellUrl = new URL('/pet/', request.url);
  // Do not forward incoming headers (such as `If-None-Match`,
  // `If-Modified-Since`, or `Range`) to the static asset shell: a `304` or
  // `206` from `ASSETS` would fail the `shell.ok` check or hand truncated HTML
  // to `HTMLRewriter`.
  const shell = await env.ASSETS.fetch(
    new Request(shellUrl, {
      method: 'GET',
      headers: {Accept: 'text/html'},
    }),
  );
  if (!shell.ok) {
    return Response.json(
      {error: 'Pet page is unavailable'},
      {status: 503, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const rewritten = rewritePetPage(shell, metadata);
  const headers = new Headers(rewritten.headers);
  headers.delete('ETag');
  headers.delete('Last-Modified');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', metadata.robots);
  const status = pet ? 200 : 404;

  return new Response(request.method === 'HEAD' ? null : rewritten.body, {
    status,
    headers,
  });
}
