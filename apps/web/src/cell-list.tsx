import type { SecurityCell, SecurityLayerExport } from "@habitat/shared";
import { type ReactNode, useMemo } from "react";
import { bandColor, bandPhrase } from "./bands.ts";
import { listCells } from "./cells.ts";
import { weightedSumNote } from "./figure.tsx";
import { countCells, countIncidents, formatNumber, formatSum } from "./text.ts";

type Props = {
  layer: SecurityLayerExport;
  nameOf: (cell: SecurityCell) => string | null;
  /** What the visitor reads while the Incidents, which name the Cells, are not loaded. */
  incidentsStatus: string | undefined;
  onSelect: (cell: SecurityCell) => void;
};

/** The security Layer without the map: its Cells by Band, each one a way into its panel. */
export function CellList({ layer, nameOf, incidentsStatus, onSelect }: Props) {
  const { bands, insufficient, withoutIncidents, nonResidential } = useMemo(() => listCells(layer), [layer]);
  const row = (cell: SecurityCell, facts: string) => (
    <li key={cell.h3} className="border-t border-joint">
      <button type="button" className="block min-h-11 w-full py-2 text-left hover:bg-joint/50" onClick={() => onSelect(cell)}>
        <span className="block font-semibold">{nameOf(cell) ?? (incidentsStatus ? "Hexágono" : "Sin un lugar conocido")}</span>
        <span className="text-ink-soft tabular-nums">{facts}</span>
      </button>
    </li>
  );

  return (
    <>
      <p className="mb-6 text-ink-soft tabular-nums">
        Hexágonos de Gran Santa Fe, de los que tienen más hechos cerca, o más graves, a los que tienen menos. Cuentan todos los tipos de delito
        de los últimos {layer.parameters.cutoffMonths} meses: los filtros no cambian esta lista. Los que tienen franja dicen su suma
        ponderada. {weightedSumNote(layer)}
      </p>
      {incidentsStatus && <p className="mb-6">{incidentsStatus} Hasta que carguen, los hexágonos no dicen cerca de qué están.</p>}
      {bands.map(({ band, cells }) => (
        <Group key={band} title={`Franja ${band} de ${bands.length}`} color={bandColor(band, bands.length)} note={bandPhrase(band, bands.length)}>
          {cells.length > 0 ? (
            <ul>{cells.map((cell) => row(cell, `Suma ponderada ${formatSum(cell.weightedSum)}. ${countingText(cell.incidentCount)}.`))}</ul>
          ) : (
            <p className="border-t border-joint py-2">Ningún hexágono.</p>
          )}
        </Group>
      ))}
      {insufficient.length > 0 && (
        <Group title="Datos insuficientes" note="Tienen hechos cerca, pero no los suficientes para comparar">
          <ul>{insufficient.map((cell) => row(cell, `${countIncidents(cell.incidentCount)} cerca.`))}</ul>
        </Group>
      )}
      {withoutIncidents + nonResidential > 0 && (
        <p className="tabular-nums">{othersText(withoutIncidents, nonResidential)}</p>
      )}
    </>
  );
}

const Group = ({ title, color, note, children }: { title: string; color?: string; note: string; children: ReactNode }) => (
  <section className="mb-6">
    <h3 className="flex items-center gap-2 font-semibold">
      {color && <span className="h-4 w-6 forced-color-adjust-none" style={{ backgroundColor: color }} aria-hidden />}
      {title}
    </h3>
    <p className="mb-2">{note}</p>
    {children}
  </section>
);

const countingText = (count: number): string => `${countIncidents(count)} ${count === 1 ? "cuenta" : "cuentan"}`;

/** How many Cells have no Band and are not in the list, and why. */
function othersText(withoutIncidents: number, nonResidential: number): string {
  const total = withoutIncidents + nonResidential;
  const reasons = [
    withoutIncidents > 0 && `${formatNumber(withoutIncidents)} porque no hay ningún hecho publicado cerca`,
    nonResidential > 0 && `${formatNumber(nonResidential)} porque casi no hay viviendas`,
  ].filter(Boolean);
  return `Otros ${countCells(total)} no ${total === 1 ? "tiene" : "tienen"} franja: ${reasons.join(" y ")}.`;
}
