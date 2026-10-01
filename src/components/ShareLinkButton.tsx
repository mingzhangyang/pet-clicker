import {useEffect, useRef, useState} from 'react';
import {Check, Copy, Share2, X} from 'lucide-react';
import {useI18n} from '../lib/i18n';
import AppDialog from './AppDialog';

interface ShareLinkButtonProps {
  url: string;
  title: string;
  text: string;
  label: string;
  className?: string;
  clipboardText?: string;
  onStart: () => void;
  onComplete: (outcome: 'native' | 'clipboard') => void;
}

function isShareCanceled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export default function ShareLinkButton({
  url,
  title,
  text,
  label,
  className,
  clipboardText,
  onStart,
  onComplete,
}: ShareLinkButtonProps) {
  const {t} = useI18n();
  const [status, setStatus] = useState('');
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // Copying a sentence plus link is labelled as a message, not a link, so the
  // manual fallback never names its contents wrongly.
  const copiesMessage = clipboardText !== undefined && clipboardText !== url;
  // Keyed on the destination only: share text can follow live data or the
  // locale, and must not close the manual dialog while someone is copying.
  useEffect(() => {
    setStatus('');
    setManualUrl(null);
  }, [url]);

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

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onComplete('clipboard');
      setStatus(t(copiesMessage ? 'share.messageCopied' : 'share.copied'));
    } catch {
      setManualUrl(url);
      setStatus(t(copiesMessage ? 'share.manualMessage' : 'share.manual'));
    }
  };

  const handleShare = async () => {
    onStart();
    setStatus('');

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text,
          url,
        });
        onComplete('native');
        setStatus(t('share.shared'));
        return;
      } catch (error) {
        if (isShareCanceled(error)) return;
      }
    }

    await copyLink(clipboardText ?? url);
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
          {label}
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
        title={t(copiesMessage ? 'share.messageTitle' : 'share.title')}
        className="max-w-md"
      >
        {manualUrl && (
          <section className="dialog-panel">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-ink">
                  {t(copiesMessage ? 'share.messageTitle' : 'share.title')}
                </h2>
                <p className="mt-2 text-sm leading-6 text-ink-subtle">
                  {t(
                    copiesMessage
                      ? 'share.messageDescription'
                      : 'share.description',
                  )}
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
            {copiesMessage ? (
              <textarea
                ref={inputRef}
                readOnly
                rows={4}
                value={manualUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-5 w-full resize-none rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-sm leading-6 text-ink-body outline-none focus:border-info"
                aria-label={t('share.message')}
                data-dialog-autofocus
              />
            ) : (
              <input
                ref={inputRef}
                readOnly
                value={manualUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-5 w-full rounded-xl border border-hairline bg-surface-sunken px-4 py-3 text-sm text-ink-body outline-none focus:border-info"
                aria-label={t('share.link')}
                data-dialog-autofocus
              />
            )}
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
                {t(copiesMessage ? 'share.selectMessage' : 'share.select')}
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
