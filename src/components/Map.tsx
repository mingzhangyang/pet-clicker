import {memo, useEffect, useMemo, useState} from 'react';
import {PawPrint} from 'lucide-react';
import {geoMercator, geoPath} from 'd3-geo';
import {feature} from 'topojson-client';
import type {Feature, Geometry} from 'geojson';
import type {
  GeometryCollection,
  Objects,
  Properties,
  Topology,
} from 'topojson-specification';
import type {MapEvent} from '../types';
import type {PetMapLocation} from '../../shared/types';
import {useI18n} from '../lib/i18n';

interface WorldMapProps {
  events: MapEvent[];
  locations: PetMapLocation[];
  loadingLocations: boolean;
  locationsFailed: boolean;
  streamStatus: 'connecting' | 'live' | 'reconnecting';
  selectedLocationId?: string;
  onSelectLocation: (location: PetMapLocation) => void;
}

interface CountryObjects extends Objects<Properties> {
  countries: GeometryCollection;
}

type WorldTopology = Topology<CountryObjects>;

function isWorldTopology(value: unknown): value is WorldTopology {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.type !== 'Topology' || !Array.isArray(candidate.arcs)) {
    return false;
  }

  const objects = candidate.objects;
  return (
    typeof objects === 'object' &&
    objects !== null &&
    'countries' in objects &&
    typeof objects.countries === 'object' &&
    objects.countries !== null
  );
}

function WorldMap({
  events,
  locations,
  loadingLocations,
  locationsFailed,
  streamStatus,
  selectedLocationId,
  onSelectLocation,
}: WorldMapProps) {
  const {t, formatNumber} = useI18n();
  const [geographies, setGeographies] = useState<Feature<Geometry>[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/map/countries-110m.json')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Map request failed with status ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((topology) => {
        if (!isWorldTopology(topology)) {
          throw new Error('Map data is invalid');
        }

        const {features} = feature(topology, topology.objects.countries);
        setGeographies(features);
      })
      .catch((err) => {
        setFailed(true);
        console.error('Failed to load map data', err);
      });
  }, []);

  // Use a standard mercator projection
  const projection = useMemo(() => {
    return geoMercator()
      .scale(130)
      .translate([800 / 2, 450 / 2.2]); // Center projection within SVG viewBox
  }, []);

  const pathGenerator = useMemo(() => geoPath().projection(projection), [projection]);

  // Every ping the map draws is a new `events` array, so without this the
  // roughly 180 country outlines were re-projected on each click -- the one
  // moment the main thread is busiest. The land does not move; once the
  // topology has loaded this layer is finished.
  const countries = useMemo(
    () =>
      geographies.map((geo, i) => (
        <path
          key={`path-${i}`}
          d={pathGenerator(geo) || ''}
          className="stroke-map-stroke stroke-[0.5] transition-colors duration-300 hover:fill-map-land-hover"
        />
      )),
    [geographies, pathGenerator],
  );

  const markers = useMemo(
    () =>
      locations.map((location) => {
        const coords = projection([location.lng, location.lat]);
        if (!coords) return null;
        const [cx, cy] = coords;
        const radius =
          4 + Math.min(Math.log2(location.petCount + 1) * 1.5, 7);
        const selected = location.id === selectedLocationId;
        return (
          <g key={location.id}>
            <circle
              cx={cx}
              cy={cy}
              r={radius + (selected ? 5 : 3)}
              style={{
                fill: selected
                  ? 'var(--map-marker-selected-ring)'
                  : 'var(--map-marker-ring)',
                stroke: selected
                  ? 'var(--map-marker-selected)'
                  : 'var(--map-marker)',
                strokeOpacity: selected ? 0.75 : 0.45,
              }}
              strokeWidth={selected ? 2 : 1}
            />
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              style={{
                fill: selected
                  ? 'var(--map-marker-selected)'
                  : 'var(--map-marker)',
                stroke: selected
                  ? 'var(--map-marker-selected-ink)'
                  : 'var(--map-marker-ink)',
              }}
              strokeWidth={1.25}
            />
          </g>
        );
      }),
    [formatNumber, locations, projection, selectedLocationId],
  );

  const markerButtons = useMemo(
    () =>
      locations.map((location) => {
        const coords = projection([location.lng, location.lat]);
        if (!coords) return null;
        const [cx, cy] = coords;
        const selected = location.id === selectedLocationId;
        const markerValue =
          location.totalAffection > 999
            ? '999+'
            : formatNumber(location.totalAffection);
        const labelKey =
          location.petCount === 1
            ? 'map.markerLabelSingle'
            : 'map.markerLabelPlural';
        const label = t(labelKey, {
          location: location.label,
          pets: formatNumber(location.petCount),
          affection: formatNumber(location.totalAffection),
        });
        return (
          <button
            key={location.id}
            type="button"
            onClick={() => onSelectLocation(location)}
            className={`group absolute z-20 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-focus ${
              selected ? 'bg-pink-400/20' : 'bg-transparent'
            }`}
            style={{left: `${(cx / 800) * 100}%`, top: `${(cy / 450) * 100}%`}}
            aria-label={label}
            title={label}
          >
            {location.totalAffection > 0 ? (
              <span
                className={`inline-flex min-h-5 min-w-5 items-center justify-center rounded-full border px-1.5 text-[10px] font-black leading-none tabular-nums shadow-sm transition-transform group-hover:scale-110 ${
                  selected
                    ? 'border-map-marker-selected-ink bg-map-marker-selected text-map-marker-selected-ink'
                    : 'border-map-marker-ink bg-map-marker text-map-marker-ink'
                }`}
                style={{
                  boxShadow: selected
                    ? '0 0 0 4px var(--map-marker-selected-ring)'
                    : '0 0 0 4px var(--map-marker-ring)',
                }}
                data-map-marker-value={location.id}
                aria-hidden="true"
              >
                {markerValue}
              </span>
            ) : (
              <PawPrint
                className={`size-5 rounded-full border p-0.5 shadow-sm transition-transform group-hover:scale-110 ${
                  selected
                    ? 'border-map-marker-selected-ink bg-map-marker-selected text-map-marker-selected-ink'
                    : 'border-map-marker-ink bg-map-marker text-map-marker-ink'
                }`}
                aria-hidden="true"
              />
            )}
          </button>
        );
      }),
    [
      formatNumber,
      locations,
      onSelectLocation,
      projection,
      selectedLocationId,
      t,
    ],
  );

  return (
    <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-hairline bg-surface shadow-md">
      <div className="atlas relative">
        <div className="absolute left-4 top-4 z-10 hidden items-center gap-2 rounded-full border border-hairline bg-surface py-1 pl-1 pr-3 text-sm font-bold text-ink-body md:flex">
          <img className="size-8" src="/motifs/badge-globe.webp" alt="" />
          {t('map.title')}
        </div>
        <p className="sr-only">
          {t('map.description')}
        </p>
        {failed && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-subtle">
            {t('map.failed')}
          </p>
        )}
        {!failed && loadingLocations && locations.length === 0 && (
          <p className="absolute right-4 top-4 z-10 text-xs font-semibold text-ink-subtle">
            {t('map.loading')}
          </p>
        )}
        {!failed && locationsFailed && (
          <p className="absolute inset-x-4 bottom-5 z-10 text-center text-sm font-semibold text-warn">
            {t('map.citiesFailed')}
          </p>
        )}
        {!failed &&
          !locationsFailed &&
          !loadingLocations &&
          locations.length === 0 && (
            <p className="absolute inset-x-2 bottom-3 z-10 mx-auto w-fit rounded-2xl bg-surface px-3 py-2 text-center text-xs font-semibold text-ink-muted shadow-sm sm:bottom-5 sm:text-sm">
              {t('map.empty')}
            </p>
          )}
        <svg
          viewBox="0 0 800 450"
          className="h-auto w-full"
          style={{fill: 'var(--map-land)'}}
          aria-label={t('map.description')}
        >
          <defs>
            <pattern id="waves" width="76" height="44" patternUnits="userSpaceOnUse">
              <path d="M8 9q4 4 8 0t8 0m20 22q4 4 8 0t8 0" fill="none" stroke="currentColor" strokeLinecap="round" />
            </pattern>
          </defs>
          <rect width="800" height="450" fill="url(#waves)" opacity=".12" aria-hidden="true" />
          <g className="countries">{countries}</g>

          <g transform="translate(56 324)" stroke="currentColor" opacity=".6" aria-hidden="true">
            <circle r="23" fill="none" strokeDasharray="2 3" />
            <path d="M0-30L6-6 30 0 6 6 0 30-6 6-30 0-6-6Z" fill="var(--surface)" />
            <path d="M0-30L6-6 0 0-6-6Z" fill="var(--accent)" />
          </g>
          <g className="pet-locations" aria-hidden="true">
            {markers}
          </g>

          <g className="events" aria-hidden="true">
            {events.map((ev) => {
              const coords = projection([ev.lng, ev.lat]);
              if (!coords) return null;
              const [cx, cy] = coords;
              return (
                <circle
                  key={ev.id}
                  cx={cx}
                  cy={cy}
                  r={6}
                  className={`map-click-pulse ${
                    ev.isLocal ? 'fill-pink-500' : 'fill-amber-300'
                  }`}
                />
              );
            })}
            {events.map((ev) => {
              const coords = projection([ev.lng, ev.lat]);
              if (!coords) return null;
              const [cx, cy] = coords;
              return (
                <path
                  key={`core-${ev.id}`}
                  transform={`translate(${cx} ${cy})`}
                  d="M0 6C-14-4-4-10 0-5C4-10 14-4 0 6Z"
                  stroke="white"
                  className={ev.isLocal ? 'fill-pink-500' : 'fill-amber-400'}
                />
              );
            })}
          </g>
        </svg>
        <div className="absolute inset-0">{markerButtons}</div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-canvas-veil px-4 py-3 text-xs leading-5 text-ink-subtle">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>{t('map.privacy')}</span>
          <span>{t(`map.stream.${streamStatus}`)}</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full bg-pink-500"
              aria-hidden="true"
            />
            {t('map.localPulse')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full bg-amber-300"
              aria-hidden="true"
            />
            {t('map.remotePulse')}
          </span>
          <span>{t('map.snapshot')}</span>
        </div>
        <a
          href="https://www.geonames.org/"
          target="_blank"
          rel="noreferrer"
          className="footer-link"
        >
          {t('map.dataCredit')}
        </a>
      </div>
    </div>
  );
}

// `events` changes on every ping, and it is the only prop that does during
// normal play. Memoizing keeps the counter, the pet card and the level meter
// from dragging the map through a re-render each time they update.
export default memo(WorldMap);
