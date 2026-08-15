import type {OwnedPet} from '../../shared/types';
import type {TranslationKey, TranslationParams} from './i18n';

type Translate = (key: TranslationKey, params?: TranslationParams) => string;
type FormatDate = (value: string | number | Date) => string;

export function statusCopy(
  pet: OwnedPet,
  t: Translate,
  formatDate: FormatDate,
): string {
  switch (pet.status) {
    case 'pending':
      return t('game.status.pending');
    case 'review':
      return t('game.status.review');
    case 'rejected':
      return pet.moderationMessage || t('game.status.rejected');
    case 'expired':
      return t('game.status.expired');
    case 'approved':
      return pet.expiresAt
        ? t('game.status.publicUntil', {date: formatDate(pet.expiresAt)})
        : t('game.status.approved');
  }
}

/**
 * The two lines the review-result modal shows.
 *
 * A decided pet leads with the verdict and follows with the specifics: how long
 * it stays public, or the moderator's own note where they left one. Any other
 * status has no verdict to announce, so the status line is the whole message.
 */
export function moderationNoticeCopy(
  pet: OwnedPet | null,
  t: Translate,
  formatDate: FormatDate,
): {headline: string; detail?: string} {
  if (!pet) {
    return {headline: t('notice.noPet')};
  }
  if (pet.status === 'approved') {
    return {
      headline: t('notice.approvedToast'),
      detail: pet.expiresAt
        ? t('game.status.publicUntil', {date: formatDate(pet.expiresAt)})
        : undefined,
    };
  }
  if (pet.status === 'rejected') {
    return {
      headline: t('notice.rejectedToast'),
      detail: pet.moderationMessage ?? undefined,
    };
  }
  return {headline: statusCopy(pet, t, formatDate)};
}

// The status line outlives the moment it was set: a visitor can read it, then
// switch languages. Keeping the translation keys instead of the finished
// sentence lets the message follow the interface.
export interface CommunityMessage {
  keys: TranslationKey[];
  params?: TranslationParams;
}

export function keyMessage(
  keys: TranslationKey | TranslationKey[],
  params?: TranslationParams,
): CommunityMessage {
  return {keys: Array.isArray(keys) ? keys : [keys], params};
}

export function communityMessageText(
  message: CommunityMessage,
  t: Translate,
): string {
  return message.keys.map((key) => t(key, message.params)).join(' ');
}
