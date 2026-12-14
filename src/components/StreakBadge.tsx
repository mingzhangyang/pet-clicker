import {useI18n} from '../lib/i18n';

interface StreakBadgeProps {
  count: number;
}

/**
 * A quiet day-count pill next to the fact-card trigger. Nothing renders for
 * a streak of zero (a first-ever visit, or right after a lapse resets it) --
 * there's no "0 days" to be gentle about, it just isn't shown yet.
 */
export default function StreakBadge({count}: StreakBadgeProps) {
  const {t} = useI18n();
  if (count <= 0) return null;

  return (
    <span
      className="streak-badge"
      role="img"
      aria-label={t('streak.dayCountLabel', {count})}
    >
      <span className="streak-flame-icon" aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
    </span>
  );
}
