import type { ExportedIncident } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { NeighborhoodPanel } from "../src/neighborhood-panel.tsx";
import { read } from "./read-markup.ts";

const incident: ExportedIncident = {
  id: "1",
  crimeType: "robo",
  occurredOn: "2026-12-01",
  occurredOnApproximate: false,
  title: "Robo",
  locationText: null,
  neighborhood: "Roma",
  locality: null,
  vehicle: null,
  geocodedPrecision: "neighborhood",
  isAnywhereOnStreet: false,
  coordinates: [-60.7, -31.6333],
  publications: [{ url: "https://example.com/1", source: "Diario", publishedOn: "2026-12-01" }],
};
const panel = (withMark: number) =>
  read(<NeighborhoodPanel ref={null} neighborhood={{ key: "roma", name: "Roma", withoutMark: [incident], withMark }} returningTo={undefined} onSelect={() => {}} onClose={() => {}} />);

// The marks may be hidden, so it never says that the map shows them.
describe("how many Incidents of a neighborhood are placed precisely", () => {
  it.each([
    [0, "Con ubicación precisa no hay ninguno de este barrio."],
    [1, "Con ubicación precisa hay 1 de este barrio."],
    [4, "Con ubicación precisa hay 4 de este barrio."],
  ])("with %i, says it by their location", (count, sentence) => {
    expect(panel(count)).toContain(sentence);
    expect(panel(count)).not.toContain("En el mapa");
  });
});
