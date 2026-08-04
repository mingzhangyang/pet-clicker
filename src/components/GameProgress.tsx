import {LibraryBig, Sparkles} from 'lucide-react';
import type {GameProgress as Progress} from '../hooks/useGameProgress';
import {useI18n} from '../lib/i18n';

interface GameProgressProps {
  progress: Progress;
  unlockedFactCards?: number;
  totalFactCards?: number;
  onOpenFactCards?: () => void;
}

export default function GameProgress({
  progress,
  unlockedFactCards,
  totalFactCards,
  onOpenFactCards,
}: GameProgressProps) {
  const {t} = useI18n();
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
          {t('game.affection')}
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
        aria-label={t('game.affection')}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-400 transition-[width] duration-300 motion-reduce:transition-none"
          style={{width: `${progress.affection}%`}}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        {onOpenFactCards &&
          unlockedFactCards !== undefined &&
          totalFactCards !== undefined && (
            <button
              type="button"
              onClick={onOpenFactCards}
              className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-xs font-black text-accent-ink transition hover:bg-surface-hover"
              aria-haspopup="dialog"
            >
              <LibraryBig className="h-4 w-4 shrink-0" aria-hidden="true" />
              {collectionLabel}
            </button>
          )}
        <p className="shrink-0 text-xs font-bold text-ink-muted">
          {progress.affection}/100
        </p>
      </div>
    </section>
  );
}
