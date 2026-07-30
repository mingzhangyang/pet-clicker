import {useEffect, useMemo, useState} from 'react';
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

interface WorldMapProps {
  events: MapEvent[];
  locations: PetMapLocation[];
  loadingLocations: boolean;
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

export default function WorldMap({
  events,
  locations,
  loadingLocations,
  selectedLocationId,
  onSelectLocation,
}: WorldMapProps) {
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

  return (
    <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-slate-800/50 shadow-xl">
      <div className="relative">
        <div className="absolute left-4 top-4 z-10 rounded-full border border-white/10 bg-slate-950/75 px-3 py-1.5 text-sm font-bold text-slate-200 backdrop-blur">
          Pets around the world
        </div>
        <p className="sr-only">
          Persistent markers show optional approximate pet cities. Animated
          pulses show live affection and never reveal a visitor&apos;s location.
        </p>
        {failed && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            The pet map is temporarily unavailable.
          </p>
        )}
        {!failed && loadingLocations && locations.length === 0 && (
          <p className="absolute right-4 top-4 z-10 text-xs font-semibold text-slate-400">
            Loading pet cities…
          </p>
        )}
        <svg
          viewBox="0 0 800 450"
          className="h-auto w-full drop-shadow-md"
          style={{fill: '#334155'}}
          aria-label="Approximate locations of community pets"
        >
          <g className="countries">
            {geographies.map((geo, i) => (
              <path
                key={`path-${i}`}
                d={pathGenerator(geo) || ''}
                className="stroke-slate-700/50 stroke-[0.5] transition-colors duration-300 hover:fill-slate-600"
              />
            ))}
          </g>

          <g className="pet-locations">
            {locations.map((location) => {
              const coords = projection([location.lng, location.lat]);
              if (!coords) return null;
              const [cx, cy] = coords;
              const radius =
                4 + Math.min(Math.log2(location.petCount + 1) * 1.5, 7);
              const selected = location.id === selectedLocationId;
              const label = `${location.label}: ${location.petCount} ${
                location.petCount === 1 ? 'pet' : 'pets'
              }, ${location.totalAffection.toLocaleString()} affection.`;
              return (
                <g
                  key={location.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${label} Meet a pet here.`}
                  onClick={() => onSelectLocation(location)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectLocation(location);
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  <title>{label}</title>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius + (selected ? 5 : 3)}
                    className={
                      selected
                        ? 'fill-pink-400/25 stroke-pink-300'
                        : 'fill-sky-400/15 stroke-sky-300/50'
                    }
                    strokeWidth={selected ? 2 : 1}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    className={
                      selected
                        ? 'fill-pink-400 stroke-white'
                        : 'fill-sky-400 stroke-sky-100'
                    }
                    strokeWidth={1.25}
                  />
                  {location.petCount > 1 && (
                    <text
                      x={cx}
                      y={cy + 2.5}
                      textAnchor="middle"
                      className="pointer-events-none fill-slate-950 text-[7px] font-black"
                    >
                      {location.petCount > 99 ? '99+' : location.petCount}
                    </text>
                  )}
                </g>
              );
            })}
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
                  className={`origin-center animate-ping ${
                    ev.isLocal ? 'fill-pink-500' : 'fill-amber-300'
                  }`}
                  style={{
                    animationDuration: '1s',
                    animationFillMode: 'forwards',
                    animationIterationCount: 1,
                    opacity: 0,
                  }}
                />
              );
            })}
            {events.map((ev) => {
              const coords = projection([ev.lng, ev.lat]);
              if (!coords) return null;
              const [cx, cy] = coords;
              return (
                <circle
                  key={`core-${ev.id}`}
                  cx={cx}
                  cy={cy}
                  r={2.5}
                  className={ev.isLocal ? 'fill-pink-200' : 'fill-amber-200'}
                />
              );
            })}
          </g>
        </svg>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-950/45 px-4 py-3 text-xs leading-5 text-slate-400">
        <span>
          Markers show public city-level locations, never exact addresses.
        </span>
        <a
          href="https://www.geonames.org/"
          target="_blank"
          rel="noreferrer"
          className="footer-link"
        >
          Location data © GeoNames
        </a>
      </div>
    </div>
  );
}
