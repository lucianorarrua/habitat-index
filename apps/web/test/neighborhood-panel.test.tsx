import type { ExportedIncident } from "@habitat/shared";
import { describe, expect, it } from "vitest";
import { IncidentDetail } from "../src/incident-detail.tsx";
import { NeighborhoodList } from "../src/neighborhood-list.tsx";
import { NeighborhoodPanel } from "../src/neighborhood-panel.tsx";
import { UNNAMED_KEY } from "../src/neighborhoods.ts";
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

describe("the Incidents that name no neighborhood", () => {
  const unnamed = { key: UNNAMED_KEY, name: "Sin barrio", withoutMark: [{ ...incident, neighborhood: null }], withMark: 3 };

  it("are listed after the neighborhoods, and count in the total", () => {
    const text = read(<NeighborhoodList neighborhoods={[{ key: "zaspe", name: "Zaspe", withoutMark: [incident], withMark: 0 }]} unnamed={unnamed} onSelect={() => {}} />);

    expect(text).toMatch(/^2 hechos/);
    expect(text).toMatch(/Zaspe.*Sin barrio/);
  });

  it("open a panel that names no neighborhood", () => {
    const text = read(<NeighborhoodPanel ref={null} neighborhood={unnamed} returningTo={undefined} onSelect={() => {}} onClose={() => {}} />);

    expect(text).toContain("Las publicaciones no nombran el barrio");
    expect(text).not.toContain("de este barrio");
  });
});

describe("the detail of an Incident without a mark", () => {
  const detail = (isAnywhereOnStreet: boolean) =>
    read(<IncidentDetail ref={null} incidents={[{ ...incident, geocodedPrecision: "street", isAnywhereOnStreet }]} index={0} isFilteredOut={false} back={undefined} onIndexChange={() => {}} onOpenNeighborhood={() => {}} onClose={() => {}} />);

  it("says that it is out of the index only when its note says where it was", () => {
    expect(detail(true)).toContain("no cuenta en el Índice de seguridad");
    expect(detail(false)).not.toContain("no cuenta");
  });
});
