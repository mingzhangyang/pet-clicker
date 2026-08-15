import {useI18n} from '../lib/i18n';

interface BrandProps {
  compact?: boolean;
}

export default function Brand({compact = false}: BrandProps) {
  const {t} = useI18n();
  return (
    <a
      href="/"
      className="group inline-flex min-w-0 items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
      aria-label={t('brand.home')}
    >
      <img
        src="/brand/pet-clicker-mark.svg"
        alt=""
        width={compact ? 40 : 48}
        height={compact ? 40 : 48}
        className="drop-shadow-lg transition-transform group-hover:scale-105"
      />
      {/* The wordmark shortens rather than wraps: a wrapped second line would
          push the whole header taller on its own, on top of whatever height
          the pill cluster's own wrap already adds (see App.tsx's header row).
          In practice the cluster wraps away long before Brand is squeezed
          this far -- it's placed first and never shrinks to make room for a
          later item -- but a floor here still guards the case where Brand's
          own natural width can't fit the viewport at all. */}
      <span className="flex min-w-0 flex-col">
        {/* A floor, not a target: even in that extreme case there's always at
            least a partial label and an ellipsis, never a blank. */}
        <span
          className={`min-w-[3.5rem] truncate font-black tracking-tight text-ink ${
            compact ? 'text-lg' : 'text-xl'
          }`}
        >
          Pet Clicker
        </span>
        {!compact && (
          <span className="text-xs font-semibold tracking-wide text-ink-subtle">
            {t('brand.tagline')}
          </span>
        )}
      </span>
    </a>
  );
}
