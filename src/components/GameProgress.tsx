import {LibraryBig, Sparkles} from 'lucide-react';
import type {GameProgress as Progress} from '../hooks/useGameProgress';
import {useI18n} from '../lib/i18n';
import StreakBadge from './StreakBadge';
import {nextRewardGoals} from '../lib/reward-goals';
import type {FactCardId} from '../lib/fact-card-catalog';

interface GameProgressProps {
  progress: Progress;
  unlockedFactCards?: number;
  totalFactCards?: number;
  onOpenFactCards?: () => void;
  /** Omitted rather than 0 when a page (e.g. the share page) doesn't track
   *  a streak at all -- `StreakBadge` already hides itself at 0. */
  streakCount?: number;
  unlockedFactCardIds?: readonly FactCardId[];
}

export default function GameProgress({
  progress,
  unlockedFactCards,
  totalFactCards,
  onOpenFactCards,
  streakCount,
  unlockedFactCardIds,
}: GameProgressProps) {
  const {t} = useI18n();
  const goals = unlockedFactCardIds
    ? nextRewardGoals(unlockedFactCardIds, progress.level, streakCount ?? 0)
    : null;
  const collectionLabel =
    unlockedFactCards !== undefined &&
    totalFactCards !== undefined &&
    unlockedFactCards === totalFactCards
      ? t('facts.collectionComplete', {
          current: unlockedFactCards,
          total: totalFactCards,
        })
      : t('facts.collectionCount', {
          current: unlockedFactCards,
          total: totalFactCards,
        });
  return (
    <section
      className="w-full rounded-2xl border border-hairline bg-surface-translucent p-4 shadow-lg"
      aria-label={t('game.level', {level: progress.level})}
    >
      <div className="flex items-end justify-between gap-4 text-sm font-semibold">
        <span className="flex items-center gap-2 text-ink-muted">
          <Sparkles className="h-4 w-4 text-accent-icon" aria-hidden="true" />
          {t('game.yourAffection')}
        </span>
        <span className="font-black text-accent-ink">
          {t('game.level', {level: progress.level})}
        </span>
      </div>
      <div
        className="mt-2 h-3 w-full overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.affection}
        aria-valuetext={t('game.progress', {current: progress.affection})}
        aria-label={t('game.yourAffection')}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-400 transition-[width] duration-300 motion-reduce:transition-none"
          style={{width: `${progress.affection}%`}}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {onOpenFactCards &&
            unlockedFactCards !== undefined &&
            totalFactCards !== undefined && (
              <button
                type="button"
                onClick={onOpenFactCards}
                className="fact-collection-trigger group"
                aria-label={collectionLabel}
                aria-haspopup="dialog"
              >
                <span className="fact-collection-stack" aria-hidden="true">
                  <span />
                  <span />
                  <LibraryBig className="relative h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.6875rem] font-black uppercase tracking-[0.12em] text-ink-subtle">
                    {t('facts.collection')}
                  </span>
                  <span className="mt-0.5 block font-black text-accent-ink">
                    {unlockedFactCards}/{totalFactCards}
                  </span>
                </span>
                <span
                  className="fact-collection-mini-progress"
                  aria-hidden="true"
                >
                  <span
                    style={{
                      width: `${(unlockedFactCards / totalFactCards) * 100}%`,
                    }}
                  />
                </span>
              </button>
            )}
          {streakCount !== undefined && <StreakBadge count={streakCount} />}
        </div>
        <p className="shrink-0 text-xs font-bold text-ink-muted">
          {progress.affection}/100
        </p>
      </div>
      {goals && (goals.level !== null || goals.streakDays !== null) && (
        <div className="mt-3 space-y-1 border-t border-hairline pt-3 text-xs leading-5 text-ink-muted">
          {goals.level !== null && (
            <p>{t('facts.nextLevelReward', {level: goals.level})}</p>
          )}
          {goals.streakDays !== null && (
            <p>{t('facts.nextStreakReward', {days: goals.streakDays})}</p>
          )}
        </div>
      )}
    </section>
  );
}
