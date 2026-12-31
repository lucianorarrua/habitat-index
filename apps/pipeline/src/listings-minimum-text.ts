import { DWELLING_TYPES } from "@habitat/shared";
import { housingCostReportText, type ListingsMinimumAnalysis, type StableCells } from "./layers/index.ts";

const cellsText = ({ priced, stable, percent }: StableCells) => (percent === null ? "no Cell with a price" : `${priced} Cells with a price, ${stable} stable (${percent}%)`);

/** The analysis of the minimum of listings as the CLI prints it. */
export function listingsMinimumText({ urbanArea, readOn, listingSource, listings, parameters, draws, minStablePercent, minimums, recommended }: ListingsMinimumAnalysis): string {
  const configured = parameters.minWeightedListings;
  const lines = [
    housingCostReportText(listings),
    `Listings of ${urbanArea} read on ${readOn}. The listings of each Cell were drawn again ${draws} times: a Cell is stable when at least 9 of every 10 draws stay within one Band of its own.`,
    `A minimum is enough when at least ${minStablePercent}% of the Cells with a price are stable for every type of dwelling.`,
  ];
  for (const { minimum, byDwellingType, reached } of minimums) {
    lines.push(
      "",
      `Minimum ${minimum}${minimum === configured ? " (configured today)" : ""}: ${reached ? "enough" : "not enough"}`,
      ...DWELLING_TYPES.map((type) => `  ${type.padEnd(9)}  ${cellsText(byDwellingType[type])}`),
    );
  }
  lines.push(
    "",
    recommended === null
      ? "No minimum is enough: the Layer is not to be published, and the criterion has to be discussed again (ADR 0007)."
      : `Recommended minimum: ${recommended}. The one configured today is ${configured}.`,
  );
  if (listingSource === "synthetic") lines.push("These listings are made up: they decide nothing.");
  return lines.join("\n");
}
