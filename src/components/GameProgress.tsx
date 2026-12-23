import {Sparkles} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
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
  onOpenStreak?: () => void;
  unlockedFactCardIds?: readonly FactCardId[];
}

export default function GameProgress({
  progress,
  unlockedFactCards,
  totalFactCards,
  onOpenFactCards,
  streakCount,
  onOpenStreak,
  unlockedFactCardIds,
}: GameProgressProps) {
  const {t} = useI18n();
  const previousLevelRef = useRef(progress.level);
  const [levelPulse, setLevelPulse] = useState<'a' | 'b' | undefined>(
    undefined,
  );
  useEffect(() => {
    if (progress.level > previousLevelRef.current) {
      setLevelPulse((current) => (current === 'a' ? 'b' : 'a'));
    }
    previousLevelRef.current = progress.level;
  }, [progress.level]);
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
      className="level-up-card w-full rounded-2xl border border-hairline bg-surface-translucent p-3 shadow-sm sm:p-4"
      data-level-pulse={levelPulse}
      aria-label={t('game.level', {level: progress.level})}
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-5">
        <div className="min-w-0 flex-[1_1_12rem]">
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold">
            <span className="flex items-center gap-1.5 text-ink-muted">
              <Sparkles className="size-4 text-accent-icon" aria-hidden="true" />
              {t('game.yourAffection')}
            </span>
            <span className="font-black text-accent-ink">
              {t('game.level', {level: progress.level})}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-3">
            <div
              className="h-3 flex-1 overflow-hidden rounded-full bg-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.affection}
              aria-valuetext={t('game.progress', {current: progress.affection})}
              aria-label={t('game.yourAffection')}
            >
              <div
                className="affection-bar-fill h-full rounded-full bg-gradient-to-r from-accent to-rose-400 transition-[width] duration-300 motion-reduce:transition-none"
                data-near-full={progress.affection >= 80 ? 'true' : undefined}
                style={{width: `${progress.affection}%`}}
              />
            </div>
            <span className="text-xs font-bold text-ink-muted tabular-nums">
              {progress.affection}/100
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.6875rem] font-black uppercase tracking-[0.12em] text-ink-subtle">
                    {t('facts.collection')}
                  </span>
                  <span className="mt-0.5 block font-black text-accent-ink">
                    {unlockedFactCards}/{totalFactCards}
                  </span>
                </span>
                <span className="fact-collection-mini-progress" aria-hidden="true">
                  <span
                    style={{
                      width: `${(unlockedFactCards / totalFactCards) * 100}%`,
                    }}
                  />
                </span>
              </button>
            )}
          {streakCount !== undefined && (
            <StreakBadge count={streakCount} onClick={onOpenStreak} />
          )}
        </div>
      </div>
      {goals && (goals.level !== null || goals.streakDays !== null) && (
        <div className="mt-2 border-t border-dashed border-hairline pt-2 text-xs leading-5 text-ink-muted">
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
