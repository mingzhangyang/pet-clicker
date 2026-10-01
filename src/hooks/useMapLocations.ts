import {useEffect, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;
// A stalled request would otherwise hold the in-flight guard forever and
// silently stop every later refresh.
const REQUEST_TIMEOUT_MS = 15_000;

/** City counts are cached snapshots; live pulses and the global counter use
 * the socket. Keep that distinction visible instead of implying instant totals. */
export default function useMapLocations(enabled: boolean) {
  const [locations, setLocations] = useState<PetMapLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) {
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
        const response = await fetch('/api/pets/map', {
          signal: request.signal,
        });
        const data: unknown = await response.json();
        if (!response.ok || !isPetMapResponse(data)) {
          throw new Error('Pet cities could not be loaded.');
        }
        if (!controller.signal.aborted) {
          setLocations(data.locations);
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
    // Returning to the tab only refreshes a snapshot the interval has let go
    // stale; quick tab switches reuse the one already on screen.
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

  return {locations, loading, failed};
}
