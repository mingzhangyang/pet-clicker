import {StrictMode, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Check, ShieldAlert, X} from 'lucide-react';
import type {ReviewDecision, ReviewSession} from '../shared/types';
import Brand from './components/Brand';
import ConfirmDialog from './components/ConfirmDialog';
import LanguageToggle from './components/LanguageToggle';
import ThemeToggle from './components/ThemeToggle';
import {LocaleProvider, useI18n} from './lib/i18n';
import './index.css';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReviewSession(value: unknown): value is ReviewSession {
  return (
    isRecord(value) &&
    isRecord(value.pet) &&
    typeof value.pet.id === 'string' &&
    typeof value.pet.nickname === 'string' &&
    typeof value.pet.bio === 'string' &&
    (value.caseKind === 'upload' || value.caseKind === 'report') &&
    typeof value.expiresAt === 'string'
  );
}

function ReviewApp() {
  const {t, formatDate} = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [message, setMessage] = useState(() => t('review.opening'));
  const [submitting, setSubmitting] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [pendingDecision, setPendingDecision] =
    useState<ReviewDecision | null>(null);
  const [token] = useState(() => window.location.hash.slice(1));

  useEffect(() => {
    document.title = `${t('review.title')} — Pet Clicker`;
  }, [t]);

  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname);
    if (!/^[0-9a-f]{64}$/u.test(token)) {
      setMessage(tRef.current('review.invalid'));
      return;
    }

    let disposed = false;
    let objectUrl: string | null = null;
    const load = async () => {
      const sessionResponse = await fetch('/api/review/session', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      });
      const sessionData: unknown = await sessionResponse.json();
      if (!sessionResponse.ok || !isReviewSession(sessionData)) {
        throw new Error(tRef.current('review.invalid'));
      }
      const imageResponse = await fetch('/api/review/image', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!imageResponse.ok) {
        throw new Error(tRef.current('review.imageMissing'));
      }
      objectUrl = URL.createObjectURL(await imageResponse.blob());
      if (!disposed) {
        setSession(sessionData);
        setImageUrl(objectUrl);
        setMessage('');
      }
    };
    void load().catch((error: unknown) => {
      if (!disposed) {
        setMessage(
          error instanceof Error ? error.message : tRef.current('review.invalid'),
        );
      }
    });
    return () => {
      disposed = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [token]);

  const resolve = async (decision: ReviewDecision) => {
    if (!session || submitting || resolved) {
      return;
    }
    const action =
      decision === 'approve'
        ? session.caseKind === 'report'
          ? t('review.keep')
          : t('review.publish')
        : session.caseKind === 'report'
          ? t('review.remove')
          : t('review.reject');

    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token, decision}),
      });
      if (!response.ok) {
        const body: unknown = await response.json();
        const error =
          isRecord(body) && typeof body.error === 'string'
            ? body.error
            : t('review.saveFailed');
        throw new Error(error);
      }
      setResolved(true);
      setPendingDecision(null);
      setMessage(t('review.saved', {action}));
    } catch (error) {
      setMessage(t('review.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const negativeDecision: ReviewDecision =
    session?.caseKind === 'report' ? 'remove' : 'reject';

  return (
    <div className="min-h-screen bg-canvas px-6 py-8 text-ink-strong">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between border-b border-hairline pb-6">
          <Brand compact />
          <div className="flex items-center gap-3">
            <LanguageToggle />
            <ThemeToggle />
            <span className="hidden items-center gap-2 text-sm font-bold text-warn sm:flex">
              <ShieldAlert className="h-4 w-4" /> {t('review.private')}
            </span>
          </div>
        </header>

        <main className="py-10">
          <h1 className="text-3xl font-black">{t('review.title')}</h1>
          <p className="mt-3 text-sm leading-6 text-ink-subtle">
            {t('review.description')}
          </p>

          {session && imageUrl && (
            <section className="mt-8 overflow-hidden rounded-3xl border border-hairline bg-surface">
              <img
                src={imageUrl}
                alt={`Moderation submission for ${session.pet.nickname}`}
                className="max-h-[34rem] w-full bg-surface-sunken object-contain"
              />
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-2xl font-black">{session.pet.nickname}</h2>
                  <span className="rounded-full bg-warn-surface px-3 py-1 text-xs font-bold uppercase tracking-wide text-warn">
                    {session.caseKind}
                  </span>
                </div>
                <p className="mt-3 whitespace-pre-wrap leading-7 text-ink-muted">
                  {session.pet.bio || '—'}
                </p>
                {session.pet.moderationMessage && (
                  <p className="mt-4 rounded-xl border border-warn-line bg-warn-surface p-4 text-sm leading-6 text-warn-ink">
                    {t('review.reason', {reason: session.pet.moderationMessage})}
                  </p>
                )}
                <p className="mt-4 text-xs text-ink-muted">
                  {t('review.expires', {date: formatDate(session.expiresAt)})}
                </p>
              </div>
            </section>
          )}

          <p
            className={`mt-6 min-h-6 text-sm font-semibold ${
              resolved ? 'text-success' : 'text-ink-muted'
            }`}
            role="status"
          >
            {message}
          </p>

          {session && !resolved && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingDecision('approve')}
                className="flex items-center justify-center gap-2 rounded-xl bg-success-fill px-5 py-3 font-black text-on-bright disabled:opacity-60"
              >
                <Check className="h-5 w-5" />
                {session.caseKind === 'report'
                  ? t('review.keep')
                  : t('review.publish')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPendingDecision(negativeDecision)}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-danger-fill px-5 py-3 font-black text-on-accent hover:bg-danger-fill-hover disabled:opacity-60"
              >
                <X className="h-5 w-5" />
                {session.caseKind === 'report'
                  ? t('review.remove')
                  : t('review.reject')}
              </button>
            </div>
          )}
        </main>
      </div>
      <ConfirmDialog
        open={pendingDecision !== null}
        title={t('review.confirmTitle')}
        body={t('review.confirmBody')}
        confirmLabel={
          pendingDecision === 'approve'
            ? session?.caseKind === 'report'
              ? t('review.keep')
              : t('review.publish')
            : session?.caseKind === 'report'
              ? t('review.remove')
              : t('review.reject')
        }
        onClose={() => setPendingDecision(null)}
        onConfirm={() => {
          if (pendingDecision) void resolve(pendingDecision);
        }}
        busy={submitting}
        danger={pendingDecision !== 'approve'}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <ReviewApp />
    </LocaleProvider>
  </StrictMode>,
);
