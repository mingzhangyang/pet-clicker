import {Languages} from 'lucide-react';
import {useI18n} from '../../lib/i18n';

/** Menu form of the language switch. */
export default function LanguageOption() {
  const {locale, setLocale, t} = useI18n();
  const nextLocale = locale === 'en' ? 'zh' : 'en';
  return (
    <button
      type="button"
      onClick={() => setLocale(nextLocale)}
      className="menu-item"
      aria-label={`${t('language.label')}: ${
        locale === 'en' ? t('language.english') : t('language.chinese')
      }`}
    >
      <Languages className="h-4 w-4 shrink-0" aria-hidden="true" />
      {locale === 'en' ? '中文' : 'English'}
    </button>
  );
}
