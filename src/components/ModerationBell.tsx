import {Bell} from 'lucide-react';
import {useI18n} from '../lib/i18n';

interface ModerationBellProps {
  unread: boolean;
  onOpen: () => void;
}

/**
 * Header control that surfaces the result of a safety review.
 *
 * Human review lands hours or days after the upload, long after the tab was
 * closed, so the dot is what actually delivers the news on the owner's next
 * visit. The state lives in the accessible name as well as the dot: a bare red
 * circle says nothing to a screen reader, and little to someone who cannot
 * distinguish it from the surrounding slate.
 */
export default function ModerationBell({unread, onOpen}: ModerationBellProps) {
  const {t} = useI18n();
  return (
    <button
      type="button"
      onClick={onOpen}
      className="icon-control relative"
      aria-label={unread ? t('notice.unread') : t('notice.none')}
    >
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unread && (
        <span
          className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-rose-500"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
