import {X} from 'lucide-react';
import {useI18n} from '../lib/i18n';

interface StreakMilestoneRevealProps {
  count: number;
  longestCount: number;
  onDismiss: () => void;
}

/**
 * The streak equivalent of `FactCardPreview`'s inline reveal -- same
 * `.fact-card-reveal fact-paper` glass system, but its own warm theme
 * (`.fact-theme-streak`) since it isn't a fact card and has nowhere to
 * "view more": dismissing it is the only action, on purpose. The copy
 * deliberately never frames a missed day as loss -- see `streak.milestoneBody`
 * in `i18n.tsx`.
 */
export default function StreakMilestoneReveal({
  count,
  longestCount,
  onDismiss,
}: StreakMilestoneRevealProps) {
  const {t} = useI18n();

  return (
    <aside className="fact-card-reveal fact-paper fact-preview-card fact-theme-streak streak-reveal w-full">
      {/* A static accent cropped from the user-supplied concept sheet -- see
          scripts/extract-motif-assets.mjs. Safe here because `.fact-paper`
          is always an opaque card surface in both themes. */}
      <img
        src="/motifs/decor-bunting.webp"
        alt=""
        className="streak-reveal-decor"
        aria-hidden="true"
      />
      <div className="relative flex items-center justify-between gap-3 border-b border-[var(--fact-rule)] pb-3">
        <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.14em] text-[var(--fact-category-ink)]">
          <span className="streak-flame-icon" aria-hidden="true" />
          {t('streak.milestoneEyebrow')}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="icon-control -mr-3 -my-2 shrink-0"
          aria-label={t('streak.dismiss')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="relative mt-4">
        <h2 className="text-xl font-black text-ink">
          {t('streak.milestoneTitle', {count})}
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-ink-muted">
          {t('streak.milestoneTeaser', {count})}
        </p>
        <p className="mt-3 text-sm leading-6 text-ink-body">
          {t('streak.milestoneBody')}
        </p>
        {longestCount > count && (
          <p className="mt-3 text-xs font-bold text-ink-subtle">
            {t('streak.personalBest', {count: longestCount})}
          </p>
        )}
      </div>
    </aside>
  );
}
