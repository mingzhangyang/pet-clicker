import {BookOpen, Info, KeyRound, Settings, Volume2, VolumeX} from 'lucide-react';
import {useEffect, useId, useRef, useState} from 'react';
import {useI18n} from '../lib/i18n';
import LanguageOption from './settings/LanguageOption';
import ThemeOption from './settings/ThemeOption';

interface SettingsMenuProps {
  /** Omitted on pages that never play anything, such as the legal pages. */
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  /** Omitted on pages that do not manage an owner's published pet. */
  onOpenOwnerKey?: () => void;
}

/**
 * Collapses the display settings behind one control.
 *
 * The header has to fit a brand, a notification bell and the global counter at
 * 320px, which three separate icon buttons did not. Notifications deliberately
 * stay outside: a dot the visitor has to open a menu to discover is not a
 * notification.
 *
 * A disclosure rather than a `role="menu"` widget -- the contents are ordinary
 * toggles that keep their own pressed state, so menu semantics would promise
 * arrow-key navigation this does not implement, and would hide those states.
 */
export default function SettingsMenu({
  soundEnabled,
  onToggleSound,
  onOpenOwnerKey,
}: SettingsMenuProps) {
  const {t} = useI18n();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    // Focus leaving the group closes it, which covers Tab as well as a click
    // landing on another control.
    const onFocusIn = (event: FocusEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((current) => !current)}
        className="icon-control"
        aria-label={open ? t('menu.close') : t('menu.open')}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <Settings className="h-5 w-5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute right-0 top-full z-50 mt-2 flex min-w-max max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-2xl border border-hairline bg-surface p-2 shadow-xl"
        >
          <LanguageOption />
          <ThemeOption />
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              className="menu-item"
              aria-pressed={soundEnabled}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {soundEnabled ? t('sound.mute') : t('sound.enable')}
            </button>
          )}
          {onOpenOwnerKey && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenOwnerKey();
              }}
              className="menu-item"
            >
              <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('menu.ownerKey')}
            </button>
          )}
          {/* A link, not a toggle: it leaves the page, so it sits below a
              hairline instead of pretending to be another switch. */}
          <a
            href="/about/"
            className="menu-item mt-1 border-t border-hairline"
          >
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('menu.about')}
          </a>
          <a href="/journal/" className="menu-item">
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('menu.journal')}
          </a>
        </div>
      )}
    </div>
  );
}
