import {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import {useI18n} from '../lib/i18n';
import {
  reachedGlobalMilestone,
  readStoredMilestone,
  writeStoredMilestone,
  GLOBAL_MILESTONE_DISMISSED_KEY,
  GLOBAL_MILESTONE_VIEWED_KEY,
} from '../lib/global-milestones';
import {recordProductMetric} from '../lib/product-metrics';
import ShareLinkButton from './ShareLinkButton';

/** Uses an authoritative stream/HTTP total only. Historical achievements are
 * visible on arrival; the live announcement is reserved for a new crossing.
 * Dismissal and the view metric are remembered per browser, so a closed card
 * stays closed until the next milestone and each milestone is counted once. */
export default function GlobalMilestone({count}: {count: number | null}) {
  const {t, formatNumber} = useI18n();
  const milestone = reachedGlobalMilestone(count);
  const [dismissed, setDismissed] = useState(() =>
    readStoredMilestone(GLOBAL_MILESTONE_DISMISSED_KEY),
  );
  const [announcement, setAnnouncement] = useState<number | null>(null);
  const previous = useRef<number | null>(null);
  // Fallback when storage is blocked and the stored value never updates.
  const recorded = useRef(0);
  const visible = milestone !== null && milestone > dismissed;
  useEffect(() => {
    if (
      milestone !== null &&
      previous.current !== null &&
      milestone > previous.current
    ) {
      setAnnouncement(milestone);
    }
    if (count !== null) previous.current = count;
    if (
      visible &&
      milestone > recorded.current &&
      milestone > readStoredMilestone(GLOBAL_MILESTONE_VIEWED_KEY)
    ) {
      recorded.current = milestone;
      writeStoredMilestone(GLOBAL_MILESTONE_VIEWED_KEY, milestone);
      recordProductMetric({event: 'global_milestone_viewed'});
    }
  }, [count, milestone, visible]);
  const dismiss = (value: number) => {
    writeStoredMilestone(GLOBAL_MILESTONE_DISMISSED_KEY, value);
    setDismissed(value);
  };
  const homeUrl = new URL('/', window.location.origin).toString();
  const total = milestone === null ? '' : formatNumber(milestone);
  return (
    <>
      {/* Mounted before any announcement so screen readers pick up the
          change even when the card itself appears in the same render. */}
      <span className="sr-only" role="status">
        {announcement !== null &&
          t('global.milestoneBody', {count: formatNumber(announcement)})}
      </span>
      {visible && (
        <aside
          className="fact-paper fact-theme-dog mt-3 w-full rounded-2xl p-4"
          aria-label={t('global.milestoneTitle')}
        >
          <div className="flex items-start gap-3">
            <img
              src="/motifs/badge-jar.webp"
              alt=""
              width={44}
              height={42}
              className="mt-0.5 h-10 w-auto shrink-0 drop-shadow-sm"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-info-ink">
                {t('global.milestoneTitle')}
              </p>
              <p className="mt-1 text-xs leading-5 text-ink-body">
                {t('global.milestoneBody', {count: total})}
              </p>
            </div>
            <button
              type="button"
              className="icon-control -mr-2 -mt-2"
              aria-label={t('global.milestoneDismiss')}
              onClick={() => dismiss(milestone)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ShareLinkButton
            url={homeUrl}
            title={t('global.milestoneTitle')}
            text={t('global.milestoneShareText', {count: total})}
            clipboardText={`${t('global.milestoneShareText', {count: total})} ${homeUrl}`}
            label={t('global.milestoneShare')}
            className="mt-2 inline-flex items-center gap-2 text-xs font-bold text-info-ink"
            onStart={() =>
              recordProductMetric({event: 'global_milestone_share_started'})
            }
            onComplete={() =>
              recordProductMetric({event: 'global_milestone_share_completed'})
            }
          />
        </aside>
      )}
    </>
  );
}
