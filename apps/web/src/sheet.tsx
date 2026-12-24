import type { ReactNode, Ref } from "react";
import { CloseIcon } from "./icons.tsx";

type Props = { ref: Ref<HTMLDialogElement>; title: string; tone: "shell" | "surface"; footer: string; onClose?: () => void; children: ReactNode };

/** A modal sheet: the whole screen on a phone, a column at the left on a desktop. A native dialog keeps the focus inside and closes with Escape. */
export function Sheet({ ref, title, tone, footer, onClose, children }: Props) {
  const isShell = tone === "shell";
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={`h-dvh w-full desktop:w-[32rem] ${isShell ? "on-dark bg-shell text-surface" : "bg-surface"}`}>
      <div className="flex h-full flex-col">
        <form method="dialog" className="flex shrink-0 items-center justify-between py-2 pr-2 pl-4">
          <h2 className="text-title font-semibold">{title}</h2>
          <button className="grid size-11 place-items-center rounded-control" aria-label="Cerrar">
            <CloseIcon />
          </button>
        </form>
        <div className="scroll-slim flex-1 overflow-y-auto px-4 pt-2 pb-6">{children}</div>
        <form method="dialog" className={`shrink-0 p-3 ${isShell ? "bg-shell-deep" : "border-t border-joint"}`}>
          <button className={`h-12 w-full rounded-control font-semibold ${isShell ? "bg-surface text-shell" : "bg-shell text-surface"}`}>{footer}</button>
        </form>
      </div>
    </dialog>
  );
}
