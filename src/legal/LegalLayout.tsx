import {useEffect, type ReactNode} from 'react';
import Brand from '../components/Brand';
import LanguageToggle from '../components/LanguageToggle';
import SiteFooter from '../components/SiteFooter';
import {useI18n} from '../lib/i18n';

interface LegalLayoutProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export default function LegalLayout({
  eyebrow,
  title,
  description,
  children,
}: LegalLayoutProps) {
  const {t} = useI18n();
  useEffect(() => {
    document.title = `${title} — Pet Clicker`;
    const descriptionMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    descriptionMeta?.setAttribute('content', description);
  }, [description, title]);
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <Brand compact />
          <div className="flex items-center gap-3">
            <LanguageToggle />
            <a className="footer-link" href="/">
              {t('nav.backToGame')}
            </a>
          </div>
        </div>
      </header>
      <main className="flex-1 px-6 py-14 sm:py-20">
        <article className="legal-document mx-auto w-full max-w-3xl">
          <header className="mb-12 border-b border-white/10 pb-10">
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-pink-400">
              {eyebrow}
            </p>
            <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
              {title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
              {description}
            </p>
            <p className="mt-5 text-sm text-slate-300">
              {t('legal.updated')}
            </p>
          </header>
          {children}
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
