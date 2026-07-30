export interface ClickSubmission {
  eventId: string;
  count: 1;
  lat: number;
  lng: number;
}

export interface ClickEvent extends ClickSubmission {
  type: 'click';
  globalClicks: number;
}

export interface InitialStateEvent {
  type: 'init';
  globalClicks: number;
}

export type StreamData = ClickEvent | InitialStateEvent;

export interface ClickResponse {
  success: true;
  globalClicks: number;
}

export interface ApiError {
  error: string;
}
