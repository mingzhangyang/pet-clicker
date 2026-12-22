import {useEffect, useRef, useState} from 'react';
import type {MapEvent} from '../types';
import {isStreamData} from '../lib/stream-guards';
import {createStreamLifecycle} from '../lib/stream-lifecycle';

interface LiveStreamOptions {
  onPetPublished?: (petId: string) => void;
  /** The share page has no map, so it skips per-click pulse bookkeeping. */
  trackMapEvents?: boolean;
}

/**
 * The single WebSocket connection behind the live affection counter, the
 * presence gauge, and the map's click pulses. One socket for the page's
 * life, reconnecting with backoff on every close. Both the home page and the
 * share page use it, so reconnect fixes land in one place.
 *
 * `onPetPublished` is read through a ref that's refreshed every render, not
 * captured once -- the socket effect stays mounted for the page's life and
 * so cannot close over a callback that changes with the owner's state.
 */
export default function useLiveStream({
  onPetPublished,
  trackMapEvents = true,
}: LiveStreamOptions = {}) {
  const [globalClicks, setGlobalClicks] = useState<number | null>(null);
  // A live gauge, not a monotonic counter like `globalClicks` -- the latest
  // frame simply replaces it, no ratcheting.
  const [presence, setPresence] = useState<number | null>(null);
  const [mapEvents, setMapEvents] = useState<MapEvent[]>([]);
  const [streamStatus, setStreamStatus] = useState<
    'connecting' | 'live' | 'reconnecting'
  >('connecting');

  const onPetPublishedRef = useRef(onPetPublished);
  onPetPublishedRef.current = onPetPublished;

  // Shared by the socket's own click frames and by the caller's optimistic
  // local click, so a global total never regresses no matter which source
  // reports last.
  const recordClicks = (count: number) => {
    setGlobalClicks((current) =>
      current === null ? count : Math.max(current, count),
    );
  };

  const addMapEvent = (event: MapEvent) => {
    setMapEvents((events) => [...events.slice(-20), event]);
  };

  useEffect(() => {
    let socket: WebSocket | null = null;
    let disposed = false;

    const closeCurrentSocket = () => {
      const current = socket;
      socket = null;
      if (current) {
        current.close(1000, 'Tab hidden');
      }
    };

    const lifecycle = createStreamLifecycle({
      connect: () => {
        const streamUrl = new URL('/api/stream', window.location.href);
        streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
        const connection = new WebSocket(streamUrl);
        socket = connection;
        connection.addEventListener('open', () => {
          if (disposed || socket !== connection) return;
          lifecycle.onOpen();
        });
        connection.addEventListener('message', (event) => {
          if (disposed || socket !== connection) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(String(event.data));
          } catch {
            return;
          }
          if (!isStreamData(parsed)) {
            return;
          }
          setStreamStatus('live');
          if (parsed.type === 'pet-published') {
            onPetPublishedRef.current?.(parsed.petId);
            return;
          }
          recordClicks(parsed.globalClicks);
          // Tolerates a server that hasn't rolled out the field yet (or an
          // older cached client) instead of clobbering the last known count.
          if (
            typeof parsed.presence === 'number' &&
            Number.isFinite(parsed.presence)
          ) {
            setPresence(parsed.presence);
          }
          if (parsed.type === 'clicks' && trackMapEvents) {
            // One frame now carries a window of clicks rather than a single one.
            // The existing id de-duplication still applies, so a click this browser
            // already drew locally does not get a second ping.
            setMapEvents((current) => {
              const seen = new Set(current.map((item) => item.id));
              const added = parsed.clicks
                .filter((click) => !seen.has(click.eventId))
                .map((click) => ({
                  id: click.eventId,
                  lat: click.lat,
                  lng: click.lng,
                  timestamp: Date.now(),
                  isLocal: false,
                  locationId: click.locationId,
                }));
              return added.length === 0
                ? current
                : [...current, ...added].slice(-20);
            });
          }
        });
        connection.addEventListener('close', () => {
          if (disposed || socket !== connection) return;
          socket = null;
          lifecycle.onClose();
        });
        connection.addEventListener('error', () => connection.close());
      },
      disconnect: closeCurrentSocket,
      isHidden: () => document.hidden,
      onStatus: setStreamStatus,
    });

    const onVisibilityChange = () => {
      lifecycle.onVisibilityChange(document.hidden);
    };

    lifecycle.start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      lifecycle.dispose();
    };
  }, [trackMapEvents]);

  // Only runs while there is something to expire, and hands back the array it
  // was given when nothing aged out. `filter` always allocates, so sweeping
  // unconditionally re-rendered the whole page -- world map included -- once a
  // second for as long as the tab stayed open, whether or not anyone was there.
  const hasMapEvents = mapEvents.length > 0;
  useEffect(() => {
    if (!hasMapEvents) {
      return;
    }
    const interval = window.setInterval(() => {
      const now = Date.now();
      setMapEvents((events) => {
        const live = events.filter((event) => now - event.timestamp < 2_000);
        return live.length === events.length ? events : live;
      });
    }, 1_000);
    return () => window.clearInterval(interval);
  }, [hasMapEvents]);

  return {
    globalClicks,
    presence,
    mapEvents,
    streamStatus,
    recordClicks,
    addMapEvent,
  };
}
