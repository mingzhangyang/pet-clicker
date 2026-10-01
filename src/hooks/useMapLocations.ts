import {useEffect, useRef, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import type {MapEvent} from '../types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TRACKED_EVENT_IDS = 500;

function withLiveDeltas(
  base: Map<string, PetMapLocation>,
  deltas: Map<string, number>,
): PetMapLocation[] {
  return [...base.values()].map((location) => {
    const delta = deltas.get(location.id) ?? 0;
    return delta > 0
      ? {...location, totalAffection: location.totalAffection + delta}
      : location;
  });
}

/**
 * The D1 aggregation remains a bounded snapshot, while accepted websocket
 * clicks are applied as a local delta immediately. That makes the number a
 * visitor is looking at move with their tap instead of waiting for both the
 * Durable Object write-back and the next aggregate-cache window.
 */
export default function useMapLocations(
  enabled: boolean,
  liveEvents: MapEvent[],
  onSnapshotReady?: (ready: boolean) => void,
) {
  const [locations, setLocations] = useState<PetMapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const baseLocationsRef = useRef(new Map<string, PetMapLocation>());
  const liveDeltasRef = useRef(new Map<string, number>());
  const seenEventIdsRef = useRef(new Set<string>());
  const seenEventOrderRef = useRef<string[]>([]);
  const initialSnapshotLoadedRef = useRef(false);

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
    // Remote events only become deltas after a snapshot has established the
    // aggregate baseline. A same-id local socket echo is different: it is a
    // server acknowledgement for a click this browser already knows about, so
    // it may safely survive an in-flight initial snapshot.
    if (
      !event.locationId ||
      (!initialSnapshotLoadedRef.current && !event.isLocal) ||
      (event.isLocal && !event.accepted) ||
      !rememberEvent(event.id)
    ) {
      return false;
    }
    const current = liveDeltasRef.current.get(event.locationId) ?? 0;
    liveDeltasRef.current.set(event.locationId, current + 1);
    return true;
  };

  useEffect(() => {
    if (!enabled) {
      baseLocationsRef.current = new Map();
      liveDeltasRef.current = new Map();
      seenEventIdsRef.current.clear();
      seenEventOrderRef.current = [];
      initialSnapshotLoadedRef.current = false;
      onSnapshotReady?.(false);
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
        // The Worker uses the current minute bucket as part of its Cache API
        // key. Bypass the browser cache too, so returning to a visible tab
        // cannot accidentally reuse an older response.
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
          const previousBase = baseLocationsRef.current;
          const nextDeltas = new Map<string, number>(liveDeltasRef.current);

          if (!initialSnapshotLoadedRef.current) {
            initialSnapshotLoadedRef.current = true;
            onSnapshotReady?.(true);
          }

          // A fresh snapshot may include some or all of the clicks that were
          // shown live. Consume only the amount the snapshot has caught up
          // with; if the edge cache is still on the old value, keep the delta
          // so the number never visibly jumps backwards.
          if (previousBase.size > 0) {
            for (const [locationId, delta] of nextDeltas) {
              const before = previousBase.get(locationId)?.totalAffection;
              const after = nextBase.get(locationId)?.totalAffection;
              if (before === undefined || after === undefined) continue;
              const settled = Math.max(0, after - before);
              const remaining = Math.max(0, delta - settled);
              if (remaining > 0) nextDeltas.set(locationId, remaining);
              else nextDeltas.delete(locationId);
            }
          }

          baseLocationsRef.current = nextBase;
          liveDeltasRef.current = nextDeltas;
          setLocations(withLiveDeltas(nextBase, nextDeltas));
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
  }, [enabled, onSnapshotReady]);

  useEffect(() => {
    if (!enabled) return;
    let changed = false;
    for (const event of liveEvents) {
      // Optimistic local pulses do not change the city total. They become
      // authoritative either through the HTTP response or when useLiveStream
      // upgrades the same event id after a server WebSocket echo. Remote
      // events are already server-accepted once the snapshot baseline exists.
      if (recordAcceptedEvent(event)) changed = true;
    }

    if (changed) {
      setLocations(
        withLiveDeltas(baseLocationsRef.current, liveDeltasRef.current),
      );
    }
  }, [enabled, liveEvents]);

  const recordAcceptedClick = (eventId: string, locationId?: string) => {
    if (!enabled || !locationId || !rememberEvent(eventId)) return;
    const current = liveDeltasRef.current.get(locationId) ?? 0;
    liveDeltasRef.current.set(locationId, current + 1);
    setLocations(
      withLiveDeltas(baseLocationsRef.current, liveDeltasRef.current),
    );
  };

  return {locations, loading, failed, recordAcceptedClick};
}
