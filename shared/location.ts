export const LOCATION_GRID_STEP = 0.5;

export interface CoarseCoordinates {
  lat: number;
  lng: number;
}

export function isCoarseCoordinate(value: number): boolean {
  return (
    Number.isFinite(value) &&
    Math.abs(
      value / LOCATION_GRID_STEP - Math.round(value / LOCATION_GRID_STEP),
    ) < 1e-8
  );
}

export function coarsenCoordinates(
  lat: number,
  lng: number,
): CoarseCoordinates | null {
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  const coarseLat = Math.max(
    -90,
    Math.min(90, Math.round(lat / LOCATION_GRID_STEP) * LOCATION_GRID_STEP),
  );
  let coarseLng = Math.max(
    -180,
    Math.min(180, Math.round(lng / LOCATION_GRID_STEP) * LOCATION_GRID_STEP),
  );
  if (coarseLng === 180) coarseLng = -180;
  return {lat: coarseLat, lng: coarseLng};
}
