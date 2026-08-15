import {useCallback, useEffect, useState} from 'react';
import type {PetMapLocation} from '../../shared/types';
import {isPetMapResponse} from '../lib/stream-guards';

const REFRESH_INTERVAL_MS = 60_000;

/**
 * The map's city pins. Refreshed on an interval rather than pushed over the
 * WebSocket -- per-city totals change slowly enough that a minute of
 * staleness is invisible, and it keeps the live socket payload limited to
 * the two things that actually need per-second freshness.
 */
export default function useMapLocations(enabled: boolean) {
  const [locations, setLocations] = useState<PetMapLocation[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/pets/map');
      const data: unknown = await response.json();
      if (!response.ok || !isPetMapResponse(data)) {
        throw new Error('Pet cities could not be loaded.');
      }
      setLocations(data.locations);
    } catch (error) {
      console.error('Failed to load pet cities', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const interval = window.setInterval(() => {
      void load();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [enabled, load]);

  return {locations, loading};
}
