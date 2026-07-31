import type {MouseEvent as ReactMouseEvent} from 'react';

export interface FeedbackOrigin {
  x: number;
  y: number;
}

/**
 * Viewport point the floating "+5 Affection" should rise from.
 *
 * Activating a button with Enter or Space still produces a click event, but one
 * with no pointer behind it: `detail` is 0 and `clientX`/`clientY` are both 0.
 * Using those directly puts the feedback off the top-left corner of the screen,
 * so a keyboard player sees no reward at all. Fall back to the middle of the
 * button itself, which is where a pointer would most likely have been.
 *
 * The caller positions the feedback with `position: fixed`, so these viewport
 * coordinates are used as-is and must not be offset by the scroll position.
 */
export function petFeedbackOrigin(
  event: ReactMouseEvent<HTMLElement>,
): FeedbackOrigin {
  if (event.detail > 0) {
    return {x: event.clientX, y: event.clientY};
  }

  const rect = event.currentTarget.getBoundingClientRect();
  return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
}
