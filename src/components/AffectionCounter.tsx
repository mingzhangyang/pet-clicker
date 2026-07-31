import {Globe2} from 'lucide-react';
import {useI18n} from '../lib/i18n';

interface AffectionCounterProps {
  count: number;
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
  return (
    <div className="flex items-center gap-2 rounded-full border border-hairline bg-surface-muted px-3 py-1.5">
      <Globe2 className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
      {/* The name is carried by real text rather than an aria-label: a div has
          no role that permits naming, and giving it a live-region role would
          make a screen reader announce a counter that ticks constantly. */}
      <span className="sr-only">
        {`${t('game.globalAffection')}: ${formatNumber(count)}`}
      </span>
      <span
        className="hidden text-[0.65rem] font-bold uppercase tracking-wider text-ink-muted sm:inline"
        aria-hidden="true"
      >
        {t('game.globalAffection')}
      </span>
      <span
        className="bg-gradient-to-r from-counter-start to-counter-end bg-clip-text text-lg font-black tabular-nums text-transparent"
        aria-hidden="true"
      >
        {formatNumber(count)}
      </span>
    </div>
  );
}
