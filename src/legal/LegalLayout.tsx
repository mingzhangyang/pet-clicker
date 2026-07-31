import {useEffect, type ReactNode} from 'react';
import Brand from '../components/Brand';
import SettingsMenu from '../components/SettingsMenu';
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
    <div className="flex min-h-screen flex-col bg-canvas text-ink-strong">
      <header className="border-b border-hairline px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <Brand compact />
          <div className="flex items-center gap-3">
            <SettingsMenu />
            <a className="footer-link" href="/">
              {t('nav.backToGame')}
            </a>
          </div>
        </div>
      </header>
      <main className="flex-1 px-6 py-14 sm:py-20">
        <div className="mx-auto w-full max-w-3xl">
          {/* Outside the article on purpose: `.legal-document p` is unlayered,
              so it beats every utility a paragraph inside carries. While this
              header lived in there, the eyebrow's colour and the updated line's
              size were silently discarded. */}
          <header className="mb-12 border-b border-hairline pb-10">
            {/* `accent-ink`, not `accent-icon`: the lighter pink is 4.39:1 on
                the light canvas, which is under AA for this text. It stays fine
                for the icons it is named after. */}
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-accent-ink">
              {eyebrow}
            </p>
            <h1 className="text-4xl font-black tracking-tight text-ink sm:text-5xl">
              {title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-ink-muted">
              {description}
            </p>
            <p className="mt-5 text-sm text-ink-muted">
              {t('legal.updated')}
            </p>
          </header>
          <article className="legal-document">{children}</article>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
