import type { ReactNode } from 'react';

/**
 * What a sheet holds (#121): its name and Close on a row a finger can take it by, and under them
 * its contents, which scroll when they are longer than the screen.
 */
export function SheetFrame({
  id,
  title,
  onClose,
  children,
}: {
  /** The heading's id, given to the Sheet as `labelledBy`. */
  id: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex max-h-[calc(88dvh-1.25rem)] flex-col text-left">
      <div
        data-sheet-grip=""
        className="flex shrink-0 touch-none items-center justify-between gap-3 px-4 pt-1 pb-1"
      >
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="tap min-h-11 px-2 text-sm font-semibold text-carbon"
        >
          Close
        </button>
      </div>
      <div className="flex flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </div>
  );
}
