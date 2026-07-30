export interface MapEvent {
  id: string;
  lat: number;
  lng: number;
  timestamp: number;
  isLocal?: boolean;
}

export interface StreamData {
  type: 'init' | 'click';
  globalClicks: number;
  count?: number;
  lat?: number;
  lng?: number;
  isFake?: boolean;
}
