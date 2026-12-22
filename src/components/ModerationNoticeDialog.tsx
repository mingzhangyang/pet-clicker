import {CheckCircle2, Clock, X, XCircle} from 'lucide-react';
import AppDialog from './AppDialog';
import PetShareButton from './PetShareButton';
import {useI18n} from '../lib/i18n';
import type {PetStatus, PetSummary} from '../../shared/types';

interface ModerationNoticeDialogProps {
  open: boolean;
  status: PetStatus | null;
  pet?: PetSummary | null;
  headline: string;
  detail?: string;
  onClose: () => void;
}

const TONES = {
  approved: {Icon: CheckCircle2, className: 'text-success'},
  rejected: {Icon: XCircle, className: 'text-danger'},
  neutral: {Icon: Clock, className: 'text-info'},
} as const;

function toneFor(status: PetStatus | null) {
  if (status === 'approved') return TONES.approved;
  if (status === 'rejected') return TONES.rejected;
  return TONES.neutral;
}

/**
 * What the notification bell actually opens.
 *
 * The outcome used to be written into the status line at the foot of the game
 * section, roughly 1,100px below a bell that lives in the header — so the one
 * gesture that asks "what happened to my pet?" changed nothing an owner could
 * see. A modal puts the answer where the click was.
 */
export default function ModerationNoticeDialog({
  open,
  status,
  pet,
  headline,
  detail,
  onClose,
}: ModerationNoticeDialogProps) {
  const {t} = useI18n();
  const {Icon, className} = toneFor(status);
  const canShare = status === 'approved' && Boolean(pet);
  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={t('notice.title')}
      className="max-w-md"
    >
      <section className="dialog-panel">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Icon className={`h-6 w-6 ${className}`} aria-hidden="true" />
            <h2 className="mt-3 text-xl font-black text-ink">
              {t('notice.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-control"
            aria-label={t('notice.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-4 text-sm font-bold leading-6 text-ink-body">
          {headline}
        </p>
        {detail && (
          <p className="mt-2 break-words text-sm leading-6 text-ink-muted">
            {detail}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-start justify-end gap-2">
          {canShare && pet && (
            <PetShareButton
              pet={pet}
              source="home"
              className="button-primary"
            />
          )}
          <button
            type="button"
            onClick={onClose}
            className={canShare ? 'button-secondary' : 'button-primary'}
            data-dialog-autofocus
          >
            {t('notice.dismiss')}
          </button>
        </div>
      </section>
    </AppDialog>
  );
}
