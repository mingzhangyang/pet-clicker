import {useEffect, useState} from 'react';
import type {FeedbackItem} from '../types';

// Matches the `.pet-feedback` animation. Past that the element is fully
// transparent, so keeping it is keeping a node nobody can see.
const FEEDBACK_LIFETIME_MS = 700;
// How soon a sweep that cleared nothing tries again. See the sweep effect.
const FEEDBACK_SWEEP_RETRY_MS = 16;
// A ceiling for the pathological case -- a held-down mouse, a script -- so the
// list cannot outgrow what a screen could show even if a sweep is delayed.
const MAX_FLOATING_TEXTS = 30;

/**
 * The "+combo"-style text bubbles a pet click spawns at the cursor.
 * Self-expiring: a caller adds one and never explicitly removes it.
 */
export default function useFloatingFeedback() {
  const [items, setItems] = useState<FeedbackItem[]>([]);

  const add = (item: Omit<FeedbackItem, 'expiresAt'>) => {
    setItems((current) =>
      [
        ...current,
        {...item, expiresAt: Date.now() + FEEDBACK_LIFETIME_MS},
      ].slice(-MAX_FLOATING_TEXTS),
    );
  };

  // Aimed at the oldest entry rather than restarted on every change. Petting is
  // the one thing a visitor does continuously, and a timer that resets on each
  // new label never fired at all under a steady click -- the finished
  // animations just accumulated. Entries are appended in order, so the head is
  // always the next to go, and one sweep clears everything already due.
  //
  // A sweep that clears nothing re-arms itself. A timeout can run a hair before
  // the deadline it was handed -- the clock the scheduler works from is not the
  // one `Date.now()` reads -- and then the filter drops no entry, which leaves
  // the head, and so this effect's dependency, exactly as it was. Without the
  // retry the effect would never run again, no later timer would ever be
  // scheduled, and every label from that moment on would stay in the document
  // for the life of the tab. That is the accumulation this sweep exists to
  // prevent, reappearing through a door the first fix left open.
  const nextExpiry = items[0]?.expiresAt;
  useEffect(() => {
    if (nextExpiry === undefined) {
      return;
    }
    let timeout = 0;
    const sweep = () => {
      const now = Date.now();
      setItems((texts) => texts.filter((text) => text.expiresAt > now));
      timeout = window.setTimeout(sweep, FEEDBACK_SWEEP_RETRY_MS);
    };
    timeout = window.setTimeout(sweep, Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [nextExpiry]);

  return {items, add};
}
