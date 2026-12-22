import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Flag, X} from 'lucide-react';
import type {PetSummary, ReportReason} from '../../shared/types';
import {useI18n, type TranslationKey} from '../lib/i18n';
import AppDialog from './AppDialog';
import TurnstileWidget from './TurnstileWidget';

const REASONS: Array<{value: ReportReason; label: TranslationKey}> = [
  {value: 'not-a-pet', label: 'report.reason.not-a-pet'},
  {value: 'sexual', label: 'report.reason.sexual'},
  {value: 'violent', label: 'report.reason.violent'},
  {value: 'hate', label: 'report.reason.hate'},
  {value: 'personal-information', label: 'report.reason.personal-information'},
  {value: 'spam', label: 'report.reason.spam'},
  {value: 'other', label: 'report.reason.other'},
];

interface PetReportDialogProps {
  pet: PetSummary | null;
  siteKey: string;
  onClose: () => void;
}

export default function PetReportDialog({
  pet,
  siteKey,
  onClose,
}: PetReportDialogProps) {
  const {t} = useI18n();
  const [reason, setReason] = useState<ReportReason>('not-a-pet');
  const [token, setToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const handleToken = useCallback((value: string | null) => setToken(value), []);

  useEffect(() => {
    setReason('not-a-pet');
    setToken(null);
    setSubmitting(false);
    setMessage(null);
    setSubmitted(false);
  }, [pet?.id]);

  if (!pet) {
    return null;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) {
      setMessage(t('report.error.verification'));
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/pets/${pet.id}/report`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({reason, turnstileToken: token}),
      });
      if (!response.ok) {
        const body: unknown = await response.json();
        const message =
          typeof body === 'object' &&
          body !== null &&
          typeof (body as Record<string, unknown>).error === 'string'
            ? String((body as Record<string, unknown>).error)
            : t('report.error.generic');
        throw new Error(message);
      }
      setMessage(t('report.success'));
      setSubmitted(true);
    } catch (error) {
      setMessage(t('report.error.generic'));
      setToken(null);
      setTurnstileReset((current) => current + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppDialog
      open
      onClose={onClose}
      title={t('report.title', {name: pet.nickname})}
      dismissible={!submitting}
      className="max-w-md"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between">
          <div>
            <Flag className="h-5 w-5 text-warn" />
            <h2 className="mt-2 text-xl font-black">
              {t('report.title', {name: pet.nickname})}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-control"
            aria-label={t('report.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form className="mt-5 space-y-5" onSubmit={submit}>
          <label className="block">
            <span className="mb-2 block text-sm font-bold">{t('report.reason')}</span>
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value as ReportReason)}
              className="w-full rounded-xl border border-hairline bg-surface-sunken px-4 py-3"
            >
              {REASONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          </label>
          {!submitted && (
            <TurnstileWidget
              siteKey={siteKey}
              action="report"
              onToken={handleToken}
              resetSignal={turnstileReset}
            />
          )}
          {message && (
            <p className="text-sm text-ink-muted" role="status">
              {message}
            </p>
          )}
          <button
            type={submitted ? 'button' : 'submit'}
            disabled={submitting}
            onClick={submitted ? onClose : undefined}
            className="min-h-11 w-full rounded-xl bg-warn-fill px-4 py-3 font-black text-on-bright disabled:opacity-60"
            data-dialog-autofocus
          >
            {submitted
              ? t('report.done')
              : submitting
                ? t('report.sending')
                : t('report.send')}
          </button>
        </form>
      </section>
    </AppDialog>
  );
}
