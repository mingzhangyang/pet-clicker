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

interface WorldMapProps {
  events: MapEvent[];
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

export default function WorldMap({events}: WorldMapProps) {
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
    <div className="w-full max-w-4xl mx-auto overflow-hidden rounded-2xl bg-slate-800/50 shadow-xl border border-white/10 relative">
      <div className="absolute top-4 left-4 z-10 text-slate-400 text-sm font-medium">
        Global interactions
      </div>
      <p className="sr-only">
        This map uses randomized display positions and does not show anyone's
        real location.
      </p>
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
          The interaction map is temporarily unavailable.
        </p>
      )}
      <svg
        viewBox="0 0 800 450"
        className="w-full h-auto drop-shadow-md"
        style={{ fill: '#334155' }}
      >
        <g className="countries">
          {geographies.map((geo, i) => (
            <path
              key={`path-${i}`}
              d={pathGenerator(geo) || ''}
              className="stroke-slate-700/50 stroke-[0.5] hover:fill-slate-600 transition-colors duration-300"
            />
          ))}
        </g>
        
        <g className="events">
          {events.map((ev) => {
            const coords = projection([ev.lng, ev.lat]);
            if (!coords) return null;
            const [cx, cy] = coords;
            
            return (
              <circle
                key={ev.id}
                cx={cx}
                cy={cy}
                r={4}
                className={`animate-ping origin-center ${
                  ev.isLocal ? 'fill-pink-500' : 'fill-sky-400'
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
          {/* Static core for the ping to emerge from */}
           {events.map((ev) => {
            const coords = projection([ev.lng, ev.lat]);
            if (!coords) return null;
            const [cx, cy] = coords;
            return (
              <circle
                key={`core-${ev.id}`}
                cx={cx}
                cy={cy}
                r={2}
                className={ev.isLocal ? 'fill-pink-400' : 'fill-sky-300'}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
