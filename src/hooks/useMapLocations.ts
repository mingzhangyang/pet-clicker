import {useEffect, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * City totals deliberately come from one bounded aggregate snapshot.
 *
 * WebSocket events still power the map's pulse animation, but they do not
 * mutate these totals. That keeps the data model simple and avoids pretending
 * a live click has reached D1 before the delayed write-back and cached map
 * snapshot have actually caught up.
 */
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
          setLocations(data.locations);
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

  return {locations, loading, failed};
}
