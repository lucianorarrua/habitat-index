import { bandCount, type ExportedIncident, type SecurityCell, type SecurityLayerExport } from "@habitat/shared";
import { latLngToCell } from "h3-js";
import { lacksDataWithIncidents, type PaintedCell, type PaintedLayer } from "./ground-layer.ts";
import { type Neighborhood, neighborhoodKey } from "./neighborhoods.ts";

export type BandedCell = Extract<SecurityCell, { status: "banded" }>;

export const isBanded = (cell: SecurityCell): cell is BandedCell => cell.status === "banded";

/** The Cells of each list by their index: a Layer has thousands, and the lists look up hundreds of them each time they are drawn. */
const indexes = new WeakMap<readonly { h3: string }[], Map<string, { h3: string }>>();

export function findCell<Cell extends { h3: string }>({ cells }: { cells: readonly Cell[] }, h3: string): Cell | undefined {
  let index = indexes.get(cells);
  if (!index) indexes.set(cells, (index = new Map(cells.map((cell) => [cell.h3, cell]))));
  return index.get(h3) as Cell | undefined;
}

/** The Cell (Celda) at a [longitude, latitude], whatever the map draws there; none outside the urban area. */
export const cellAt = (layer: PaintedLayer, [longitude, latitude]: [number, number]): PaintedCell | undefined =>
  findCell(layer, latLngToCell(latitude, longitude, layer.parameters.h3Resolution));

export type Contribution = { incident: ExportedIncident; contribution: number };

/** The Incidents that contribute the most to a Cell, from most to least. */
export const topIncidentsOf = ({ topIncidents }: SecurityCell, incidents: ExportedIncident[]): Contribution[] =>
  topIncidents.flatMap(({ id, contribution }) => {
    const incident = incidents.find((other) => other.id === id);
    return incident ? [{ incident, contribution }] : [];
  });

/**
 * "Cerca de" with a place after it, without what the Publications say of being near it: "inmediaciones del Parque
 * Garay" reads "Cerca del Parque Garay". The Incident keeps its own text.
 */
function nearPlace(text: string): string {
  // What "del" and "al" carry is an article of the place, which stays.
  const place = text.trim().replace(/^(?:en\s+)?(?:las?\s+)?(?:inmediaciones\s+(?:de|a)|esquina\s+de)(l?)\s+/i, (_, article: string) => (article ? "el " : ""));
  return place.startsWith("el ") ? `Cerca del ${place.slice(3)}` : `Cerca de ${place}`;
}

const conjunction = new Intl.ListFormat("es", { type: "conjunction" });

/**
 * How a Cell, which has no name of its own, is told apart: by the two neighborhoods that the Incidents that contribute
 * the most name the most or, when they name none, by the place of the first of them. `null` without Incidents.
 */
export function cellNamer(incidents: ExportedIncident[], neighborhoods: Neighborhood[]): (cell: SecurityCell) => string | null {
  const byId = new Map(incidents.map((incident) => [incident.id, incident]));
  const nameOf = new Map(neighborhoods.map(({ key, name }) => [key, name]));
  return ({ topIncidents }) => {
    const top = topIncidents.flatMap(({ id }) => byId.get(id) ?? []);
    // In the order of the contributions, which a stable sort keeps among those named as much.
    const uses = new Map<string, number>();
    for (const { neighborhood } of top) {
      const name = nameOf.get(neighborhoodKey(neighborhood));
      if (name) uses.set(name, (uses.get(name) ?? 0) + 1);
    }
    const names = [...uses].sort(([, a], [, b]) => b - a).map(([name]) => name);
    if (names.length > 0) return `Cerca de ${conjunction.format(names.slice(0, 2))}`;
    const place = top.find(({ locationText }) => locationText)?.locationText;
    return place ? nearPlace(place) : null;
  };
}

/** The lowest and the highest weighted sum (Suma ponderada) of the urban area; none when no Cell has one. */
export function weightedSumRange({ cells }: SecurityLayerExport): [lowest: number, highest: number] | undefined {
  const sums = cells.filter(isBanded).map(({ weightedSum }) => weightedSum);
  return sums.length > 0 ? [Math.min(...sums), Math.max(...sums)] : undefined;
}

/** Where the Incidents of a Cell come from, or its listings, and how much less the ones around it count. */
export function neighborWeightText(ringWeights: number[]): string {
  return ringWeights.length === 0 ? "De este hexágono" : `De este hexágono y de los que lo rodean, que valen ${worthText(ringWeights)}`;
}

/** "la mitad": what one in a neighboring Cell is worth, next to one in the Cell itself. There has to be some ring. */
export function worthText(ringWeights: number[]): string {
  const weight = ringWeights[0]!;
  return ringWeights.length > 1 ? "menos" : weight === 0.5 ? "la mitad" : weight === 1 ? "lo mismo" : `el ${Math.round(weight * 100)} %`;
}

/** What the list of Cells shows. */
export type CellListing = {
  bands: { band: number; cells: BandedCell[] }[];
  /** With insufficient data, but some Incident in the Cell itself: from the most inside to the least. */
  withOwnIncidents: SecurityCell[];
  /** With insufficient data and Incidents only nearby. */
  withOnlyNearbyIncidents: SecurityCell[];
  /** How many have insufficient data and no Incident nearby. */
  withoutIncidents: number;
  nonResidential: number;
};

/** The Cells for whoever cannot use the map: by Band, from the first to the last, each from the highest weighted sum to the lowest. */
export function listCells({ cells, parameters }: SecurityLayerExport): CellListing {
  const banded = cells.filter(isBanded).sort((a, b) => b.weightedSum - a.weightedSum);
  const insufficient = cells.filter(({ status }) => status === "insufficient_data");
  const nearIncidents = insufficient.filter(({ incidentCount }) => incidentCount > 0).sort((a, b) => b.incidentCount - a.incidentCount);
  return {
    bands: Array.from({ length: bandCount(parameters.bandScale) }, (_, i) => ({ band: i + 1, cells: banded.filter(({ band }) => band === i + 1) })),
    // A stable sort: those with as many inside stay in the order of all that count.
    withOwnIncidents: nearIncidents.filter(lacksDataWithIncidents).sort((a, b) => b.ownIncidentCount - a.ownIncidentCount),
    withOnlyNearbyIncidents: nearIncidents.filter((cell) => !lacksDataWithIncidents(cell)),
    withoutIncidents: insufficient.length - nearIncidents.length,
    nonResidential: cells.filter(({ status }) => status === "non_residential").length,
  };
}
