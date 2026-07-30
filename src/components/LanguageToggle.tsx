import {Languages} from 'lucide-react';
import {useI18n} from '../lib/i18n';

export default function LanguageToggle() {
  const {locale, setLocale, t} = useI18n();
  const nextLocale = locale === 'en' ? 'zh' : 'en';
  return (
    <button
      type="button"
      onClick={() => setLocale(nextLocale)}
      className="icon-control min-w-11 gap-1.5 px-3 text-xs font-black"
      aria-label={`${t('language.label')}: ${
        locale === 'en' ? t('language.english') : t('language.chinese')
      }`}
    >
      <Languages className="h-4 w-4" aria-hidden="true" />
      {locale === 'en' ? '中文' : 'EN'}
    </button>
  );
}
