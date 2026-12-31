import type { SecurityCell, SecurityLayerExport } from "@habitat/shared";
import { useMemo } from "react";
import { SECURITY_BANDS } from "./bands.ts";
import { CellRow, Group, UNNAMED_CELL } from "./cell-rows.tsx";
import { listCells } from "./cells.ts";
import { weightedSumNote } from "./figure.tsx";
import { countCells, countIncidents, formatNumber, formatSum, UNCOMPARED_INCIDENTS_TEXT } from "./text.ts";

type Props = {
  layer: SecurityLayerExport;
  nameOf: (cell: SecurityCell) => string | null;
  /** What the visitor reads while the Incidents, which name the Cells, are not loaded. */
  incidentsStatus: string | undefined;
  onSelect: (cell: SecurityCell) => void;
};

/** The security Layer without the map: its Cells by Band, each one a way into its panel. */
export function CellList({ layer, nameOf, incidentsStatus, onSelect }: Props) {
  const { bands, withOwnIncidents, withOnlyNearbyIncidents, withoutIncidents, nonResidential } = useMemo(() => listCells(layer), [layer]);
  const row = (cell: SecurityCell, facts: string) => (
    <CellRow key={cell.h3} name={nameOf(cell) ?? (incidentsStatus ? "Hexágono" : UNNAMED_CELL)} facts={facts} onOpen={() => onSelect(cell)} />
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
        <Group key={band} title={`Franja ${band} de ${bands.length}`} color={SECURITY_BANDS.color(band, bands.length)} note={SECURITY_BANDS.phrase(band, bands.length)}>
          {cells.length > 0 ? (
            <ul>{cells.map((cell) => row(cell, `Suma ponderada ${formatSum(cell.weightedSum)}. ${countingText(cell.incidentCount)}.`))}</ul>
          ) : (
            <p className="border-t border-joint py-2">Ningún hexágono.</p>
          )}
        </Group>
      ))}
      {withOwnIncidents.length > 0 && (
        <Group title={UNCOMPARED_INCIDENTS_TEXT} note="Tienen hechos adentro, pero no los suficientes para comparar">
          <ul>{withOwnIncidents.map((cell) => row(cell, insideText(cell)))}</ul>
        </Group>
      )}
      {withOnlyNearbyIncidents.length > 0 && (
        <Group title="Datos insuficientes" note="Tienen hechos cerca, pero no los suficientes para comparar">
          <ul>{withOnlyNearbyIncidents.map((cell) => row(cell, `${countIncidents(cell.incidentCount)} cerca.`))}</ul>
        </Group>
      )}
      {withoutIncidents + nonResidential > 0 && (
        <p className="tabular-nums">{othersText(withoutIncidents, nonResidential)}</p>
      )}
    </>
  );
}

const countingText = (count: number): string => `${countIncidents(count)} ${count === 1 ? "cuenta" : "cuentan"}`;

/** How many Incidents are in a Cell, and how many more around it. */
function insideText({ incidentCount, ownIncidentCount }: SecurityCell): string {
  const around = incidentCount - ownIncidentCount;
  return `${countIncidents(ownIncidentCount)} adentro${around > 0 ? ` y ${countIncidents(around)} cerca` : ""}.`;
}

/** How many Cells have no Band and are not in the list, and why. */
function othersText(withoutIncidents: number, nonResidential: number): string {
  const total = withoutIncidents + nonResidential;
  const reasons = [
    withoutIncidents > 0 && `${formatNumber(withoutIncidents)} porque no hay ningún hecho publicado cerca`,
    nonResidential > 0 && `${formatNumber(nonResidential)} porque casi no hay viviendas`,
  ].filter(Boolean);
  return `Otros ${countCells(total)} no ${total === 1 ? "tiene" : "tienen"} franja: ${reasons.join(" y ")}.`;
}
