import type { ReactNode } from "react";

/** What a list calls a Cell that no Incident names. */
export const UNNAMED_CELL = "Sin un lugar conocido";

/** A Cell in a list, which opens its panel. */
export const CellRow = ({ name, facts, onOpen }: { name: string; facts: string; onOpen: () => void }) => (
  <li className="border-t border-joint">
    <button type="button" className="block min-h-11 w-full py-2 text-left hover:bg-joint/50" onClick={onOpen}>
      <span className="block font-semibold">{name}</span>
      <span className="text-ink-soft tabular-nums">{facts}</span>
    </button>
  </li>
);

/** The Cells of a list that have something in common, as their Band. */
export const Group = ({ title, color, note, children }: { title: string; color?: string; note?: string; children: ReactNode }) => (
  <section className="mb-6">
    <h3 className={`flex items-center gap-2 font-semibold ${note ? "" : "mb-2"}`}>
      {color && <span className="h-4 w-6 forced-color-adjust-none" style={{ backgroundColor: color }} aria-hidden />}
      {title}
    </h3>
    {note && <p className="mb-2">{note}</p>}
    {children}
  </section>
);
