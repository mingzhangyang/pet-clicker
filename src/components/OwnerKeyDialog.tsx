import {Check, Copy, Eye, EyeOff, KeyRound, X} from 'lucide-react';
import {useRef, useState, type FormEvent} from 'react';
import type {OwnedPet} from '../../shared/types';
import {useI18n} from '../lib/i18n';
import {isRecord} from '../lib/pet-guards';
import {isOwnedPet} from '../lib/stream-guards';
import AppDialog from './AppDialog';

const OWNER_TOKEN_PATTERN = /^[0-9a-f]{64}$/iu;

interface OwnerKeyDialogProps {
  open: boolean;
  ownerToken: string | null;
  onClose: () => void;
  onRestored: (token: string, pet: OwnedPet) => boolean;
}

export default function OwnerKeyDialog({
  open,
  ownerToken,
  onClose,
  onRestored,
}: OwnerKeyDialogProps) {
  const {t} = useI18n();
  const [revealed, setRevealed] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const [restoreInput, setRestoreInput] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);
  const currentKeyRef = useRef<HTMLInputElement | null>(null);

  const copyCurrentKey = async () => {
    if (!ownerToken) return;
    try {
      await navigator.clipboard.writeText(ownerToken);
      setCopyStatus(t('ownerKey.copied'));
    } catch {
      setRevealed(true);
      setCopyStatus(t('ownerKey.copyFailed'));
      window.requestAnimationFrame(() => {
        currentKeyRef.current?.focus();
        currentKeyRef.current?.select();
      });
    }
  };

  const handleRestore = async (event: FormEvent) => {
    event.preventDefault();
    if (restoring) return;
    const candidate = restoreInput.trim().toLowerCase();
    setRestoreError(null);
    setRestoreSuccess(null);

    if (!OWNER_TOKEN_PATTERN.test(candidate)) {
      setRestoreError(t('ownerKey.invalidFormat'));
      return;
    }

    setRestoring(true);
    try {
      const response = await fetch('/api/my-pet', {
        headers: {Authorization: `Bearer ${candidate}`},
      });
      if (response.status === 401 || response.status === 204) {
        setRestoreError(t('ownerKey.notFound'));
        return;
      }
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(data) || !isOwnedPet(data.pet)) {
        setRestoreError(t('ownerKey.verifyFailed'));
        return;
      }
      const saved = onRestored(candidate, data.pet);
      setRestoreInput('');
      setRestoreSuccess(
        saved
          ? t('ownerKey.restored', {name: data.pet.nickname})
          : t('ownerKey.restoredNoStorage'),
      );
    } catch {
      setRestoreError(t('ownerKey.verifyFailed'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('ownerKey.title')}
      className="max-w-lg"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div>
            <KeyRound className="h-6 w-6 text-info" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-black text-ink">
              {t('ownerKey.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-control"
            aria-label={t('ownerKey.close')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-6 text-ink-muted">
          {t('ownerKey.intro')}
        </p>

        {ownerToken && (
          <div className="mt-5 rounded-2xl border border-hairline bg-surface-sunken p-4">
            <label
              htmlFor="current-owner-key"
              className="block text-xs font-bold uppercase tracking-[0.12em] text-ink-subtle"
            >
              {t('ownerKey.currentLabel')}
            </label>
            <input
              id="current-owner-key"
              ref={currentKeyRef}
              type={revealed ? 'text' : 'password'}
              readOnly
              value={ownerToken}
              onFocus={(event) => {
                if (revealed) event.currentTarget.select();
              }}
              className="mt-2 w-full rounded-xl border border-hairline bg-surface px-3 py-2.5 font-mono text-xs text-ink-body outline-none focus:border-info"
              autoComplete="off"
              spellCheck={false}
            />
            <p className="mt-2 text-xs leading-5 text-ink-muted">
              {t('ownerKey.backupHint')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyCurrentKey()}
                className="button-primary"
                data-dialog-autofocus
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t('ownerKey.copy')}
              </button>
              <button
                type="button"
                onClick={() => setRevealed((shown) => !shown)}
                className="button-secondary"
              >
                {revealed ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
                {revealed ? t('ownerKey.hide') : t('ownerKey.show')}
              </button>
            </div>
            {copyStatus && (
              <p
                className="mt-2 text-xs font-semibold text-info"
                role="status"
              >
                {copyStatus}
              </p>
            )}
          </div>
        )}

        <form onSubmit={(event) => void handleRestore(event)} className="mt-5">
          <h3 className="text-sm font-black text-ink">
            {t('ownerKey.restoreTitle')}
          </h3>
          <label
            htmlFor="restore-owner-key"
            className="mt-2 block text-xs font-semibold text-ink-muted"
          >
            {t('ownerKey.restoreLabel')}
          </label>
          <input
            id="restore-owner-key"
            type="text"
            value={restoreInput}
            onChange={(event) => {
              setRestoreInput(event.target.value);
              setRestoreError(null);
            }}
            placeholder={t('ownerKey.restorePlaceholder')}
            autoComplete="off"
            spellCheck={false}
            className="mt-1.5 w-full rounded-xl border border-hairline bg-surface-sunken px-3 py-2.5 font-mono text-xs text-ink-body outline-none focus:border-info"
            aria-invalid={restoreError ? 'true' : undefined}
            aria-describedby={restoreError ? 'restore-owner-key-error' : undefined}
            data-dialog-autofocus={ownerToken ? undefined : true}
          />
          {restoreError && (
            <p
              id="restore-owner-key-error"
              role="alert"
              className="mt-2 text-xs font-semibold text-danger"
            >
              {restoreError}
            </p>
          )}
          {restoreSuccess && (
            <p
              role="status"
              className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-success"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              {restoreSuccess}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="button-secondary"
            >
              {t('notice.dismiss')}
            </button>
            <button
              type="submit"
              disabled={restoring || restoreInput.trim().length === 0}
              className="button-primary"
            >
              {restoring ? t('ownerKey.restoring') : t('ownerKey.restoreAction')}
            </button>
          </div>
        </form>
      </section>
    </AppDialog>
  );
}
