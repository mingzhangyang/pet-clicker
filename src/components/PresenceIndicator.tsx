import {useI18n} from '../lib/i18n';

interface PresenceIndicatorProps {
  /** `null` until the first frame arrives over the stream -- nothing renders
   *  yet rather than showing a placeholder for an ambient, non-core stat. */
  count: number | null;
}

/**
 * A small "who else is here" pill next to the global counter.
 *
 * The count is an anonymous, aggregate gauge already computed by the Durable
 * Object for its own capacity metrics (`liveConnections()`) -- this only adds
 * a place to show it. `count <= 1` reads as "just you" rather than "1 person"
 * or, worse, "0 people": a lone visitor shouldn't be told the room is empty
 * when they're standing in it.
 */
export default function PresenceIndicator({count}: PresenceIndicatorProps) {
  const {t, formatNumber} = useI18n();
  if (count === null) return null;

  const alone = count <= 1;
  const full = alone ? t('presence.justYou') : t('presence.liveCount', {count: formatNumber(count)});

  return (
    // Below `sm` the text label is dropped and only the dot shows -- the
    // header is too narrow there to spend width on a second pill's copy
    // without crowding the brand name. The dot's colour and pulse still
    // carry "someone's here"; the full sentence stays for assistive tech.
    <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-surface-muted px-2.5 py-1.5">
      <span
        className={`presence-dot h-1.5 w-1.5 shrink-0 rounded-full ${
          alone ? 'bg-ink-subtle' : 'bg-success-fill'
        }`}
        aria-hidden="true"
      />
      <span className="sr-only">{full}</span>
      <span
        className="hidden text-[0.65rem] font-bold tabular-nums text-ink-muted sm:inline"
        aria-hidden="true"
      >
        {full}
      </span>
    </span>
  );
}
