import type { ReactNode } from "react";

/** What a list calls a Cell that no Incident names. */
const UNNAMED_CELL = "Sin un lugar conocido";

export type CellNames = {
  /** "Cerca de…", when the Incidents tell it. */
  nameOf: (h3: string) => string | null;
  /** What the visitor reads while what names the Cells is not loaded. */
  namesStatus: string | undefined;
};

/** How a list names a Cell. While what names them is not loaded, it does not say that the place is unknown. */
export const cellName = (name: string | null, namesStatus: CellNames["namesStatus"]): string => name ?? (namesStatus ? "Hexágono" : UNNAMED_CELL);

/** Why the Cells of a list have no name yet. */
export const unnamedText = (namesStatus: string): string => `${namesStatus} Hasta que carguen, los hexágonos no dicen cerca de qué están.`;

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
