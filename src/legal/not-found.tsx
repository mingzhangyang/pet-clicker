import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import Brand from '../components/Brand';
import SiteFooter from '../components/SiteFooter';
import '../index.css';

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="px-6 py-6">
        <div className="mx-auto w-full max-w-4xl">
          <Brand compact />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 py-20 text-center">
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-pink-400">
            404 — Missing pet
          </p>
          <h1 className="mt-4 text-5xl font-black tracking-tight text-white sm:text-6xl">
            This page wandered off.
          </h1>
          <p className="mx-auto mt-5 max-w-lg text-lg leading-8 text-slate-300">
            The cat is still waiting on the home page, along with the global
            counter.
          </p>
          <a
            href="/"
            className="mt-8 inline-flex rounded-full bg-pink-500 px-6 py-3 font-bold text-white shadow-lg shadow-pink-500/20 transition-colors hover:bg-pink-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300 focus-visible:ring-offset-4 focus-visible:ring-offset-slate-950"
          >
            Return to Pet Clicker
          </a>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NotFound />
  </StrictMode>,
);
