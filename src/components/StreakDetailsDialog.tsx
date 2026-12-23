import {X} from 'lucide-react';
import {useI18n} from '../lib/i18n';
import {nextStreakMilestone} from '../lib/streak';
import {nextRewardGoals} from '../lib/reward-goals';
import type {FactCardId} from '../lib/fact-card-catalog';
import AppDialog from './AppDialog';

interface StreakDetailsDialogProps {
  open: boolean;
  count: number;
  longestCount: number;
  level: number;
  unlockedFactCardIds: readonly FactCardId[];
  onClose: () => void;
}

export default function StreakDetailsDialog({
  open,
  count,
  longestCount,
  level,
  unlockedFactCardIds,
  onClose,
}: StreakDetailsDialogProps) {
  const {t} = useI18n();
  const best = Math.max(count, longestCount);
  const nextMilestone = nextStreakMilestone(count);
  const nextCardGoal = nextRewardGoals(unlockedFactCardIds, level, count);

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('streak.detailsTitle')}
      className="max-w-md"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/motifs/badge-plant.webp"
              alt=""
              width={48}
              height={46}
              className="h-12 w-auto shrink-0 drop-shadow-sm"
              aria-hidden="true"
            />
            <div>
              <p className="fact-overline flex items-center gap-1.5 text-warn">
                <span className="streak-flame-icon" aria-hidden="true" />
                {t('streak.milestoneEyebrow')}
              </p>
              <h2 className="mt-1.5 text-2xl font-black text-ink">
                {count === 1
                  ? t('streak.currentDaySingle')
                  : t('streak.currentDays', {count})}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-control"
            aria-label={t('streak.detailsClose')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-6 text-ink-muted">
          {t('streak.milestoneBody')}
        </p>

        <dl className="mt-4 space-y-2 rounded-2xl border border-hairline bg-surface-sunken p-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="font-bold text-ink-body">
              {t('streak.personalBest', {count: best})}
            </dt>
          </div>
          <div className="text-xs font-semibold leading-5 text-ink-muted">
            {nextMilestone !== null
              ? t('streak.nextMilestone', {days: nextMilestone})
              : t('streak.allMilestones')}
          </div>
          {nextCardGoal.streakDays !== null && (
            <div className="border-t border-dashed border-hairline pt-2 text-xs leading-5 text-ink-muted">
              {t('facts.nextStreakReward', {days: nextCardGoal.streakDays})}
            </div>
          )}
        </dl>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="button-primary"
            data-dialog-autofocus
          >
            {t('notice.dismiss')}
          </button>
        </div>
      </section>
    </AppDialog>
  );
}
