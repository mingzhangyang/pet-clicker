import {Moon, Sun} from 'lucide-react';
import {useI18n} from '../lib/i18n';
import {setTheme, useTheme} from '../lib/theme';

export default function ThemeToggle() {
  const {t} = useI18n();
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="icon-control"
      aria-label={next === 'light' ? t('theme.toLight') : t('theme.toDark')}
    >
      {next === 'light' ? (
        <Sun className="h-5 w-5" aria-hidden="true" />
      ) : (
        <Moon className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );
}
