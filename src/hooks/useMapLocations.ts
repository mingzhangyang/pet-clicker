import {useEffect, useRef, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import type {MapEvent} from '../types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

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
) {
  const [locations, setLocations] = useState<PetMapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const baseLocationsRef = useRef(new Map<string, PetMapLocation>());
  const liveDeltasRef = useRef(new Map<string, number>());
  const seenEventIdsRef = useRef(new Set<string>());
  const seenEventOrderRef = useRef<string[]>([]);

  useEffect(() => {
    if (!enabled) {
      baseLocationsRef.current = new Map();
      liveDeltasRef.current = new Map();
      seenEventIdsRef.current.clear();
      seenEventOrderRef.current = [];
      setLocations([]);
      setLoading(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    let inFlight = false;
    let lastLoadedAt = 0;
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

          // A fresh snapshot may include some or all of the clicks that were
          // shown optimistically. Consume only the amount the snapshot has
          // caught up with; if the edge cache is still on the old value, keep
          // the local delta so the number never visibly jumps backwards.
          for (const [locationId, delta] of nextDeltas) {
            const before = previousBase.get(locationId)?.totalAffection;
            const after = nextBase.get(locationId)?.totalAffection;
            if (before === undefined || after === undefined) continue;
            const settled = Math.max(0, after - before);
            const remaining = Math.max(0, delta - settled);
            if (remaining > 0) nextDeltas.set(locationId, remaining);
            else nextDeltas.delete(locationId);
          }

          baseLocationsRef.current = nextBase;
          liveDeltasRef.current = nextDeltas;
          setLocations(withLiveDeltas(nextBase, nextDeltas));
          setFailed(false);
          lastLoadedAt = Date.now();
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
      if (document.hidden) return;
      if (Date.now() - lastLoadedAt >= REFRESH_INTERVAL_MS) void load();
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
      if (!event.locationId || seenEventIdsRef.current.has(event.id)) continue;
      changed = true;
      seenEventIdsRef.current.add(event.id);
      seenEventOrderRef.current.push(event.id);
      const current = liveDeltasRef.current.get(event.locationId) ?? 0;
      liveDeltasRef.current.set(event.locationId, current + 1);
    }

    // A long-lived tab should not retain every event id it has ever seen.
    while (seenEventOrderRef.current.length > 500) {
      const oldest = seenEventOrderRef.current.shift();
      if (oldest) seenEventIdsRef.current.delete(oldest);
    }

    if (changed) {
      setLocations(
        withLiveDeltas(baseLocationsRef.current, liveDeltasRef.current),
      );
    }
  }, [enabled, liveEvents]);

  return {locations, loading, failed};
}
