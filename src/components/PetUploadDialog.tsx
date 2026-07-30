import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {ImagePlus, ShieldCheck, X} from 'lucide-react';
import type {PetUploadResponse} from '../../shared/types';
import TurnstileWidget from './TurnstileWidget';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function isPetUploadResponse(value: unknown): value is PetUploadResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.pet === 'object' &&
    candidate.pet !== null &&
    typeof (candidate.pet as Record<string, unknown>).id === 'string'
  );
}

interface PetUploadDialogProps {
  open: boolean;
  ownerToken: string | null;
  siteKey: string;
  onClose: () => void;
  onUploaded: (response: PetUploadResponse) => void;
}

export default function PetUploadDialog({
  open,
  ownerToken,
  siteKey,
  onClose,
  onUploaded,
}: PetUploadDialogProps) {
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setImage(null);
      setPreviewUrl(null);
      setNickname('');
      setBio('');
      setConsent(false);
      setTurnstileToken(null);
      setError(null);
      setSubmitting(false);
    }
  }, [open, previewUrl]);

  if (!open) {
    return null;
  }

  const selectImage = (file: File | undefined) => {
    setError(null);
    if (!file) {
      return;
    }
    if (!ACCEPTED_TYPES.has(file.type) || file.size > MAX_IMAGE_BYTES) {
      setError('Choose a JPEG, PNG, WebP, or GIF image under 10 MB.');
      return;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setImage(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!image || !nickname.trim() || !consent || !turnstileToken) {
      setError('Add a photo and nickname, consent to publishing, and verify.');
      return;
    }

    const form = new FormData();
    form.set('image', image);
    form.set('nickname', nickname);
    form.set('bio', bio);
    form.set('publishConsent', 'true');
    form.set('turnstileToken', turnstileToken);

    setSubmitting(true);
    try {
      const response = await fetch('/api/pets', {
        method: 'POST',
        headers: ownerToken
          ? {Authorization: `Bearer ${ownerToken}`}
          : undefined,
        body: form,
      });
      const data: unknown = await response.json();
      if (!response.ok || !isPetUploadResponse(data)) {
        const message =
          typeof data === 'object' &&
          data !== null &&
          typeof (data as Record<string, unknown>).error === 'string'
            ? String((data as Record<string, unknown>).error)
            : 'Your pet could not be submitted.';
        throw new Error(message);
      }
      onUploaded(data);
      onClose();
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : 'Your pet could not be submitted.',
      );
      setTurnstileToken(null);
      setTurnstileReset((current) => current + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pet-upload-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-pink-400">
              Join the community
            </p>
            <h2 id="pet-upload-title" className="mt-2 text-2xl font-black">
              Share your pet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-full p-2 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Close upload dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form className="mt-6 space-y-5" onSubmit={submit}>
          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
              Pet photo
            </span>
            <span className="flex cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-pink-400/40 bg-slate-950/50 p-4 text-center hover:border-pink-400">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected pet preview"
                  className="h-48 w-full rounded-xl object-contain"
                />
              ) : (
                <span className="flex h-32 flex-col items-center justify-center gap-3 text-slate-400">
                  <ImagePlus className="h-8 w-8 text-pink-400" />
                  JPEG, PNG, WebP, or GIF up to 10 MB
                </span>
              )}
              <input
                type="file"
                className="sr-only"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => selectImage(event.target.files?.[0])}
              />
            </span>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
              Pet nickname
            </span>
            <input
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              maxLength={30}
              required
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-pink-400"
              placeholder="Mochi"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-bold text-slate-200">
              Short introduction
            </span>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={160}
              rows={3}
              className="w-full resize-none rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-pink-400"
              placeholder="Professional blanket inspector."
            />
            <span className="mt-1 block text-right text-xs text-slate-500">
              {bio.length}/160
            </span>
          </label>

          <label className="flex items-start gap-3 rounded-xl bg-slate-950/60 p-4 text-sm leading-6 text-slate-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 h-4 w-4 accent-pink-500"
            />
            <span>
              I have permission to share this photo and agree that it may be
              shown publicly for up to 90 days after moderation.
            </span>
          </label>

          <TurnstileWidget
            siteKey={siteKey}
            onToken={handleTurnstileToken}
            resetSignal={turnstileReset}
          />

          <div className="flex gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-xs leading-5 text-emerald-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            The server removes photo metadata, creates a smaller WebP copy, and
            reviews it before publication.
          </div>

          {error && (
            <p role="alert" className="text-sm font-semibold text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-pink-500 px-5 py-3 font-black text-white transition hover:bg-pink-400 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : ownerToken ? 'Replace my pet' : 'Submit for review'}
          </button>
        </form>
      </section>
    </div>
  );
}
