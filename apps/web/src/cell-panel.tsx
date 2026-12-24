import { bandCount, type ExportedIncident, type SecurityCell, type SecurityIndexParameters, type SecurityLayerExport } from "@habitat/shared";
import type { ReactNode, Ref } from "react";
import { useId } from "react";
import { bandColor, bandPhrase, bandTextColor, isDarkBand } from "./bands.ts";
import { CellSample } from "./cell-sample.tsx";
import { type BandedCell, isBanded, neighborWeightText, topIncidentsOf, weightedSumRange } from "./cells.ts";
import { FloatingCard } from "./floating-card.tsx";
import { IncidentRow } from "./incident-row.tsx";
import { MethodologyLink } from "./methodology-link.tsx";
import { countIncidents, dateText, formatNumber, formatSum, placeText } from "./text.ts";
import { useListPanelFocus } from "./use-list-panel-focus.ts";

type Props = {
  ref: Ref<HTMLElement>;
  cell: SecurityCell;
  /** "Cerca de…", when the Incidents tell it. */
  name: string | null;
  layer: SecurityLayerExport;
  /** Every one of the export: the filters do not change what explains a colour. None while they are not loaded. */
  incidents: ExportedIncident[] | undefined;
  /** What the visitor reads in place of the Incidents that are not loaded. */
  incidentsStatus: string;
  /** The Incident whose detail the visitor comes back from: the focus goes to it, not to the title. */
  returningTo: string | undefined;
  onSelect: (incident: ExportedIncident) => void;
  onClose: () => void;
};

/** Why a Cell has its colour, or why it has none. */
export function CellPanel({ ref, cell, name, layer, incidents, incidentsStatus, returningTo, onSelect, onClose }: Props) {
  const titleId = useId();
  const { title, list } = useListPanelFocus(returningTo);
  const { parameters } = layer;
  const bands = bandCount(parameters.bandScale);
  const { band } = cell;

  const rows = !incidents ? (
    <p>{incidentsStatus}</p>
  ) : (
    <ul ref={list}>
      {topIncidentsOf(cell, incidents).map(({ incident, contribution }) => (
        <IncidentRow
          key={incident.id}
          incident={incident}
          facts={[dateText(incident), placeText(incident)]}
          contribution={isBanded(cell) ? formatSum(contribution) : undefined}
          onOpen={() => onSelect(incident)}
        />
      ))}
    </ul>
  );

  return (
    <FloatingCard
      ref={ref}
      titleId={titleId}
      tone={band === null ? "bg-joint text-ink" : isDarkBand(band, bands) ? "on-dark" : ""}
      toneStyle={band === null ? undefined : { backgroundColor: bandColor(band, bands), color: bandTextColor(band, bands) }}
      closeLabel="Cerrar el panel"
      onClose={onClose}
      header={
        <>
          <CellSample cell={cell} bands={bands} />
          <p className="flex-1">
            <span className="block font-semibold">{band === null ? "Sin franja" : `Franja ${band} de ${bands}`}</span>
            {name}
          </p>
        </>
      }
    >
      <h2 ref={title} id={titleId} tabIndex={-1} className="mb-4 text-title font-semibold text-balance outline-none">
        {titleOf(cell, bands)}
      </h2>
      {isBanded(cell) ? (
        <Banded cell={cell} layer={layer}>
          {rows}
        </Banded>
      ) : cell.status === "insufficient_data" ? (
        <Insufficient cell={cell} parameters={parameters}>
          {rows}
        </Insufficient>
      ) : (
        <>
          <p>
            Hay menos de {formatNumber(parameters.minDwellingsPerKm2)} viviendas por km², según el censo. Por eso este hexágono no entra en la
            comparación, que es entre lugares donde vive gente.
          </p>
          {cell.incidentCount > 0 && <p className="mt-3">Los hechos publicados acá o cerca cuentan igual para los hexágonos vecinos.</p>}
        </>
      )}
      <p className="mt-5">
        <MethodologyLink>Cómo se calcula el índice</MethodologyLink>
      </p>
    </FloatingCard>
  );
}

function titleOf(cell: SecurityCell, bands: number): string {
  if (isBanded(cell)) return bandPhrase(cell.band, bands);
  return cell.status === "insufficient_data" ? "No hay suficientes hechos publicados cerca para comparar" : "Acá casi no hay viviendas";
}

function Banded({ cell, layer, children }: { cell: BandedCell; layer: SecurityLayerExport; children: ReactNode }) {
  const [lowest, highest] = weightedSumRange(layer) ?? [cell.weightedSum, cell.weightedSum];
  const listed = cell.topIncidents.length;
  return (
    <>
      <dl className="mb-5 grid gap-4">
        <Figure
          label="Suma ponderada"
          value={formatSum(cell.weightedSum)}
          note={`Más alta es más hechos cerca, o más graves. En Gran Santa Fe va de ${formatSum(lowest)} a ${formatSum(highest)}.`}
        />
        <Figure label="Hechos que cuentan" value={formatNumber(cell.incidentCount)} note={`${neighborWeightText(layer.parameters.neighborRingWeights)}.`} />
      </dl>
      <h3 className="mb-2 text-label font-semibold">{cell.incidentCount > listed ? `Los ${listed} que más aportan` : "Cuánto aporta cada uno"}</h3>
      {children}
    </>
  );
}

const Figure = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4">
    <dt className="text-label font-semibold">{label}</dt>
    <dd className="text-title font-semibold tabular-nums">{value}</dd>
    <dd className="col-span-2 text-ink-soft tabular-nums">{note}</dd>
  </div>
);

function Insufficient({ cell, parameters, children }: { cell: SecurityCell; parameters: SecurityIndexParameters; children: ReactNode }) {
  const { incidentCount, topIncidents } = cell;
  return (
    <>
      <p className="mb-5">No quiere decir que no haya pasado nada: puede que los medios no lo hayan contado.</p>
      {incidentCount === 0 ? (
        <p>No hay ningún hecho publicado cerca en los últimos {parameters.cutoffMonths} meses.</p>
      ) : (
        <>
          <h3 className="text-label font-semibold">Hechos cercanos</h3>
          <p className="mb-2 text-ink-soft tabular-nums">
            {countIncidents(incidentCount)}, de este hexágono o de los que lo rodean.
            {incidentCount > topIncidents.length && ` Estos son los ${topIncidents.length} que más pesan, por graves o por recientes.`}
          </p>
          {children}
        </>
      )}
    </>
  );
}
