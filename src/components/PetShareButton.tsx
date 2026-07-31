import {useEffect, useRef, useState} from 'react';
import {Check, Copy, Share2, X} from 'lucide-react';
import type {PetSummary} from '../../shared/types';
import type {PetShareSource} from '../../shared/product-analytics';
import {recordProductMetric} from '../lib/product-metrics';
import {useI18n} from '../lib/i18n';
import AppDialog from './AppDialog';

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
  const {t} = useI18n();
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
      setStatus(t('share.copied'));
    } catch {
      setManualUrl(url);
      setStatus(t('share.manual'));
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
        setStatus(t('share.shared'));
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
            className
              ? `min-h-11 ${className}`
              : 'flex min-h-11 items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-ink-muted transition hover:bg-info-surface hover:text-info'
          }
        >
          <Share2 className="h-4 w-4" />
          {t('game.share')}
        </button>
        {status && (
          <span className="mt-1 text-xs font-semibold text-info" role="status">
            {status}
          </span>
        )}
      </span>

      <AppDialog
        open={manualUrl !== null}
        onClose={() => setManualUrl(null)}
        title={t('share.title')}
        className="w-full max-w-md"
      >
        {manualUrl && (
          <section className="dialog-panel">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-ink">
                  {t('share.title')}
                </h2>
                <p className="mt-2 text-sm leading-6 text-ink-subtle">
                  {t('share.description')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualUrl(null)}
                className="icon-control"
                aria-label={t('share.close')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              ref={inputRef}
              readOnly
              value={manualUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-5 w-full rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-sm text-ink-body outline-none focus:border-info"
              aria-label={t('share.link')}
              data-dialog-autofocus
            />
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }}
                className="button-secondary"
              >
                <Copy className="h-4 w-4" />
                {t('share.select')}
              </button>
              <button
                type="button"
                onClick={() => setManualUrl(null)}
                className="button-primary bg-info-fill text-on-bright hover:bg-info-fill-hover"
              >
                <Check className="h-4 w-4" />
                {t('share.done')}
              </button>
            </div>
          </section>
        )}
      </AppDialog>
    </>
  );
}
