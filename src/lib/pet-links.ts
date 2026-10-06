import {DEFAULT_PET_SHARE_LANDING_SOURCE} from '../../shared/product-analytics';

export function petPageHref(petId: string): string {
  return `/pet/${encodeURIComponent(petId)}/`;
}

export function petShareUrl(origin: string, petId: string): string {
  const url = new URL(petPageHref(petId), origin);
  url.searchParams.set('ref', DEFAULT_PET_SHARE_LANDING_SOURCE);
  return url.toString();
}
