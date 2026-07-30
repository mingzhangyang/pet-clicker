import type {ReactNode} from 'react';
import Brand from '../components/Brand';
import SiteFooter from '../components/SiteFooter';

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
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 px-6 py-5">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <Brand compact />
          <a className="footer-link" href="/">
            Back to the game
          </a>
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
            <p className="mt-5 text-sm text-slate-500">
              Effective and last updated: July 30, 2026
            </p>
          </header>
          {children}
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
