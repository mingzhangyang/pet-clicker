export interface MapEvent {
  id: string;
  lat: number;
  lng: number;
  timestamp: number;
  isLocal?: boolean;
  locationId?: string;
}

/** One floating "+5 Affection"-style bubble spawned by a pet click. */
export interface FeedbackItem {
  id: string;
  x: number;
  y: number;
  rippleX?: number;
  rippleY?: number;
  text: string;
  expiresAt: number;
  /** A rapid-click combo gets a few extra particles riding along; everything
   *  else renders as plain text. */
  variant?: 'combo';
}
