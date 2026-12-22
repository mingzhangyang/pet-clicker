import {useCallback, useEffect, useRef, useState} from 'react';
import type {CommunityConfig, OwnedPet, PetStatus} from '../../shared/types';
import {isRecord} from '../lib/pet-guards';
import {isOwnedPet} from '../lib/stream-guards';
import {moderationNoticeCopy} from '../lib/pet-copy';
import {
  forgetOwnerToken,
  saveOwnerToken,
  storedOwnerToken,
} from '../lib/owner-token';
import {
  hasUnseenModeration,
  readSeenModeration,
  writeSeenModeration,
  type SeenModeration,
} from '../lib/moderation-notice';
import {useI18n} from '../lib/i18n';

const OWNED_PET_POLL_MIN_MS = 10_000;
const OWNED_PET_POLL_MAX_MS = 5 * 60_000;

/**
 * The visitor's own submitted pet: its moderation status, its private photo,
 * and the machinery that keeps both current -- a backoff poll while a
 * verdict is pending, and an immediate refresh when `onPetPublished` (wired
 * to the stream) announces one.
 */
export default function useOwnedPet(
  config: CommunityConfig | null,
  onPollError: () => void,
) {
  const {t, formatDate} = useI18n();
  const [ownerToken, setOwnerToken] = useState<string | null>(storedOwnerToken);
  const [ownedPet, setOwnedPet] = useState<OwnedPet | null>(null);
  const [ownedImageUrl, setOwnedImageUrl] = useState<string | null>(null);
  const [seenModeration, setSeenModeration] = useState<SeenModeration | null>(
    readSeenModeration,
  );
  const ownedImageUrlRef = useRef<string | null>(null);
  const ownedImagePetIdRef = useRef<string | null>(null);
  // Read by the poll effect without being one of its dependencies -- see
  // that effect for why.
  const awaitingReviewRef = useRef<PetStatus | null>(null);
  awaitingReviewRef.current = ownedPet?.status ?? null;
  // Same reason: a fresh `onPollError` identity every render must not tear
  // down and restart the poll's backoff schedule.
  const onPollErrorRef = useRef(onPollError);
  onPollErrorRef.current = onPollError;

  const setOwnedImage = useCallback(
    (url: string | null, petId: string | null = null) => {
      if (ownedImageUrlRef.current) {
        URL.revokeObjectURL(ownedImageUrlRef.current);
      }
      ownedImageUrlRef.current = url;
      ownedImagePetIdRef.current = url ? petId : null;
      setOwnedImageUrl(url);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (ownedImageUrlRef.current) {
        URL.revokeObjectURL(ownedImageUrlRef.current);
      }
    };
  }, []);

  const forgetToken = useCallback(() => {
    forgetOwnerToken();
    setOwnerToken(null);
    setOwnedPet(null);
    setOwnedImage(null);
  }, [setOwnedImage]);

  const saveToken = useCallback((token: string): boolean => {
    const saved = saveOwnerToken(token);
    setOwnerToken(token);
    return saved;
  }, []);

  const loadOwnedPet = useCallback(
    async (token: string) => {
      const authorization = {Authorization: `Bearer ${token}`};
      const response = await fetch('/api/my-pet', {headers: authorization});
      if (response.status === 401) {
        forgetToken();
        return;
      }
      if (response.status === 204) {
        setOwnedPet(null);
        setOwnedImage(null);
        return;
      }
      const data: unknown = await response.json();
      if (!response.ok || !isRecord(data) || !isOwnedPet(data.pet)) {
        throw new Error(`Owned pet request failed with status ${response.status}`);
      }
      setOwnedPet(data.pet);
      if (data.pet.status === 'rejected' || data.pet.status === 'expired') {
        setOwnedImage(null);
        return;
      }
      // Every submission creates a fresh immutable pet id, so status polls and
      // review-to-approved transitions for the same pet do not need to re-fetch
      // the image or swap out the object URL (which would flash a placeholder).
      if (
        ownedImagePetIdRef.current === data.pet.id &&
        ownedImageUrlRef.current !== null
      ) {
        return;
      }
      const imageResponse = await fetch('/api/my-pet/image', {
        headers: authorization,
      });
      if (imageResponse.ok) {
        setOwnedImage(
          URL.createObjectURL(await imageResponse.blob()),
          data.pet.id,
        );
      } else {
        setOwnedImage(null);
      }
    },
    [forgetToken, setOwnedImage],
  );

  // A human reviewer answers in hours, not seconds, so this backs off instead of
  // asking every 12s forever, and goes silent entirely while the tab is hidden.
  // Reading the status from a ref keeps the socket-independent schedule from
  // being torn down and restarted -- with an extra immediate fetch each time --
  // on every status change.
  useEffect(() => {
    if (!ownerToken || !config?.communityEnabled) {
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    let delay = OWNED_PET_POLL_MIN_MS;

    const stillWaiting = () =>
      awaitingReviewRef.current === 'pending' ||
      awaitingReviewRef.current === 'review';

    const schedule = () => {
      if (disposed || document.hidden || !stillWaiting()) {
        return;
      }
      timer = window.setTimeout(() => {
        void refresh();
      }, delay);
      delay = Math.min(delay * 2, OWNED_PET_POLL_MAX_MS);
    };

    const refresh = async () => {
      try {
        await loadOwnedPet(ownerToken);
      } catch (error) {
        if (!disposed) {
          onPollErrorRef.current();
          console.error('Failed to refresh the owned pet', error);
        }
      }
      schedule();
    };

    const onVisibility = () => {
      if (document.hidden || disposed) {
        return;
      }
      // Coming back is the moment an answer is most likely to be waiting, so
      // check at once and start the backoff over.
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      delay = OWNED_PET_POLL_MIN_MS;
      void refresh();
    };

    void refresh();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [config?.communityEnabled, loadOwnedPet, ownerToken]);

  const markModerationSeen = () => {
    if (!ownedPet) return;
    writeSeenModeration(ownedPet);
    setSeenModeration({petId: ownedPet.id, status: ownedPet.status});
  };

  const deletePet = async (): Promise<boolean> => {
    if (!ownerToken) {
      return false;
    }
    let response: Response;
    try {
      response = await fetch('/api/my-pet', {
        method: 'DELETE',
        headers: {Authorization: `Bearer ${ownerToken}`},
      });
    } catch {
      return false;
    }
    if (!response.ok && response.status !== 204) {
      return false;
    }
    forgetToken();
    return true;
  };

  // The broadcast carries only an id. The status and expiry still come from
  // `/api/my-pet`, so there is one source of truth whether the news arrived
  // over the socket, from a poll, or from a fresh visit.
  const onPetPublished = (petId: string) => {
    if (!ownerToken || ownedPet?.id !== petId) {
      return;
    }
    void loadOwnedPet(ownerToken).catch(() => undefined);
  };

  return {
    ownerToken,
    ownedPet,
    setOwnedPet,
    ownedImageUrl,
    seenModeration,
    unreadModeration: hasUnseenModeration(ownedPet, seenModeration),
    moderationNotice: moderationNoticeCopy(ownedPet, t, formatDate),
    loadOwnedPet,
    saveToken,
    forgetToken,
    markModerationSeen,
    deletePet,
    onPetPublished,
  };
}
