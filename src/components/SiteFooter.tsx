import {useI18n} from '../lib/i18n';

export default function SiteFooter() {
  const {t} = useI18n();
  return (
    <footer className="border-t border-hairline bg-canvas-veil px-6 py-8 text-sm text-ink-subtle">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-5 sm:flex-row">
        <p>
          {t('footer.by')}{' '}
          <a
            href="https://orangely.xyz/"
            className="font-semibold text-ink-body underline decoration-ink-subtle underline-offset-4 transition-colors hover:text-accent-ink"
          >
            {t('footer.brand')}
          </a>
          .
        </p>
        <nav aria-label={t('footer.nav')}>
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <li>
              <a className="footer-link" href="/journal/">
                {t('footer.journal')}
              </a>
            </li>
            <li>
              <a className="footer-link" href="/privacy/">
                {t('footer.privacy')}
              </a>
            </li>
            <li>
              <a className="footer-link" href="/terms/">
                {t('footer.terms')}
              </a>
            </li>
            <li>
              <a
                className="footer-link"
                href="mailto:privacy@petclicker.app"
              >
                {t('footer.contact')}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
