import {useEffect, useRef, useState} from 'react';
import {useI18n} from '../lib/i18n';
import {useTheme} from '../lib/theme';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: 'light' | 'dark';
      action?: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScript: Promise<void> | null = null;

function loadTurnstile(): Promise<void> {
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileScript) {
    return turnstileScript;
  }

  turnstileScript = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-pet-clicker-turnstile]',
    );
    const script = existing ?? document.createElement('script');
    const onLoad = () => resolve();
    const onError = () => {
      // Clear the cached promise and remove the failed tag so reopening the
      // dialog or retrying on a recovered connection can fetch the script again.
      turnstileScript = null;
      script.remove();
      reject(new Error('load failed'));
    };
    script.addEventListener('load', onLoad, {once: true});
    script.addEventListener('error', onError, {once: true});
    if (!existing) {
      script.src =
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.petClickerTurnstile = 'true';
      document.head.append(script);
    }
  });

  return turnstileScript;
}

interface TurnstileWidgetProps {
  siteKey: string;
  action?: 'upload' | 'report';
  onToken: (token: string | null) => void;
  resetSignal?: number;
}

export default function TurnstileWidget({
  siteKey,
  action,
  onToken,
  resetSignal = 0,
}: TurnstileWidgetProps) {
  const {t} = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    let disposed = false;
    let widgetId: string | null = null;
    setLoadError(false);
    onToken(null);

    void loadTurnstile()
      .then(() => {
        if (disposed || !containerRef.current || !window.turnstile) {
          return;
        }
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          ...(action ? {action} : {}),
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => {
            onToken(null);
            setLoadError(true);
          },
        });
      })
      .catch(() => {
        if (!disposed) {
          setLoadError(true);
        }
      });

    return () => {
      disposed = true;
      if (widgetId && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [action, onToken, resetSignal, siteKey, theme]);

  return (
    <div>
      <div ref={containerRef} className="min-h-[65px]" />
      {loadError && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {t('turnstile.loadFailed')}
        </p>
      )}
    </div>
  );
}
