import { bandCount, type ExportedIncident, type SecurityCell, type SecurityIndexParameters, type SecurityLayerExport } from "@habitat/shared";
import type { ReactNode, Ref } from "react";
import { SECURITY_BANDS } from "./bands.ts";
import { CellCard, NON_RESIDENTIAL_TITLE, NonResidentialText } from "./cell-card.tsx";
import { type BandedCell, isBanded, neighborWeightText, topIncidentsOf } from "./cells.ts";
import { Figure, WeightedSum } from "./figure.tsx";
import { lacksDataWithIncidents } from "./ground-layer.ts";
import { IncidentRow } from "./incident-row.tsx";
import { MethodologyLink } from "./methodology-link.tsx";
import { countIncidents, dateText, formatNumber, formatSum, missingIncidentsText, placeText, UNCOMPARED_INCIDENTS_TEXT } from "./text.ts";
import { usePanelFocus } from "./use-panel-focus.ts";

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

const countsNeighbors = ({ neighborRingWeights }: SecurityIndexParameters): boolean => neighborRingWeights.length > 0;

/** Why a Cell has its colour, or why it has none. */
export function CellPanel({ ref, cell, name, layer, incidents, incidentsStatus, returningTo, onSelect, onClose }: Props) {
  const { title, list } = usePanelFocus(returningTo);
  const { parameters } = layer;
  const bands = bandCount(parameters.bandScale);

  const found = incidents && topIncidentsOf(cell, incidents);
  const missing = found ? cell.topIncidents.length - found.length : 0;
  const rows = !found ? (
    <p>{incidentsStatus}</p>
  ) : (
    <>
      <ul ref={list}>
        {found.map(({ incident, contribution }) => (
          <IncidentRow
            key={incident.id}
            incident={incident}
            facts={[dateText(incident), placeText(incident)]}
            contribution={isBanded(cell) ? formatSum(contribution) : undefined}
            onOpen={() => onSelect(incident)}
          />
        ))}
      </ul>
      {missing > 0 && <p className="border-t border-joint pt-3 text-ink-soft tabular-nums">{missingIncidentsText(missing)}</p>}
    </>
  );

  return (
    <CellCard ref={ref} cell={cell} name={name} look={SECURITY_BANDS} bandScale={parameters.bandScale} title={securityTitle(cell, bands)} titleRef={title} onClose={onClose}>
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
          <NonResidentialText {...parameters} />
          {countsNeighbors(parameters) && cell.incidentCount > 0 && (
            <p className="mt-3">Los hechos publicados acá o cerca cuentan igual para los hexágonos vecinos.</p>
          )}
        </>
      )}
      <p className="mt-5">
        <MethodologyLink>Cómo se calcula el índice</MethodologyLink>
      </p>
    </CellCard>
  );
}

const NOT_ENOUGH_INCIDENTS = "No hay suficientes hechos publicados cerca para comparar";

/** What a Cell says of its Incidents: the phrase of its Band, or why it has none. */
export function securityTitle(cell: SecurityCell, bands: number): string {
  if (isBanded(cell)) return SECURITY_BANDS.phrase(cell.band, bands);
  if (lacksDataWithIncidents(cell)) return UNCOMPARED_INCIDENTS_TEXT;
  return cell.status === "insufficient_data" ? NOT_ENOUGH_INCIDENTS : NON_RESIDENTIAL_TITLE;
}

function Banded({ cell, layer, children }: { cell: BandedCell; layer: SecurityLayerExport; children: ReactNode }) {
  const listed = cell.topIncidents.length;
  return (
    <>
      <dl className="mb-5 grid gap-4">
        <WeightedSum layer={layer} value={formatSum(cell.weightedSum)} />
        <Figure label="Hechos que cuentan" value={formatNumber(cell.incidentCount)} note={`${neighborWeightText(layer.parameters.neighborRingWeights)}.`} />
      </dl>
      <h3 className="mb-2 text-label font-semibold">{cell.incidentCount > listed ? `Los ${listed} que más aportan` : "Cuánto aporta cada uno"}</h3>
      {children}
    </>
  );
}

function Insufficient({ cell, parameters, children }: { cell: SecurityCell; parameters: SecurityIndexParameters; children: ReactNode }) {
  const { incidentCount, topIncidents } = cell;
  return (
    <>
      <p className="mb-5">
        {lacksDataWithIncidents(cell)
          ? `${NOT_ENOUGH_INCIDENTS}. Puede que haya habido otros que los medios no contaron.`
          : "No quiere decir que no haya pasado nada: puede que los medios no lo hayan contado."}
      </p>
      {incidentCount === 0 ? (
        <p>No hay ningún hecho publicado cerca en los últimos {parameters.cutoffMonths} meses.</p>
      ) : (
        <>
          <h3 className="text-label font-semibold">Hechos cercanos</h3>
          <p className="mb-2 text-ink-soft tabular-nums">
            {countIncidents(incidentCount)}, de este hexágono{countsNeighbors(parameters) && " o de los que lo rodean"}.
            {incidentCount > topIncidents.length && ` Estos son los ${topIncidents.length} que más pesan, por graves o por recientes.`}
          </p>
          {children}
        </>
      )}
    </>
  );
}
