import { useEffect, useId, useRef, type ReactNode } from "react";

interface ModalProps {
  title: string;
  /** While true the dialog cannot be closed, so a save in progress is not lost from view. */
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A thin wrapper around the browser's own <dialog>. showModal() gives us the
 * focus trap, Escape key and screen-reader behaviour without a library.
 */
export function Modal({ title, busy = false, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      // React has already removed the dialog, so the browser cannot return focus by itself.
      // If the button that opened it is gone too (the bill was decided), go to the page.
      if (opener?.isConnected) opener.focus();
      else document.querySelector<HTMLElement>("main")?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Escape key. We close through state, not through the dialog itself.
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        // A click on the dimmed area around the box lands on the dialog element itself.
        if (event.target === ref.current && !busy) onClose();
      }}
    >
      <div className="modal__box">
        <h2 id={titleId} className="modal__title">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
