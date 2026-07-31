import {Globe2} from 'lucide-react';
import {useI18n} from '../lib/i18n';

interface AffectionCounterProps {
  /** `null` until the first total arrives over the stream. */
  count: number | null;
}

/**
 * The running global total, shown in the page header.
 *
 * The border is doing real work: without it the counter reads as loose text
 * pressed against the round settings control next to it. Giving it an edge of
 * its own separates the two without padding the header out.
 *
 * The label is dropped below `sm` for width, not because it is optional -- a
 * bare number in a header means nothing on its own, so the accessible name
 * always spells it out.
 */
export default function AffectionCounter({count}: AffectionCounterProps) {
  const {t, formatNumber} = useI18n();
  const ready = count !== null;
  return (
    <div className="flex items-center gap-2 rounded-full border border-hairline bg-surface-muted px-3 py-1.5">
      <Globe2 className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
      {/* The name is carried by real text rather than an aria-label: a div has
          no role that permits naming, and giving it a live-region role would
          make a screen reader announce a counter that ticks constantly. */}
      <span className="sr-only">
        {`${t('game.globalAffection')}: ${
          ready ? formatNumber(count) : t('game.affectionLoading')
        }`}
      </span>
      <span
        className="hidden text-[0.65rem] font-bold uppercase tracking-wider text-ink-muted sm:inline"
        aria-hidden="true"
      >
        {t('game.globalAffection')}
      </span>
      {/* Digits are tabular and the box reserves three of them, so ordinary
          counting cannot nudge the label beside it. Only crossing into a
          fourth digit resizes the pill, and it grows away from the controls. */}
      <span
        className={`min-w-[3ch] text-right text-lg font-black tabular-nums ${
          ready
            ? 'bg-gradient-to-r from-counter-start to-counter-end bg-clip-text text-transparent'
            : 'animate-pulse text-ink-subtle'
        }`}
        aria-hidden="true"
      >
        {ready ? formatNumber(count) : '—'}
      </span>
    </div>
  );
}
