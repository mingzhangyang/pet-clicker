import {useEffect, useRef, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import type {MapEvent} from '../types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TRACKED_EVENT_IDS = 500;

interface PendingMapEvent {
  locationId: string;
  sequence: number;
}

function withLiveEvents(
  base: Map<string, PetMapLocation>,
  pendingEvents: Map<string, PendingMapEvent>,
): PetMapLocation[] {
  const deltas = new Map<string, number>();
  for (const event of pendingEvents.values()) {
    deltas.set(event.locationId, (deltas.get(event.locationId) ?? 0) + 1);
  }
  return [...base.values()].map((location) => {
    const delta = deltas.get(location.id) ?? 0;
    return delta > 0
      ? {...location, totalAffection: location.totalAffection + delta}
      : location;
  });
}

/**
 * Map snapshots carry a server watermark. Every accepted city click has a
 * monotonic sequence, so the client can remove exactly the live events proven
 * to be represented by a snapshot instead of inferring that from aggregate
 * city-total growth.
 */
export default function useMapLocations(
  enabled: boolean,
  liveEvents: MapEvent[],
) {
  const [locations, setLocations] = useState<PetMapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const baseLocationsRef = useRef(new Map<string, PetMapLocation>());
  const pendingEventsRef = useRef(new Map<string, PendingMapEvent>());
  const seenEventIdsRef = useRef(new Set<string>());
  const seenEventOrderRef = useRef<string[]>([]);

  const rememberEvent = (eventId: string) => {
    if (seenEventIdsRef.current.has(eventId)) return false;
    seenEventIdsRef.current.add(eventId);
    seenEventOrderRef.current.push(eventId);
    while (seenEventOrderRef.current.length > MAX_TRACKED_EVENT_IDS) {
      const oldest = seenEventOrderRef.current.shift();
      if (oldest) seenEventIdsRef.current.delete(oldest);
    }
    return true;
  };

  const recordAcceptedEvent = (event: MapEvent) => {
    if (
      !event.locationId ||
      !event.sequence ||
      (event.isLocal && !event.accepted) ||
      !rememberEvent(event.id)
    ) {
      return false;
    }
    pendingEventsRef.current.set(event.id, {
      locationId: event.locationId,
      sequence: event.sequence,
    });
    return true;
  };

  useEffect(() => {
    if (!enabled) {
      baseLocationsRef.current = new Map();
      pendingEventsRef.current = new Map();
      seenEventIdsRef.current.clear();
      seenEventOrderRef.current = [];
      setLocations([]);
      setLoading(false);
      setFailed(false);
      return;
    }

    const controller = new AbortController();
    let inFlight = false;

    const load = async () => {
      if (inFlight || controller.signal.aborted) return;
      inFlight = true;
      setLoading(true);

      const request = new AbortController();
      const abortRequest = () => request.abort();
      controller.signal.addEventListener('abort', abortRequest);
      const timer = window.setTimeout(abortRequest, REQUEST_TIMEOUT_MS);

      try {
        const response = await fetch('/api/pets/map', {
          signal: request.signal,
          cache: 'no-store',
        });
        const data: unknown = await response.json();
        if (!response.ok || !isPetMapResponse(data)) {
          throw new Error('Pet cities could not be loaded.');
        }
        if (!controller.signal.aborted) {
          const nextBase = new Map<string, PetMapLocation>(
            data.locations.map((location) => [location.id, location]),
          );

          if (data.mapWatermark !== undefined) {
            for (const [eventId, event] of pendingEventsRef.current) {
              if (event.sequence <= data.mapWatermark) {
                pendingEventsRef.current.delete(eventId);
              }
            }
          }

          baseLocationsRef.current = nextBase;
          setLocations(withLiveEvents(nextBase, pendingEventsRef.current));
          setFailed(false);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setFailed(true);
        console.error('Failed to load pet cities', error);
      } finally {
        window.clearTimeout(timer);
        controller.signal.removeEventListener('abort', abortRequest);
        inFlight = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(() => {
      if (!document.hidden) void load();
    }, REFRESH_INTERVAL_MS);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let changed = false;
    for (const event of liveEvents) {
      if (recordAcceptedEvent(event)) changed = true;
    }

    if (changed) {
      setLocations(
        withLiveEvents(baseLocationsRef.current, pendingEventsRef.current),
      );
    }
  }, [enabled, liveEvents]);

  const recordAcceptedClick = (
    eventId: string,
    locationId?: string,
    sequence?: number,
  ) => {
    if (!enabled || !locationId || !sequence || !rememberEvent(eventId)) {
      return;
    }
    pendingEventsRef.current.set(eventId, {locationId, sequence});
    setLocations(
      withLiveEvents(baseLocationsRef.current, pendingEventsRef.current),
    );
  };

  return {locations, loading, failed, recordAcceptedClick};
}
