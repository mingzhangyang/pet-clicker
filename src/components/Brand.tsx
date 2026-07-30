import {useI18n} from '../lib/i18n';

interface BrandProps {
  compact?: boolean;
}

export default function Brand({compact = false}: BrandProps) {
  const {t} = useI18n();
  return (
    <a
      href="/"
      className="group inline-flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-4 focus-visible:ring-offset-slate-950"
      aria-label={t('brand.home')}
    >
      <img
        src="/brand/pet-clicker-mark.svg"
        alt=""
        width={compact ? 40 : 48}
        height={compact ? 40 : 48}
        className="drop-shadow-lg transition-transform group-hover:scale-105"
      />
      <span className="flex flex-col">
        <span
          className={`font-black tracking-tight text-white ${
            compact ? 'text-lg' : 'text-xl'
          }`}
        >
          Pet Clicker
        </span>
        {!compact && (
          <span className="text-xs font-semibold tracking-wide text-slate-400">
            {t('brand.tagline')}
          </span>
        )}
      </span>
    </a>
  );
}
