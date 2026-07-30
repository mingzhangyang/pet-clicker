export default function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-slate-950/80 px-6 py-8 text-sm text-slate-400">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-5 sm:flex-row">
        <p>
          A tiny game by{' '}
          <a
            href="https://orangely.xyz/"
            className="font-semibold text-slate-200 underline decoration-slate-600 underline-offset-4 transition-colors hover:text-pink-300"
          >
            Orangely
          </a>
          .
        </p>
        <nav aria-label="Legal and contact links">
          <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <li>
              <a className="footer-link" href="/privacy/">
                Privacy
              </a>
            </li>
            <li>
              <a className="footer-link" href="/terms/">
                Terms
              </a>
            </li>
            <li>
              <a
                className="footer-link"
                href="mailto:privacy@petclicker.app"
              >
                Contact
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
