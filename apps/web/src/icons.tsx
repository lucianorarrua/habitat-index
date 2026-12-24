const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "square" } as const;

type Props = { className?: string };

export const CloseIcon = ({ className }: Props) => (
  <svg className={className} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M5 5L15 15M15 5L5 15" {...stroke} />
  </svg>
);

export const ChevronIcon = ({ className }: Props) => (
  <svg className={className} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M5.5 8L10 12.5L14.5 8" {...stroke} />
  </svg>
);

/** The point of the map that Enter opens, drawn to be seen on any ground. */
export const CrossIcon = () => (
  <svg width="32" height="32" viewBox="0 0 32 32">
    <path d="M16 3V29M3 16H29" fill="none" stroke="var(--color-surface)" strokeWidth="6" />
    <path d="M16 5V27M5 16H27" fill="none" stroke="var(--color-ink)" strokeWidth="2.5" />
  </svg>
);
