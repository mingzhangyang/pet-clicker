import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Brand from '../components/Brand';
import LanguageToggle from '../components/LanguageToggle';
import SiteFooter from '../components/SiteFooter';
import {LocaleProvider, useI18n} from '../lib/i18n';
import '../index.css';

function NotFound() {
  const {t} = useI18n();
  useEffect(() => {
    document.title = `${t('notFound.eyebrow')} — Pet Clicker`;
  }, [t]);
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="px-6 py-6">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between">
          <Brand compact />
          <LanguageToggle />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-20 text-center">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-pink-400">
            {t('notFound.eyebrow')}
          </p>
          <h1 className="mt-4 text-5xl font-black tracking-tight text-white sm:text-6xl">
            {t('notFound.title')}
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-lg leading-8 text-slate-300">
            {t('notFound.body')}
          </p>
          <a
            href="/"
            className="mt-8 inline-flex min-h-11 items-center rounded-full bg-pink-700 px-6 py-3 font-bold text-white shadow-lg shadow-pink-500/20 transition-colors hover:bg-pink-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300 focus-visible:ring-offset-4 focus-visible:ring-offset-slate-950"
          >
            {t('notFound.action')}
          </a>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <NotFound />
    </LocaleProvider>
  </StrictMode>,
);
