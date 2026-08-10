import {Globe2} from 'lucide-react';
import {useI18n} from '../lib/i18n';

interface AffectionCounterProps {
  /** `null` until the first total arrives over the stream. */
  count: number | null;
}

/**
 * Past this, the grouped digits are wider than a phone header can spend on
 * them, so narrow screens switch to the short form. Below it the full number
 * still fits, and seeing the last digit move is most of the counter's charm --
 * `9,999` is five characters, `10,000` is six.
 */
const COMPACT_FROM = 10_000;

/**
 * The running global total, shown in the page header.
 *
 * The border is doing real work: without it the counter reads as loose text
 * pressed against the round settings control next to it. Giving it an edge of
 * its own separates the two without padding the header out.
 *
 * The full label is shortened below `sm`, but it remains visible. A bare
 * number (or the loading dash) in a header means nothing to a first-time
 * visitor, even when the accessible name is correct.
 */
export default function AffectionCounter({count}: AffectionCounterProps) {
  const {t, formatNumber, formatCompactNumber} = useI18n();
  const ready = count !== null;
  const full = ready ? formatNumber(count) : '—';
  // Only the long totals are shortened, so the two spans hold the same string
  // on the small numbers a fresh deployment actually shows.
  const short =
    ready && count >= COMPACT_FROM ? formatCompactNumber(count) : full;
  const digits =
    'text-right text-lg font-black tabular-nums ' +
    (ready
      ? 'bg-gradient-to-r from-counter-start to-counter-end bg-clip-text text-transparent'
      : 'animate-pulse text-ink-subtle');
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-full border border-hairline bg-surface-muted px-3 py-1.5">
      {/* The ornament is desktop-only; the short visible label stays on phones
          so the dash and total still have an obvious meaning. */}
      <Globe2
        className="hidden h-4 w-4 shrink-0 text-info sm:block"
        aria-hidden="true"
      />
      {/* The name is carried by real text rather than an aria-label: a div has
          no role that permits naming, and giving it a live-region role would
          make a screen reader announce a counter that ticks constantly. The
          number here is always the exact one, whichever form is on screen. */}
      <span className="sr-only">
        {`${t('game.globalAffection')}: ${
          ready ? formatNumber(count) : t('game.affectionLoading')
        }`}
      </span>
      <span
        className="inline text-[0.65rem] font-bold uppercase tracking-wider text-ink-muted sm:hidden"
        aria-hidden="true"
      >
        {t('game.globalAffectionShort')}
      </span>
      <span
        className="hidden text-[0.65rem] font-bold uppercase tracking-wider text-ink-muted sm:inline"
        aria-hidden="true"
      >
        {t('game.globalAffection')}
      </span>
      {/* Digits are tabular and the box reserves three of them, so ordinary
          counting cannot nudge the label beside it. Only crossing into a
          fourth digit resizes the pill, and it grows away from the controls.

          A shortened total needs both forms in the markup, since which one
          fits is a question about the viewport that only CSS can answer. The
          pair is skipped whenever the two would read the same, so the common
          case leaves one number in the DOM rather than a hidden twin. */}
      {short === full ? (
        <span className={`min-w-[3ch] ${digits}`} aria-hidden="true">
          {full}
        </span>
      ) : (
        <>
          <span className={`min-w-[3ch] sm:hidden ${digits}`} aria-hidden="true">
            {short}
          </span>
          <span
            className={`hidden min-w-[3ch] sm:inline ${digits}`}
            aria-hidden="true"
          >
            {full}
          </span>
        </>
      )}
    </div>
  );
}
