import {useI18n} from '../lib/i18n';

interface StreakBadgeProps {
  count: number;
  onClick?: () => void;
}

/**
 * A quiet day-count pill next to the fact-card trigger. Nothing renders for
 * a streak of zero (a first-ever visit, or right after a lapse resets it) --
 * there's no "0 days" to be gentle about, it just isn't shown yet.
 *
 * When `onClick` is supplied, the pill becomes an accessible dialog trigger so
 * returning visitors can inspect their personal best, grace-day rule, and next
 * milestone without crowding the main card.
 */
export default function StreakBadge({count, onClick}: StreakBadgeProps) {
  const {t} = useI18n();
  if (count <= 0) return null;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="streak-badge streak-badge-button"
        aria-label={t('streak.dayCountLabel', {count})}
        aria-haspopup="dialog"
      >
        <span className="streak-flame-icon" aria-hidden="true" />
        <span aria-hidden="true">{count}</span>
      </button>
    );
  }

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
