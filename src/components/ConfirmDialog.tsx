import type {ReactNode} from 'react';
import {AlertTriangle, X} from 'lucide-react';
import AppDialog from './AppDialog';
import {useI18n} from '../lib/i18n';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  danger?: boolean;
  children?: ReactNode;
}

export default function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
  danger = false,
  children,
}: ConfirmDialogProps) {
  const {t} = useI18n();
  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={title}
      dismissible={!busy}
      className="max-w-md"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div>
            <AlertTriangle
              className={`h-5 w-5 ${danger ? 'text-danger' : 'text-warn'}`}
              aria-hidden="true"
            />
            <h2 className="mt-3 text-xl font-black text-ink">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="icon-control"
            aria-label={t('dialog.cancel')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-4 text-sm leading-6 text-ink-muted">{body}</p>
        {children}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="button-secondary">
            {t('dialog.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={danger ? 'button-danger' : 'button-primary'}
            data-dialog-autofocus
          >
            {confirmLabel}
          </button>
        </div>
      </section>
    </AppDialog>
  );
}
