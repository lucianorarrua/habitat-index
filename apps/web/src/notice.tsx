import type { ReactNode } from "react";

type Props = { children: ReactNode; action?: string | undefined; onAction?: () => void };

/** What the visitor has to know about the map, over it, with what can be done about it. */
export function Notice({ children, action, onAction }: Props) {
  return (
    <div data-covers-map className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 rounded-panel bg-surface px-4 py-2 text-center shadow-float">
      <p className="py-1.5">{children}</p>
      {action && (
        <button type="button" className="h-11 rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}
