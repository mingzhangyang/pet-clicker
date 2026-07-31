import {StrictMode, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Brand from '../components/Brand';
import SettingsMenu from '../components/SettingsMenu';
import SiteFooter from '../components/SiteFooter';
import {LocaleProvider, useI18n} from '../lib/i18n';
import '../index.css';

function NotFound() {
  const {t} = useI18n();
  useEffect(() => {
    document.title = `${t('notFound.eyebrow')} — Pet Clicker`;
  }, [t]);
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink-strong">
      <header className="px-6 py-6">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between">
          <Brand compact />
          <div className="flex items-center gap-1.5">
            <SettingsMenu />
          </div>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-20 text-center">
        <div>
          {/* See LegalLayout: the same eyebrow on the same canvas, so the same
              darker pink. */}
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-accent-ink">
            {t('notFound.eyebrow')}
          </p>
          <h1 className="mt-4 text-5xl font-black tracking-tight text-ink sm:text-6xl">
            {t('notFound.title')}
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-lg leading-8 text-ink-muted">
            {t('notFound.body')}
          </p>
          <a
            href="/"
            className="mt-8 inline-flex min-h-11 items-center rounded-full bg-accent px-6 py-3 font-bold text-on-accent shadow-lg shadow-pink-500/20 transition-colors hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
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
