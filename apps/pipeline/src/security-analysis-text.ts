import type { BandScale } from "@habitat/shared";
import type { BandChanges, SecurityIndexAnalysis } from "./layers/index.ts";

const shiftText = ({ bands, cells }: BandChanges["shifts"][number]) => `${cells} by ${Math.abs(bands)} ${bands < 0 ? "less safe" : "safer"}`;

const changesText = ({ cells, percent, shifts }: BandChanges) => (cells === 0 ? "none" : `${cells} (${percent}%): ${shifts.map(shiftText).join(", ")}`);

function scaleText(scale: BandScale): string {
  if (scale.kind === "quantiles") return `${scale.count} quantiles`;
  return scale.kind === "shares" ? `shares of ${scale.shares.join(", ")}%` : `cuts at ${scale.cuts.join(", ")}`;
}

/** The analysis of the security index as the CLI prints it. */
export function securityAnalysisText(report: SecurityIndexAnalysis): string {
  const { incidents, parameters, cells, neighborhood, sensitivity } = report;
  const period = incidents.measured > 0 ? `, from ${incidents.from} to ${incidents.to}` : "";
  const radiusText = (meters: number) => (meters === 0 ? "left out" : `spread over ${meters} m`);
  const lines = [
    `${incidents.measured} Incidents of ${report.urbanArea}${period}, as of ${report.generatedAt}.`,
    `${incidents.weighNothing} more are exported but weigh nothing: past the cutoff, of a crime type with no severity, or at any point of their street though the note says where.`,
    `Parameters: H3 resolution ${parameters.h3Resolution}; neighbor rings ${parameters.neighborRingWeights.join(", ") || "none"}; minimum of data ${parameters.minWeightedData}; ` +
      `half-life ${parameters.halfLifeMonths} months; cutoff ${parameters.cutoffMonths} months; Bands: ${scaleText(parameters.bandScale)}; non-residential under ${parameters.minDwellingsPerKm2} dwellings per km²; Incidents known only by neighborhood ${radiusText(parameters.neighborhoodRadiusMeters)}; severities of taxonomy v${report.taxonomyVersion}.`,
    `${cells.banded} of ${cells.total} Cells have a Band.`,
  ];
  if (incidents.measured === 0) return [...lines, "", "There are no Incidents to measure: run it again once there are."].join("\n");
  if (cells.banded === 0) lines.push("No Cell has a Band with these Incidents, so none can change: they are too few to decide anything.");

  lines.push(
    "",
    "Incidents known only by neighborhood",
    `  ${neighborhood.incidents}, ${neighborhood.percent}% of all those measured.`,
    `  Now ${radiusText(parameters.neighborhoodRadiusMeters)}. If ${radiusText(report.neighborhoodRadiusMeters)}: ${neighborhood.cellsGainingBand} Cells gain a Band and ${neighborhood.cellsLosingBand} lose it.`,
    `  Cells that change Band: ${changesText(neighborhood.changes)}`,
    `  ${neighborhood.note}`,
  );
  if (cells.banded === 0) return lines.join("\n");

  const withIncidents = sensitivity.byCrimeType.filter((type) => type.incidents > 0);
  const unmeasured = sensitivity.byCrimeType.filter((type) => type.incidents === 0);
  lines.push(
    "",
    "Sensitivity to the severities: Cells that change Band, the crime types that move the map the most first",
    `  All together  +1  ${changesText(sensitivity.allTogether.up)}`,
    `                -1  ${changesText(sensitivity.allTogether.down)}`,
    ...withIncidents.flatMap(({ crimeType, severity, incidents, up, down }) => [
      `  ${crimeType} (severity ${severity}, ${incidents} Incidents)`,
      `                +1  ${changesText(up)}`,
      `                -1  ${changesText(down)}`,
    ]),
  );
  if (unmeasured.length > 0) lines.push(`  Not measured, for lack of Incidents in the index: ${unmeasured.map(({ crimeType }) => crimeType).join(", ")}.`);
  return lines.join("\n");
}
