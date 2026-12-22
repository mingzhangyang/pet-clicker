export const PET_NICKNAME_MAX_LENGTH = 30;
export const PET_BIO_MAX_LENGTH = 160;

export const URL_OR_HANDLE_PATTERN =
  /(?:https?:\/\/|www\.|(?:^|\s)@[a-z0-9_]{2,})/iu;

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/u;

export type PetTextErrorReason =
  | 'empty'
  | 'too-long'
  | 'control-chars'
  | 'url-or-handle';

export type PetTextValidationResult =
  | {ok: true; value: string}
  | {ok: false; reason: PetTextErrorReason};

/**
 * Shared validation for pet nickname and bio so the upload form surfaces the
 * exact rules the Worker enforces before submitting a photo.
 */
export function validatePetText(
  value: string,
  field: 'nickname' | 'bio',
): PetTextValidationResult {
  const normalized = value.replace(/\s+/gu, ' ').trim();
  const maxLength =
    field === 'nickname' ? PET_NICKNAME_MAX_LENGTH : PET_BIO_MAX_LENGTH;

  if (field === 'nickname' && normalized.length === 0) {
    return {ok: false, reason: 'empty'};
  }
  if (normalized.length > maxLength) {
    return {ok: false, reason: 'too-long'};
  }
  if (CONTROL_CHAR_PATTERN.test(normalized)) {
    return {ok: false, reason: 'control-chars'};
  }
  if (URL_OR_HANDLE_PATTERN.test(normalized)) {
    return {ok: false, reason: 'url-or-handle'};
  }
  return {ok: true, value: normalized};
}
