import {Moon, Sun} from 'lucide-react';
import {useI18n} from '../../lib/i18n';
import {setTheme, useTheme} from '../../lib/theme';

/** Menu form of the theme switch. */
export default function ThemeOption() {
  const {t} = useI18n();
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  const label = next === 'light' ? t('theme.toLight') : t('theme.toDark');
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="menu-item"
      aria-label={label}
    >
      {next === 'light' ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {label}
    </button>
  );
}
