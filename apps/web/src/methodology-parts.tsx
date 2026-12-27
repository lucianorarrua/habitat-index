import { createContext, type CSSProperties, type ReactNode, use, useEffect, useRef } from "react";
import { Swatch } from "./layer-legend.tsx";
import type { Load } from "./use-export.ts";

/** Whether the headings are inside a part, whose own title is over them: they are then one level lower. */
const IsInPart = createContext(false);

export const Section = ({ title, children }: { title: string; children: ReactNode }) => {
  const Heading = use(IsInPart) ? "h3" : "h2";
  return (
    <section className="mt-4 flex flex-col gap-4">
      <Heading className="text-title font-semibold">{title}</Heading>
      {children}
    </section>
  );
};

/** A heading inside a `Section`. */
export const Subheading = ({ className = "", children }: { className?: string; children: ReactNode }) => {
  const Heading = use(IsInPart) ? "h4" : "h3";
  return <Heading className={`font-semibold ${className}`}>{children}</Heading>;
};

/** The explanation of one index, when the page has more than one: with its own title, which a link can lead to. */
export function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The browser looks for what the address names before the page is drawn, so it finds nothing.
  useEffect(() => {
    if (location.hash !== `#${id}`) return;
    heading.current?.scrollIntoView();
    heading.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <IsInPart value>
      <section className="mt-6 flex flex-col gap-4 border-t border-joint pt-6">
        <h2 ref={heading} id={id} tabIndex={-1} className="scroll-mt-20 text-part-title font-semibold outline-none">
          {title}
        </h2>
        {children}
      </section>
    </IsInPart>
  );
}

/** At the start of what a Layer explains, that it could not be loaded. It is always there, so that a screen reader hears it. */
export const MissingValues = ({ message, onRetry }: { message: string | undefined; onRetry: () => void }) => (
  <div role="status" className="empty:-mt-4">
    {message && (
      <div className="flex flex-col items-start gap-3 rounded-panel border border-ink-soft p-4">
        <p>
          <strong>{message}</strong> La explicación está completa, pero faltan los valores: donde va cada uno dice «sin dato».
        </p>
        <button type="button" className="h-11 rounded-control bg-shell px-4 font-semibold text-surface hover:bg-shell-deep" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    )}
  </div>
);

/** What stands for a value that is not there: on its way, or that could not be read. */
export const missingText = ({ status }: Load<unknown>) => (status === "loading" ? "…" : "sin dato");

export const Limit = ({ title, children }: { title: string; children: ReactNode }) => (
  <p>
    <strong>{title}</strong> {children}
  </p>
);

/** A kind of Cell without a Band, with the sample of how the map shows it, when it marks it. */
export const Unbanded = ({ title, sample, children }: { title: string; sample?: CSSProperties; children: ReactNode }) => (
  <div>
    <Subheading className="mb-1 flex items-center gap-3">
      {title}
      {sample && <Swatch style={sample} />}
    </Subheading>
    <p>{children}</p>
  </div>
);

/** Two columns or more, the last one to the right. The caption is only for a screen reader: the heading above says it. */
export const Table = ({ caption, head, foot, children }: { caption: string; head: string[]; foot?: ReactNode; children: ReactNode }) => (
  <table className="w-full tabular-nums">
    <caption className="sr-only">{caption}</caption>
    <thead className="text-label">
      <tr className="border-b border-joint">
        {head.map((title, i) => (
          <th key={title} scope="col" className={`py-2 font-semibold ${i === head.length - 1 ? "text-right" : "pr-4 text-left"}`}>
            {title}
          </th>
        ))}
      </tr>
    </thead>
    <tbody className="[&>tr]:border-b [&>tr]:border-joint">{children}</tbody>
    {foot && <tfoot>{foot}</tfoot>}
  </table>
);

export const TableCell = ({ children }: { children: ReactNode }) => <td className="py-2 pr-4 align-top">{children}</td>;

export const Parameter = ({ name, value, children }: { name: string; value: string; children: ReactNode }) => (
  <tr>
    <TableCell>
      <span className="font-semibold">{name}</span> <span className="block text-label text-ink-soft">{children}</span>
    </TableCell>
    <td className="w-2/5 py-2 text-right align-top">{value}</td>
  </tr>
);

export const Source = ({ name, licence, children }: { name: string; licence: ReactNode; children: ReactNode }) => (
  <tr>
    <TableCell>
      <span className="font-semibold">{name}</span> <span className="block text-label text-ink-soft">{children}</span>
    </TableCell>
    <td className="w-1/3 py-2 text-right align-top">{licence}</td>
  </tr>
);
