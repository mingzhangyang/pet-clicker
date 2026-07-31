import {useEffect, useRef, useState} from 'react';
import {useTheme} from '../lib/theme';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: 'light' | 'dark';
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
    if (existing) {
      existing.addEventListener('load', () => resolve(), {once: true});
      existing.addEventListener('error', () => reject(new Error('load failed')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.petClickerTurnstile = 'true';
    script.addEventListener('load', () => resolve(), {once: true});
    script.addEventListener('error', () => reject(new Error('load failed')), {
      once: true,
    });
    document.head.append(script);
  });

  return turnstileScript;
}

interface TurnstileWidgetProps {
  siteKey: string;
  onToken: (token: string | null) => void;
  resetSignal?: number;
}

export default function TurnstileWidget({
  siteKey,
  onToken,
  resetSignal = 0,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    let disposed = false;
    let widgetId: string | null = null;
    onToken(null);

    void loadTurnstile()
      .then(() => {
        if (disposed || !containerRef.current || !window.turnstile) {
          return;
        }
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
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
  }, [onToken, resetSignal, siteKey, theme]);

  return (
    <div>
      <div ref={containerRef} className="min-h-[65px]" />
      {loadError && (
        <p className="mt-2 text-sm text-danger">
          Human verification could not load. Check your connection and try
          again.
        </p>
      )}
    </div>
  );
}
