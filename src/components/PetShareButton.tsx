import {useEffect, useRef, useState} from 'react';
import {Check, Copy, Share2, X} from 'lucide-react';
import type {PetSummary} from '../../shared/types';
import type {PetShareSource} from '../../shared/product-analytics';
import {recordProductMetric} from '../lib/product-metrics';

interface PetShareButtonProps {
  pet: PetSummary;
  source: PetShareSource;
  className?: string;
}

function shareUrl(petId: string): string {
  return new URL(`/pet/${encodeURIComponent(petId)}/`, window.location.origin)
    .toString();
}

function isShareCanceled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export default function PetShareButton({
  pet,
  source,
  className,
}: PetShareButtonProps) {
  const [status, setStatus] = useState('');
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (manualUrl) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setManualUrl(null);
    };
    if (manualUrl) window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [manualUrl]);

  const complete = (outcome: 'native' | 'clipboard') => {
    recordProductMetric({
      event: 'pet_share_completed',
      petId: pet.id,
      source,
      outcome,
    });
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      complete('clipboard');
      setStatus('Link copied.');
    } catch {
      setManualUrl(url);
      setStatus('Copy the link from the dialog.');
    }
  };

  const handleShare = async () => {
    const url = shareUrl(pet.id);
    recordProductMetric({
      event: 'pet_share_started',
      petId: pet.id,
      source,
    });
    setStatus('');

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Meet ${pet.nickname} on Pet Clicker`,
          text: `Send ${pet.nickname} a little affection on Pet Clicker.`,
          url,
        });
        complete('native');
        setStatus('Shared.');
        return;
      } catch (error) {
        if (isShareCanceled(error)) return;
      }
    }

    await copyLink(url);
  };

  return (
    <>
      <span className="inline-flex flex-col items-center">
        <button
          type="button"
          onClick={() => void handleShare()}
          className={
            className ??
            'flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-slate-300 transition hover:bg-sky-500/10 hover:text-sky-200'
          }
        >
          <Share2 className="h-4 w-4" />
          Share this pet
        </button>
        {status && (
          <span className="mt-1 text-xs font-semibold text-sky-200" role="status">
            {status}
          </span>
        )}
      </span>

      {manualUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-share-title"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="manual-share-title" className="text-xl font-black text-white">
                  Copy this pet&apos;s link
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  Your browser could not copy automatically. Select the link
                  below and copy it manually.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualUrl(null)}
                className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close share dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              ref={inputRef}
              readOnly
              value={manualUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-5 w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-slate-200 outline-none focus:border-sky-400"
              aria-label="Pet share link"
            />
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }}
                className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm font-bold text-slate-200 hover:bg-slate-800"
              >
                <Copy className="h-4 w-4" />
                Select link
              </button>
              <button
                type="button"
                onClick={() => setManualUrl(null)}
                className="flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-sm font-black text-slate-950 hover:bg-sky-400"
              >
                <Check className="h-4 w-4" />
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
