import {Sparkles} from 'lucide-react';
import {useI18n} from '../lib/i18n';

export default function ComboCelebration({count}: {count: number | null}) {
  const {t} = useI18n();
  return (
    <p
      role="status"
      className={
        count === null
          ? 'sr-only'
          : 'text-center text-sm font-bold text-accent-ink'
      }
    >
      {count !== null && (
        <span
          key={count}
          className="combo-celebration inline-flex items-center gap-2"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t('game.comboMilestone', {count})}
        </span>
      )}
    </p>
  );
}
