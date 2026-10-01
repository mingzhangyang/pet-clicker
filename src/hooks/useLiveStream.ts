import {useEffect, useRef, useState} from 'react';
import type {MapEvent} from '../types';
import {isStreamData} from '../lib/stream-guards';
import {reconnectDelay} from '../lib/reconnect';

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

  // Remote map events need a D1 snapshot baseline before they can safely
  // become city-total deltas. Keep the socket itself stable as that readiness
  // changes; only the per-message bookkeeping is gated.
  const trackMapEventsRef = useRef(trackMapEvents);
  trackMapEventsRef.current = trackMapEvents;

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
    let retryTimer: number | undefined;
    let retryAttempt = 0;
    let disposed = false;
    const connect = () => {
      const streamUrl = new URL('/api/stream', window.location.href);
      streamUrl.protocol = streamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      const connection = new WebSocket(streamUrl);
      socket = connection;
      socket.addEventListener('open', () => {
        retryAttempt = 0;
      });
      socket.addEventListener('message', (event) => {
        if (disposed) return;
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
        if (typeof parsed.presence === 'number' && Number.isFinite(parsed.presence)) {
          setPresence(parsed.presence);
        }
        if (parsed.type === 'clicks') {
          // A socket echo with the same id as an optimistic local pulse is an
          // independent server acknowledgement. Upgrade that event in place
          // instead of dropping it, so a lost HTTP response cannot lose an
          // accepted city click. Every accepted city event carries a sequence;
          // map snapshots use their watermark to retire it exactly once.
          setMapEvents((current) => {
            let next = current;
            let changed = false;
            const indexById = new Map(
              current.map((item, index) => [item.id, index]),
            );

            for (const click of parsed.clicks) {
              const existingIndex = indexById.get(click.eventId);
              if (existingIndex !== undefined) {
                const existing = next[existingIndex];
                if (existing.isLocal && !existing.accepted) {
                  if (!changed) next = [...current];
                  next[existingIndex] = {
                    ...existing,
                    lat: click.lat,
                    lng: click.lng,
                    locationId: click.locationId,
                    sequence: click.mapSequence,
                    accepted: true,
                  };
                  changed = true;
                }
                continue;
              }

              if (!trackMapEventsRef.current) continue;
              if (!changed) next = [...current];
              const acceptedEvent: MapEvent = {
                id: click.eventId,
                lat: click.lat,
                lng: click.lng,
                timestamp: Date.now(),
                isLocal: false,
                accepted: true,
                sequence: click.mapSequence,
                locationId: click.locationId,
              };
              indexById.set(click.eventId, next.length);
              next.push(acceptedEvent);
              changed = true;
            }

            return changed ? next.slice(-20) : current;
          });
        }
      });
      socket.addEventListener('close', () => {
        if (!disposed) {
          setStreamStatus('reconnecting');
          retryTimer = window.setTimeout(connect, reconnectDelay(retryAttempt++));
        }
      });
      socket.addEventListener('error', () => connection.close());
    };
    connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
      socket?.close();
    };
  }, []);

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
