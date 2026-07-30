import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Flag, X} from 'lucide-react';
import type {PetSummary, ReportReason} from '../../shared/types';
import TurnstileWidget from './TurnstileWidget';

const REASONS: Array<{value: ReportReason; label: string}> = [
  {value: 'not-a-pet', label: 'Not a pet or animal'},
  {value: 'sexual', label: 'Sexual content'},
  {value: 'violent', label: 'Graphic or violent content'},
  {value: 'hate', label: 'Hateful content'},
  {value: 'personal-information', label: 'Personal information'},
  {value: 'spam', label: 'Spam or promotion'},
  {value: 'other', label: 'Another safety concern'},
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
      setMessage('Complete human verification first.');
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
            : 'The report could not be submitted.';
        throw new Error(message);
      }
      setMessage('Thank you. This pet will be reviewed.');
      setSubmitted(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Report failed.');
      setToken(null);
      setTurnstileReset((current) => current + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <Flag className="h-5 w-5 text-amber-400" />
            <h2 id="report-title" className="mt-2 text-xl font-black">
              Report {pet.nickname}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-white/10"
            aria-label="Close report dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form className="mt-5 space-y-5" onSubmit={submit}>
          <label className="block">
            <span className="mb-2 block text-sm font-bold">Reason</span>
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value as ReportReason)}
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3"
            >
              {REASONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {!submitted && (
            <TurnstileWidget
              siteKey={siteKey}
              onToken={handleToken}
              resetSignal={turnstileReset}
            />
          )}
          {message && (
            <p className="text-sm text-slate-300" role="status">
              {message}
            </p>
          )}
          <button
            type={submitted ? 'button' : 'submit'}
            disabled={submitting}
            onClick={submitted ? onClose : undefined}
            className="w-full rounded-xl bg-amber-500 px-4 py-3 font-black text-slate-950 disabled:opacity-60"
          >
            {submitted ? 'Done' : submitting ? 'Sending…' : 'Send report'}
          </button>
        </form>
      </section>
    </div>
  );
}
