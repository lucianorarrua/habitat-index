import { type ComponentProps, type CSSProperties, type ReactNode, type Ref, useEffect, useRef } from "react";
import { ChevronIcon, CloseIcon } from "./icons.tsx";

type Props = {
  ref: Ref<HTMLElement>;
  /** The id of the title in `children`, which names the card. */
  titleId: string;
  /** Colours of the header, with a text colour that reads on it. */
  tone: string;
  /** For a tone that is no token, as the colour of a Band. */
  toneStyle?: CSSProperties | undefined;
  header: ReactNode;
  closeLabel: string;
  onClose: () => void;
  /** The way back to the panel it was opened from, when there is one. */
  back?: { label: string; onBack: () => void } | undefined;
  /** What stays above the scroll, under the header. */
  nav?: ReactNode;
  /** When it changes, the content goes back to its start. */
  contentKey?: string;
  children: ReactNode;
};

/** The title of what a card shows, which takes the focus when it opens. */
export const CardTitle = ({ className = "mb-3", ...props }: ComponentProps<"h2">) => (
  <h2 tabIndex={-1} className={`text-title font-semibold text-balance outline-none ${className}`} {...props} />
);

/**
 * The only card over the map: beside it, or a sheet from the bottom on an upright phone. It never blocks the map.
 * An Incident's detail and every panel are drawn in it, one at a time.
 */
export function FloatingCard({ ref, titleId, tone, toneStyle, header, closeLabel, onClose, back, nav, contentKey, children }: Props) {
  const body = useRef<HTMLDivElement>(null);
  const shownKey = useRef(contentKey);
  useEffect(() => {
    // Not on mount, when a panel may have brought into view what the visitor comes back to.
    if (shownKey.current === contentKey) return;
    shownKey.current = contentKey;
    body.current?.scrollTo(0, 0);
  }, [contentKey]);

  return (
    <section
      ref={ref}
      aria-labelledby={titleId}
      data-covers-map
      className="detail-in absolute inset-x-0 bottom-0 z-20 flex max-h-[60%] flex-col overflow-hidden rounded-t-panel bg-surface shadow-float beside:left-auto beside:bottom-auto beside:w-[372px] beside:rounded-panel max-desktop:beside:top-2 max-desktop:beside:right-2 max-desktop:beside:max-h-[calc(100%-1rem)] desktop:top-6 desktop:right-6 desktop:max-h-[calc(100%-5rem)]"
    >
      <div className={`flex shrink-0 items-center gap-3 py-3 pr-2 pl-4 max-desktop:beside:py-1 ${tone}`} style={toneStyle}>
        {header}
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-ink/15" aria-label={closeLabel} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      {back && (
        <div className="shrink-0 border-b border-joint px-1">
          <button type="button" className="flex h-11 items-center gap-1 rounded-control pr-3 pl-2 font-semibold hover:bg-joint" onClick={back.onBack}>
            <ChevronIcon className="rotate-90" />
            {back.label}
          </button>
        </div>
      )}
      {nav}
      <div ref={body} className="scroll-slim overflow-y-auto p-4 desktop:p-5">
        {children}
      </div>
    </section>
  );
}
