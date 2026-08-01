import type {CommunityConfig} from '../../shared/types';
import {isFlagEnabled} from '../feature-flags';
import {jsonError} from '../http';

export function isCommunityEnabled(env: Env): boolean {
  return isFlagEnabled(env.COMMUNITY_PETS_ENABLED);
}

/** Automated pre-screening; disabled submissions go to human review. */
export function isAiModerationEnabled(env: Env): boolean {
  return isFlagEnabled(env.AI_MODERATION_ENABLED);
}

export function requireCommunity(env: Env): Response | null {
  return isCommunityEnabled(env)
    ? null
    : jsonError('Community pets are not available', 503);
}

export function communityConfig(env: Env): CommunityConfig {
  return {
    communityEnabled: isCommunityEnabled(env),
    petLocationsEnabled:
      isCommunityEnabled(env) && isFlagEnabled(env.PET_LOCATIONS_ENABLED),
    turnstileSiteKey: env.TURNSTILE_SITE_KEY,
  };
}
