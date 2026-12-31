import type { ReactNode } from "react";

type Props = { href: string; className?: string; children: ReactNode };

/** A link inside a text to another site, which opens in its own tab. */
export const ExternalLink = ({ href, className = "", children }: Props) => (
  <a className={`underline hover:decoration-2 ${className}`} href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);
