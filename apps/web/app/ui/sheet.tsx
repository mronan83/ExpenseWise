'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A sheet that rises from the bottom over the screen, such as Capture (#117). It is modal while
 * open: the browser keeps focus inside it, closes it on Escape and hands focus back to whatever
 * opened it, and a tap on the dimmed screen outside it closes it too. Its contents exist only
 * while it is open, so no screen carries a hidden copy. Phase 2 lets it follow a finger (#119).
 */
export function Sheet({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** The id of the heading that names it. */
  labelledBy: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(event) => {
        // A tap on the backdrop, outside the sheet, closes it.
        if (event.target === event.currentTarget) onClose();
      }}
      className="mx-auto mt-auto mb-0 w-full max-w-md rounded-t-2xl border border-rule bg-sheet p-0 text-ink backdrop:bg-ink/40"
    >
      {open ? children : null}
    </dialog>
  );
}
