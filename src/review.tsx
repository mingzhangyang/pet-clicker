import {StrictMode, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Check, ShieldAlert, X} from 'lucide-react';
import type {
  ReportReason,
  ReviewDecision,
  ReviewReportSummary,
  ReviewSession,
} from '../shared/types';
import Brand from './components/Brand';
import ConfirmDialog from './components/ConfirmDialog';
import SettingsMenu from './components/SettingsMenu';
import {
  LocaleProvider,
  useI18n,
  type Locale,
  type TranslationKey,
} from './lib/i18n';
import './index.css';

const REPORT_REASON_KEYS: Record<ReportReason, TranslationKey> = {
  'not-a-pet': 'report.reason.not-a-pet',
  sexual: 'report.reason.sexual',
  violent: 'report.reason.violent',
  hate: 'report.reason.hate',
  'personal-information': 'report.reason.personal-information',
  spam: 'report.reason.spam',
  other: 'report.reason.other',
};

const REJECT_PRESETS: Array<{
  id: string;
  label: Record<Locale, string>;
  message: string;
}> = [
  {
    id: 'default',
    label: {en: 'Standard message', zh: '默认提示'},
    message: '',
  },
  {
    id: 'not-a-pet',
    label: {en: 'Not a pet or animal', zh: '不是真实的宠物或动物'},
    message: 'Please submit a clear photo of a real pet or animal.',
  },
  {
    id: 'personal-information',
    label: {en: 'Personal information visible', zh: '包含可见个人信息'},
    message: 'Could not be kept public because personal information was visible.',
  },
  {
    id: 'guidelines',
    label: {en: 'Unsafe or inappropriate content', zh: '不符合全年龄社区规范'},
    message: 'This submission does not meet our all-ages community guidelines.',
  },
  {
    id: 'spam-or-unclear',
    label: {en: 'Spam, promotion, or unclear photo', zh: '广告推广或照片不清晰'},
    message: 'Please share a clear pet photo without spam or promotional content.',
  },
  {
    id: 'custom',
    label: {en: 'Write a custom note…', zh: '自定义说明…'},
    message: '',
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReviewReportSummary(value: unknown): value is ReviewReportSummary {
  return (
    isRecord(value) &&
    typeof value.total === 'number' &&
    Number.isFinite(value.total) &&
    Array.isArray(value.reasons) &&
    value.reasons.every(
      (item) =>
        isRecord(item) &&
        typeof item.reason === 'string' &&
        item.reason in REPORT_REASON_KEYS &&
        typeof item.count === 'number' &&
        Number.isFinite(item.count),
    )
  );
}

function isReviewSession(value: unknown): value is ReviewSession {
  return (
    isRecord(value) &&
    isRecord(value.pet) &&
    typeof value.pet.id === 'string' &&
    typeof value.pet.nickname === 'string' &&
    typeof value.pet.bio === 'string' &&
    (value.caseKind === 'upload' || value.caseKind === 'report') &&
    typeof value.expiresAt === 'string' &&
    (value.reportSummary === undefined ||
      isReviewReportSummary(value.reportSummary))
  );
}

function ReviewApp() {
  const {locale, t, formatDate} = useI18n();
  const zh = locale === 'zh';
  const tRef = useRef(t);
  tRef.current = t;
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [message, setMessage] = useState(() => t('review.opening'));
  const [submitting, setSubmitting] = useState(false);
  const [resolved, setResolved] = useState(false);
  const [pendingDecision, setPendingDecision] =
    useState<ReviewDecision | null>(null);
  const [reasonPreset, setReasonPreset] = useState('default');
  const [customReason, setCustomReason] = useState('');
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
    const selectedPreset = REJECT_PRESETS.find(
      (preset) => preset.id === reasonPreset,
    );
    const chosenReason =
      decision === 'approve'
        ? ''
        : reasonPreset === 'custom'
          ? customReason.trim()
          : (selectedPreset?.message ?? '');
    try {
      const response = await fetch('/api/review/resolve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          token,
          decision,
          ...(chosenReason ? {reason: chosenReason} : {}),
        }),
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
            <SettingsMenu />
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
                  <h2 className="min-w-0 break-words text-2xl font-black">
                    {session.pet.nickname}
                  </h2>
                  <span className="rounded-full bg-warn-surface px-3 py-1 text-xs font-bold uppercase tracking-wide text-warn">
                    {session.caseKind}
                  </span>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words leading-7 text-ink-muted">
                  {session.pet.bio || '—'}
                </p>
                {session.caseKind === 'report' &&
                  session.reportSummary &&
                  session.reportSummary.reasons.length > 0 && (
                    <div className="mt-4 rounded-xl border border-warn-line bg-warn-surface p-4 text-sm text-warn-ink">
                      <p className="font-bold">
                        {zh
                          ? `收到 ${session.reportSummary.total} 条举报`
                          : `${session.reportSummary.total} ${
                              session.reportSummary.total === 1
                                ? 'report'
                                : 'reports'
                            } received`}
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {session.reportSummary.reasons.map(({reason, count}) => (
                          <li key={reason}>
                            {t(REPORT_REASON_KEYS[reason])}
                            {count > 1 ? ` × ${count}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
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
        onClose={() => {
          setPendingDecision(null);
          setReasonPreset('default');
          setCustomReason('');
        }}
        onConfirm={() => {
          if (pendingDecision) void resolve(pendingDecision);
        }}
        busy={submitting}
        danger={pendingDecision !== 'approve'}
      >
        {pendingDecision !== null && pendingDecision !== 'approve' && (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-ink-body">
                {zh ? '展示给主人的说明（可选）' : 'Note shown to owner (optional)'}
              </span>
              <select
                value={reasonPreset}
                onChange={(event) => setReasonPreset(event.target.value)}
                disabled={submitting}
                className="w-full rounded-xl border border-hairline bg-surface-sunken px-3 py-2.5 text-sm text-ink"
              >
                {REJECT_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label[locale]}
                  </option>
                ))}
              </select>
            </label>
            {reasonPreset === 'custom' && (
              <label className="block">
                <span className="sr-only">
                  {zh ? '自定义审核说明' : 'Custom moderation note'}
                </span>
                <textarea
                  value={customReason}
                  onChange={(event) => setCustomReason(event.target.value)}
                  maxLength={240}
                  rows={3}
                  disabled={submitting}
                  placeholder={
                    zh
                      ? '输入简短说明（最多 240 字，留空则使用默认提示）'
                      : 'Brief note shown to the owner (up to 240 characters)'
                  }
                  className="scroll-quiet w-full resize-none rounded-xl border border-hairline bg-surface-sunken px-3 py-2.5 text-sm text-ink"
                />
                <span className="mt-1 block text-right text-xs text-ink-muted">
                  {customReason.length}/240
                </span>
              </label>
            )}
          </div>
        )}
      </ConfirmDialog>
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
