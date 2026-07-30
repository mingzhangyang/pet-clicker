import {
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type ReactNode,
} from 'react';

interface AppDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  dismissible?: boolean;
  className?: string;
}

export default function AppDialog({
  open,
  onClose,
  title,
  children,
  dismissible = true,
  className = '',
}: AppDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      openerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
      // Whatever showModal itself focused; anything else means the content
      // moved focus and a delayed frame must not yank it back.
      const openedOn = document.activeElement;
      document.body.classList.add('dialog-open');
      window.requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && active !== openedOn && dialog.contains(active)) return;
        const target = dialog.querySelector<HTMLElement>(
          '[data-dialog-autofocus], input:not([type="hidden"]), select, textarea, button',
        );
        target?.focus();
      });
    } else if (!open && dialog.open) {
      dialog.close();
    }
    return () => {
      document.body.classList.remove('dialog-open');
      if (dialog.open) dialog.close();
    };
  }, [open]);

  if (!open) return null;

  const close = () => {
    if (!dismissible) return;
    onClose();
    window.requestAnimationFrame(() => openerRef.current?.focus());
  };

  const handleBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`app-dialog ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onMouseDown={handleBackdrop}
    >
      <span id={titleId} className="sr-only">
        {title}
      </span>
      {children}
    </dialog>
  );
}
