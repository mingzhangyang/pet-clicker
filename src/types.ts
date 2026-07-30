export interface MapEvent {
  id: string;
  lat: number;
  lng: number;
  timestamp: number;
  isLocal?: boolean;
  locationId?: string;
}
