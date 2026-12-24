import type { ReactNode } from "react";

/** A link inside a text to another site, which opens in its own tab. */
export const ExternalLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="underline hover:decoration-2" href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);
